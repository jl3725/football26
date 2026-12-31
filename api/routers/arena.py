"""ARENA(게임) · TONIGHT PACK 재료 — 카드 선수 · 상대 구단 · 출전 명단 · 실제 경기 카드.

경기 계산은 전부 화면이 한다(web/lib/arena). 여기서는 사이트의 선수·구단 값을 게임이 읽는 모양으로 묶기만 하고, 무거운 것은 배포본을 만들 때
미리 계산해 둔다(scripts/precompute_team_units.py → data/runtime_cache). 선수 OVR · 명단 · 부상 · 선발 같은 사이트 계산은 api.main 에 있다(M).
"""
from __future__ import annotations

import datetime
import json
import os

import pandas as pd
from fastapi import APIRouter, HTTPException, Response

import api.bootstrap  # noqa: F401
import datastore as ds
import teammeta as tm
from api.services.player_data import number as _num
from api.services.player_data import photo_url as _photo
from api.services.player_data import player_frame as _pf
from leagues import SEASON_START

router = APIRouter(prefix="/api", tags=["arena"])


class _Main:
    """api.main 의 계산 — 부를 때 찾는다. main 이 이 파일을 먼저 읽어 위에서 import 할 수 없고, 테스트가 main 의 함수를 바꿔 끼워도 그대로 따른다."""

    def __getattr__(self, name: str):
        from api import main  # noqa: PLC0415
        return getattr(main, name)


M = _Main()


_ARENA_CACHE = "arena_body.pkl"
_ARENA_BODY: dict = {"key": None, "body": None}


def _arena_old() -> bytes | None:
    """지금 DB 로 만든 것이 없을 때 운영 서버가 보낼 것 — 지난번에 만든 것 + 그 날짜. 아래 계산은 0.1 CPU 로 몇 분이고, 배포본에서 실패했다면 여기서도 실패한다.
    로컬·클라우드는 늘 새로 계산한다(거기서 만들어 보낸다)."""
    import arena_pool as ap  # noqa: PLC0415
    import live_sync  # noqa: PLC0415
    from api.services.player_data import disk_old  # noqa: PLC0415
    got = disk_old(_ARENA_CACHE) if live_sync.enabled() else None
    return ap.dated(*got) if got and ap.readable(got[0]) else None


def _arena_row(r, league: str, past: dict, ab=None) -> list | None:
    """경기에 설 수 있는 선수 한 줄(arena_pool.FIELDS 꼴). 자리별 OVR 표가 없는 선수(이번 시즌 출전이 없거나 막 뛰기 시작한 선수)는 주 포지션 한 자리만 — 모르면 뺀다.
    그 포지션은 TM 표기가 먼저 — 선발 집계는 이름으로 찾아, 이름이 같은 다른 선수의 자리가 들어온다(골키퍼 존 빅토르가 RB, 2026-12-31)."""
    import arena_pool as ap  # noqa: PLC0415
    import positions as ps  # noqa: PLC0415
    ovr = M._player_ovr(r)
    at = M._positions_of(r)
    if not at and (role := ps.tm_role(r.get("tm_position")) or M._pos_profile(r).get("primary")):
        at = [{"role": role, "ovr": ovr}]
    return ap.entry(r, league, ovr, at, _photo(r), past.get(_arena_pid(r)), ab)


def _arena_reserves(team: str, league: str, df) -> list[dict]:
    """이번 시즌 리그 출전이 없는 등록 선수 — 화면 스쿼드(_roster_extras)와 같은 선수들에, 지난 시즌 기록도 FotMob 명단도 없어 거기서 빠지는 선수(백업 골키퍼가 많다)를
    계약 명단(TM)의 포지션·나이·시장가치로 더한다. OVR 은 사이트가 기록 없는 선수에게 쓰는 계산 그대로이고, 능력·성향·체력은 모르는 채로 둔다(지어내지 않는다)."""
    import arena_men as am  # noqa: PLC0415
    import league_level  # noqa: PLC0415
    import positions as ps  # noqa: PLC0415
    out, ct = M._roster_extras(team, league, df), ds.read_table("transfermarkt_contracts", league=league)
    if ct is None or not {"squad", "player", "tm_id", "tm_position"} <= set(ct.columns):
        return out
    here = [r for r in ct[ct["squad"].astype(str) == team].to_dict("records") if _num(r.get("tm_id"))]
    spot = {int(_num(r["tm_id"])): r["tm_position"] for r in here if isinstance(r["tm_position"], str)}
    out = [{**r, "tm_position": spot.get(int(_num(r.get("tm_id")))) or r.get("tm_position")} for r in out]
    had = [*([] if df is None else df.to_dict("records")), *out]
    ids, loose, lo = {int(_num(r.get("tm_id"))) for r in had}, [(str(r["player"]), _num(r.get("age"))) for r in had if not _num(r.get("tm_id"))], M._loans_out(team, league)
    new = [r for r in here if int(r["tm_id"]) not in ids and not (lo and M._is_loaned(r["player"], lo)) and not am.known(str(r["player"]), _num(r.get("age")), loose, ps.norm_name)]
    return out + [{**r, "minutes": 0, "_ovr": None, "_league_level": league_level.level(league), "_roster_only": True, "_no_record": True}
                  for r, g in zip(new, M._is_gone(team, league, [r["player"] for r in new])) if not g]


def _arena_squad(team: str, league: str, men: dict[str, list]) -> tuple[dict[str, str], list[list]]:
    """그 구단의 지금 명단 → ({이름: 번호}, 뛸 수 있는 선수들의 줄 — OVR 순). 떠난 선수·임대 보낸 선수를 빼는 규칙은 FORMATION 답(lineup)과 같고, 결장 선수는 둘째 것에서만 뺀다."""
    import arena_pool as ap  # noqa: PLC0415
    import positions as ps  # noqa: PLC0415
    df = M._squad_df(team, league)
    rows = [] if df is None else [r for _, r in df.iterrows()]
    gone = M._gone_keys(team, league) | {k for k, v in M._loans_out(team, league).items() if v.get("source") == "transfer"}
    out, ids = M._active_injuries(team, league), {}
    for r in [*rows, *_arena_reserves(team, league, df)]:
        i = ap.card_id(r)
        if i in men and M._person_key(r["player"]) not in gone:
            ids.setdefault(str(r["player"]), i)
    fit = {i: men[i] for n, i in ids.items() if ps.norm_name(n) not in out and men[i][2] == team}
    return ids, sorted(fit.values(), key=lambda e: (-e[4], e[1]))


def _arena_clubs(men: dict[str, list] | None = None) -> list[dict]:
    """ARENA 상대 구단 — 베스트 XI 평균이 MIN_CLUB 이상인 구단의 실제 선발(이번 시즌 리그 최다 조합)과 성향, 벤치 일곱 명(bench — 선수 번호).
    men = 경기에 설 수 있는 선수들(번호 → 줄). 선발에는 번호(id)를 적어 화면이 이름으로 찾지 않게 한다.
    dna = 전술 성향 축(리그 안 순위, 재료가 있는 축만 — src/arena_pool.dna). style 은 옛 화면이 읽는 이름표로 남긴다."""
    import arena_men as am  # noqa: PLC0415
    import arena_pool as ap  # noqa: PLC0415
    import positions as ps  # noqa: PLC0415
    out = []
    for lg in ds.available_leagues():
        ms = ds.read_table("match_stats", league=lg)
        avg = {}
        if ms is not None and {"squad", "poss", "tackles"} <= set(ms.columns):
            t = ms.assign(_p=pd.to_numeric(ms["poss"], errors="coerce"), _t=pd.to_numeric(ms["tackles"], errors="coerce"))
            avg = {str(c): (ap.num(g["_p"].mean()), ap.num(g["_t"].mean())) for c, g in t.groupby("squad")}
        base = [sum(xs) / len(xs) if (xs := [v[i] for v in avg.values() if v[i] is not None]) else 0.0 for i in (0, 1)]        # 리그마다 재는 법이 달라 그 리그 평균과의 차이로
        try:
            dna = ap.dna(ms, ds.read_table("fotmob_goals", league=lg), _pf(lg))
        except Exception as e:  # noqa: BLE001 — 성향을 못 재면 화면이 선발 11명의 능력으로 정한다
            print(f"[arena] {lg}: 성향 없음 {type(e).__name__}: {e}")
            dna = {}
        for club, ab in M._club_abs(lg).items():
            if ab < ap.MIN_CLUB:
                continue
            try:
                lu = M.lineup(club, lg)
            except HTTPException:
                continue
            season = lu["season"]
            place, bench = season["placements"], lu["bench"]
            try:
                ids, fit = _arena_squad(club, lg, men) if men else ({}, [])
            except Exception as e:  # noqa: BLE001 — 명단을 못 읽으면 번호와 벤치 없이(화면이 예전처럼 이름으로 찾는다)
                print(f"[arena] {club}: 명단 없음 {type(e).__name__}: {e}")
                ids, fit = {}, []
            if ids:                                              # 선발표의 이름을 명단의 이름으로 먼저 — 철자가 다르면 같은 선수가 결장자 자리에 한 번 더 들어간다
                same = am.link([str(p.get("player") or "") for p in place], list(ids), ps.norm_name)
                place = [{**p, "player": n, "ovr": p.get("ovr") or ap.slot_ovr(e[6], e[5], e[4], p.get("role") or "CM"), "photo": p.get("photo") or e[9]}
                         if (n := same.get(str(p.get("player") or ""))) and (e := men[ids[n]]) else p for p in place]
                bench = [{"player": e[1], "main": e[5], "at": e[6], "ovr": e[4], "photo": e[9]} for e in fit]
            xi = ap.lineup_of(place, bench)
            if len(xi) != 11:
                continue
            on = {ids[x["name"]] for x in xi if x["name"] in ids}
            xi = [{**x, "id": ids[x["name"]]} if x["name"] in ids else x for x in xi]
            out.append({"team": club, "league": lg, "logo": tm.team_logo(club), "color": lu["color"], "formation": season["formation"] or "",
                        "ovr": round(sum(x["ovr"] for x in xi) / 11, 1), "style": tuple(None if v is None else v - base[i] for i, v in enumerate(avg.get(club, (None, None)))),
                        **({"dna": dna[club]} if dna.get(club) else {}), "xi": xi, **({"bench": [e[0] for e in am.bench([e for e in fit if e[0] not in on])]} if ids else {})})
    for c, s in zip(out, ap.styles([c["style"] for c in out])):
        c["style"] = s
    out.sort(key=lambda c: -c["ovr"])
    return out


def _arena_pid(row) -> str:
    import rating_history as rh  # noqa: PLC0415
    return rh.pid(row)


def _arena_past(league: str, since: str) -> dict[str, list[list[int]]]:
    """선수 → [[since 부터 며칠째, OVR]] — 값이 바뀐 날만(PLAYER HISTORY 의 선). 모델이 바뀐 뒤의 평행이동은 rating_history 가 이미 했다."""
    import rating_history as rh  # noqa: PLC0415
    h = rh.load(league)
    if h.empty or not rh.current_model(h):
        return {}
    h = h.assign(o=pd.to_numeric(h["ovr"], errors="coerce"), d=(pd.to_datetime(h["date"].astype(str).str[:10]) - pd.Timestamp(since)).dt.days).dropna(subset=["o"]).sort_values("d")
    out: dict[str, list[list[int]]] = {}
    for p, d, o in zip(h["pid"].astype(str), h["d"], h["o"]):
        x = out.setdefault(p, [])
        if not x or x[-1][1] != int(o):
            x.append([int(d), int(o)])
    return out


@router.get("/arena/players")
def arena_players(ids: str = ""):
    """ARENA 출전 명단에서 번호로 찾은 선수들 — ids = 쉼표로 이은 번호(100명까지). 카드 목록(/api/arena)에 없는 선수(OVR 72 미만 · 이번 시즌 출전 없는 등록 선수)를
    화면이 필요할 때만 받는다(곧 상대할 구단 · 목록 밖의 보유 카드). 배포본에 미리 적어 둔 줄을 그대로 보낸다(src/arena_men.py) — 없으면 404, 화면은 카드 목록만으로 한다."""
    import arena_men as am  # noqa: PLC0415
    from api.services.player_data import RUNTIME_CACHE, same_build  # noqa: PLC0415
    want = am.asked(ids)
    if want is None:
        raise HTTPException(400, f"ids: 1~{am.ASK}")
    body = am.get(RUNTIME_CACHE / am.FILE, want, same_build)
    if body is None:
        raise HTTPException(404, "not built")
    return Response(content=body, media_type="application/json")


@router.get("/arena")
def arena():
    """ARENA(게임) 재료 — 카드 선수(OVR 72+)와 상대 구단. 계산은 전부 화면이 한다(src/arena_pool.py). 배포본에 미리 만들어 둔다."""
    import arena_men as am  # noqa: PLC0415
    import arena_pool as ap  # noqa: PLC0415
    from api.services.player_data import RUNTIME_CACHE, _disk_get as disk_get  # noqa: PLC0415
    key = M._db_mtime()
    if _ARENA_BODY["body"] is None or _ARENA_BODY["key"] != key:
        body = disk_get(_ARENA_CACHE) or _arena_old()
        if body is None:
            import arena_special as sp  # noqa: PLC0415
            h0 = f"{SEASON_START}-08-01"
            pack, more = ({}, {}, {}, {}), ({}, {}, {}, {})      # 번호 → 줄 · 세부 표의 자리 · 성향 재료 · 출전 재료. pack = 팩에서 나오는 카드(MIN_OVR+), more = 그 밖에 경기에 설 수 있는 선수
            wide = not os.getenv("RENDER")                        # 배포본에 없을 때 운영 서버가 직접 만들면 팩 카드만(CPU 0.1 · 512MB) — 화면은 그 카드만으로 경기한다
            import arena_dna as dn  # noqa: PLC0415
            try:
                ppl = dn.People(ds.read_table, ds.available_leagues(), (f"{SEASON_START}_{SEASON_START + 1}", f"{SEASON_START - 1}_{SEASON_START}"))
            except Exception as e:  # noqa: BLE001 — 성향을 못 재면 전원 같은 자리 평균(화면은 추정으로 적는다)
                print(f"[arena] 성향 없음 {type(e).__name__}: {e}")
                ppl = None
            import arena_stamina as stm  # noqa: PLC0415
            import positions as ps  # noqa: PLC0415
            try:
                runs = stm.Starts(ds.read_table, ds.available_leagues(), (f"{SEASON_START}_{SEASON_START + 1}", f"{SEASON_START - 1}_{SEASON_START}"), ps.norm_name)
            except Exception as e:  # noqa: BLE001 — 출전 기록을 못 읽으면 체력은 전원 자리 평균(화면은 추정으로 적는다)
                print(f"[arena] 체력 없음 {type(e).__name__}: {e}")
                runs = None
            sheets = []

            def seat(to: tuple, e: list | None, r, lg: str, i=None) -> None:
                rows, at, habit, legs = to
                if e and (e[0] not in rows or rows[e[0]][4] < e[4]):
                    rows[e[0]] = e
                    at[e[0]] = (len(sheets) - 1, i)
                    habit[e[0]] = (e[5], ppl.of(lg, str(r.get("norm_key") or ""), e[5]) if ppl else {})
                    legs[e[0]] = (e[5], runs.of(lg, str(r.get("norm_key") or ""), r.get("tm_id")) if runs else [])
            for lg in ds.available_leagues():
                full = _pf(lg)
                if full is None or "player" not in full.columns:
                    continue
                df = full
                if "left_for" in df.columns:
                    df = df[df["left_for"].isna() | (df["left_for"].astype(str).str.strip() == "")]
                past = _arena_past(lg, h0)
                try:
                    import position_templates as ptpl  # noqa: PLC0415
                    sheets.append(None)                    # 자리를 먼저 — 못 읽어도 at 의 번호가 어긋나지 않게
                    sheets[-1] = M._stat_frame(lg)
                    abil = ap.abilities(sheets[-1], ptpl)
                except Exception as e:  # noqa: BLE001 — 세부 기록을 못 읽으면 능력은 전부 OVR 그대로
                    print(f"[arena] {lg}: 능력 없음 {type(e).__name__}: {e}")
                    abil = {}
                for i, r in df.iterrows():
                    ovr = M._player_ovr(r)
                    e = ap.entry(r, lg, ovr, M._positions_of(r), _photo(r), past.get(_arena_pid(r)), abil.get(i)) if ovr >= ap.MIN_OVR else None
                    seat(pack, e, r, lg, i)
                    if wide and e is None:
                        seat(more, _arena_row(r, lg, past, abil.get(i)), r, lg, i)
                for club in sorted(df["squad"].dropna().astype(str).unique()) if wide else ():      # 이번 시즌 출전이 없는 등록 선수(부상에서 돌아올 주전 · 백업 골키퍼 · 유스)
                    try:
                        for r in _arena_reserves(club, lg, M._squad_df(club, lg)):
                            seat(more, _arena_row(r, lg, past), r, lg)
                    except Exception as e:  # noqa: BLE001 — 한 구단의 명단을 못 읽어도 게임 자료는 내려간다
                        print(f"[arena] {club}: 등록 선수 없음 {type(e).__name__}: {e}")
            if not pack[0]:
                raise HTTPException(404, "players not found")
            more = tuple({k: v for k, v in m.items() if k not in pack[0]} for m in more)
            try:
                style = dn.score(pack[2], more[2])
            except Exception as e:  # noqa: BLE001 — 위와 같은 까닭: 게임 자료 자체는 늘 내려간다
                print(f"[arena] 성향 채점 실패 {type(e).__name__}: {e}")
                style = {}
            try:
                legs = stm.score(pack[3], runs.load, more[3]) if runs else {}
            except Exception as e:  # noqa: BLE001
                print(f"[arena] 체력 채점 실패 {type(e).__name__}: {e}")
                legs = {}
            try:
                level = ap.levels(sheets, ptpl)
                level = {k: level[n].get(i) or 0 for k, (n, i) in {**more[1], **pack[1]}.items() if n >= 0 and i is not None}
            except Exception as e:  # noqa: BLE001 — 못 재면 화면이 갖고 있는 표를 쓴다
                print(f"[arena] 포지션 차이 없음 {type(e).__name__}: {e}")
                level = {}
            men = {e[0]: [*e, style.get(e[0]) or 0, legs.get(e[0]) or 0, level.get(e[0]) or 0] for e in (*pack[0].values(), *more[0].values())}
            pool = sorted((men[k] for k in pack[0]), key=lambda e: (-e[4], e[1]))
            if wide:
                import live_sync  # noqa: PLC0415
                # 팩에 안 나오는 선수는 여기서만 — 화면이 번호로 물으면 이 파일에서 찾아 준다(arena_players)
                am.put(RUNTIME_CACHE / am.FILE, list(men.values()), {c: [tm.team_logo(c), tm.team_color(c)] for c in {e[2] for e in men.values()}}, live_sync.db_sha())
            issues = sp.public()
            crests = {c: [tm.team_logo(c), tm.team_color(c)] for c in sorted({e[2] for e in pool} | {c[k] for i in issues for c in i["cards"] for k in ("club", "opp")})}
            body = json.dumps({"fields": ap.FIELDS, "players": pool, "clubs": _arena_clubs(men if wide else None), "crests": crests, "h0": h0, "issues": issues}, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        _ARENA_BODY.update(key=key, body=body)
    return Response(content=_ARENA_BODY["body"], media_type="application/json")


_TONIGHT_CACHE = "tonight_body.pkl"
_TONIGHT_BODY: dict = {"key": None, "body": None}
_TONIGHT_OLD_CACHE = "tonight_old_body.pkl"


def _tonight_rows() -> tuple[list[dict], list[str], pd.DataFrame, pd.DataFrame]:
    """TONIGHT PACK 의 재료 — 카드 선수 · 리그 · 경기별 평점 · 일정."""
    x = json.loads(arena().body)
    pool = [dict(zip(x["fields"], r)) for r in x["players"]]
    lgs, cols = sorted({p["lg"] for p in pool}), ["squad", "player", "date", "minutes", "rating", "goals", "assists", "fotmob_id"]      # fotmob_id = 시즌 중 옮긴 선수의 옛 구단 경기를 잇는 열쇠
    rt = [t[[c for c in cols if c in t.columns]] for lg in lgs if (t := M._match_rows(lg)) is not None and not t.empty]
    sc = [t for lg in lgs if (t := ds.read_table("schedule_full", league=lg)) is not None and "kickoff" in t.columns]
    if not rt or not sc:
        raise HTTPException(404, "no matches")
    return pool, lgs, pd.concat(rt, ignore_index=True), pd.concat(sc, ignore_index=True)


@router.get("/tonight/old")
def tonight_old():
    """TONIGHT PACK — 열흘보다 오래된 결과(45일까지). 두세 주 쉬었다 온 사람의 봉인을 풀 때만 화면이 부른다. 배포본에 미리 만들어 두고, 서버 메모리에는 들고 있지 않는다."""
    import tonight as tn  # noqa: PLC0415
    from api.services.player_data import _disk_get as disk_get  # noqa: PLC0415
    body = disk_get(_TONIGHT_OLD_CACHE)
    if body is None:
        if os.getenv("RENDER"):                     # 배포본에 없는 동안(새 코드 + 옛 배포본) 서버가 직접 만들면 메모리가 넘친다 — 화면은 봉인을 그대로 두고 다음에 다시 부른다
            raise HTTPException(404, "not built")
        pool, _, rt, sc = _tonight_rows()
        body = json.dumps(tn.older(pool, rt, sc, datetime.datetime.now(datetime.timezone.utc)), ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    return Response(content=body, media_type="application/json")


@router.get("/tonight")
def tonight():
    """TONIGHT PACK(ARENA) — 곧 경기하는 카드 선수와 끝난 경기의 결과(src/tonight.py). 앞으로 사흘치를 담아 두고 화면이 킥오프 시각으로 거른다 —
    시각에 따라 답이 달라지지 않아 배포본에 미리 만들어 둘 수 있다."""
    import tonight as tn  # noqa: PLC0415
    from api.services.player_data import _disk_get as disk_get  # noqa: PLC0415
    key = M._db_mtime()
    if _TONIGHT_BODY["body"] is None or _TONIGHT_BODY["key"] != key:
        body = disk_get(_TONIGHT_CACHE)
        if body is None:
            pool, lgs, rt, sc = _tonight_rows()
            import positions as ps  # noqa: PLC0415
            gone = {(str(s), ps.norm_name(p)) for lg in lgs if (t := M._injuries_table(lg)) is not None and "squad" in t.columns for s, p in zip(t["squad"], t["player"])}
            power = {c: v for lg in lgs for c, v in M._club_abs(lg).items()}
            body = json.dumps(tn.build(pool, rt, sc, gone, power,
                                       datetime.datetime.now(datetime.timezone.utc), ps.norm_name), ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        _TONIGHT_BODY.update(key=key, body=body)
    return Response(content=_TONIGHT_BODY["body"], media_type="application/json")
