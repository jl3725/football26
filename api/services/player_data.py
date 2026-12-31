"""선수 데이터 로딩과 API 표시용 공통 변환."""
from __future__ import annotations

import re
from contextlib import contextmanager

import pandas as pd
from unidecode import unidecode

import api.bootstrap  # noqa: F401
import datastore as ds
import kst
from leagues import SEASON_START, data_path

_EXTRA_PHOTO_CACHE: dict[str, dict[str, str]] = {}


def number(value, default=0.0):
    try:
        converted = float(value)
        return default if pd.isna(converted) else converted
    except (TypeError, ValueError):
        return default


def photo_url(row) -> str:
    """TM 사진 → 없으면 FotMob 사진(fm_id, src/rating_blend.attach) — TM 매칭이 안 된 주전급 70여 명이 이니셜로 나왔다."""
    photo = row.get("tm_photo")
    fid = row.get("fm_id")
    if photo is not None and not pd.isna(photo) and str(photo).startswith("http"):
        # TM id 로 짐작해 만든 주소('…/portrait/medium/708086.png')는 실제 파일명(…-1780663789.jpg)이 아니라 404 가 난다
        # (2026-10-19 점검: 15명) — FotMob 사진이 있으면 그쪽
        if not (re.search(r"/portrait/medium/\d+\.png$", str(photo)) and fid is not None and not pd.isna(fid)):
            return str(photo)
    for fid in (fid, row.get("fm_photo_id")):          # 평점 번호 → 없으면 FotMob 명단 번호(사진만, src/fotmob_squads.fill_frame)
        try:
            if fid is not None and not pd.isna(fid) and int(fid) > 0:
                return f"https://images.fotmob.com/image_resources/playerimages/{int(fid)}.png"
        except (TypeError, ValueError):
            continue
    return ""


def extra_photo_map(league: str) -> dict[str, str]:
    """players_full에 없는 선수의 Transfermarkt 사진 폴백."""
    if league in _EXTRA_PHOTO_CACHE:
        return _EXTRA_PHOTO_CACHE[league]

    result: dict[str, str] = {}
    for table, photo_column in (
        ("transfers", "photo"),
        ("transfermarkt_contracts", "tm_photo"),
        ("transfermarkt_injuries", "tm_photo"),
    ):
        frame = ds.read_table(table, league=league)
        if (
            frame is None
            or photo_column not in frame.columns
            or "player" not in frame.columns
        ):
            continue
        for _, row in frame.iterrows():
            photo = str(row.get(photo_column) or "")
            if photo.startswith("http"):
                key = unidecode(str(row.get("player"))).lower().strip()
                result.setdefault(key, photo)

    _EXTRA_PHOTO_CACHE[league] = result
    return result


def resolve_photo(name, resolve, league: str) -> str:
    """이름 → players_full 사진, 없으면 Transfermarkt 폴백."""
    if not name:
        return ""
    row = resolve(name)
    photo = photo_url(row) if row is not None else ""
    key = unidecode(str(name)).lower().strip()
    return photo or extra_photo_map(league).get(key, "")


_FRAME_CACHE: dict = {}

# 배포 빌드에서 미리 만든 선수 표·출전 포지션 집계(scripts/precompute_team_units.py → data/runtime_cache/).
# Render 무료(0.1 CPU)는 깰 때마다 8개 리그 × 두 시즌 표를 다시 만드느라(로컬 20~40초 → 운영 수 분)
# 홈 빅매치·Overview 가 70초 제한을 넘겼다(2026-10-15). 같은 DB(sha256)로 만든 것만 쓴다.
RUNTIME_CACHE = ds.DB_PATH.parent / "runtime_cache"


def same_build(db_sha) -> bool:
    """캐시가 지금 DB 로 만든 것인가 — 만들 때의 DB 지문(sha256)이 지금 DB 와 같을 때만. 파일 시각은 받거나 옮기면 바뀌고,
    크기는 값만 바뀐 DB 와 같다(2026-12-31). 지문은 받을 때 적어 둔 것을 읽는다(src/live_sync.db_sha)."""
    import live_sync  # noqa: PLC0415
    return bool(db_sha) and db_sha == live_sync.db_sha()


def _disk_get(name: str):
    import pickle  # noqa: PLC0415
    path = RUNTIME_CACHE / name
    try:
        if path.exists():
            with path.open("rb") as f:
                obj = pickle.load(f)
            if same_build(obj.get("db")):
                return obj["data"]
    except Exception:  # noqa: BLE001 — 깨진·옛 캐시는 무시하고 다시 만든다
        return None
    return None


def disk_old(name: str) -> tuple | None:
    """(내용, 만든 시각) — 어느 DB 로 만든 것이든. 새로 만들지 못할 때 지난번 것을 날짜와 함께 쓰는 곳(ARENA)만 부른다."""
    import datetime as dt  # noqa: PLC0415
    import pickle  # noqa: PLC0415
    path = RUNTIME_CACHE / name
    try:
        obj = pickle.loads(path.read_bytes())
        return obj["data"], obj.get("at") or dt.datetime.fromtimestamp(path.stat().st_mtime, dt.timezone.utc).isoformat(timespec="seconds")
    except Exception:  # noqa: BLE001 — 없거나 깨진 것
        return None


def disk_put(name: str, data, at: str = "") -> None:
    """at = 지난번 것을 그대로 다시 싣는다(그때 만든 시각) — 지금 DB 의 것으로 읽히지 않게 지문은 비운다."""
    import datetime as dt  # noqa: PLC0415
    import pickle  # noqa: PLC0415

    import live_sync  # noqa: PLC0415
    RUNTIME_CACHE.mkdir(parents=True, exist_ok=True)
    with (RUNTIME_CACHE / name).open("wb") as f:
        pickle.dump({"db": "" if at else live_sync.db_sha(), "at": at or dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "data": data},
                    f, protocol=pickle.HIGHEST_PROTOCOL)


def frame_cache_name(league: str, season: str | None) -> str:
    return f"frame_{league}_{season or 'cur'}.pkl"


def _detail_cover(frame) -> dict[str, str]:
    """세부 지표 열 → 그 값을 만든 원천이 반영한 출전 분 열(top_up_league 용). 열을 frame 에 붙인다.
    Sofascore 열 = ss_minutes · FBref 횟수 지표(Sofascore 합계로 다시 계산한 행이면 ss_minutes, 아니면 주간 분) ·
    xG 계열(Understat 최신이면 지금 분 = 채울 것 없음, 아니면 주간 분) · 나머지 = 주간(FBref) 분."""
    import allcomp_stats as acs  # noqa: PLC0415
    from merge_sofascore import _FB_FROM_SS, _SS_COLS  # noqa: PLC0415
    from season_totals import _US_P90  # noqa: PLC0415
    fb = pd.to_numeric(frame["_fb_minutes"], errors="coerce") if "_fb_minutes" in frame.columns else pd.to_numeric(frame["minutes"], errors="coerce")
    frame["_fb_minutes"] = fb
    ss = pd.to_numeric(frame.get("ss_minutes"), errors="coerce") if "ss_minutes" in frame.columns else fb
    src = frame["fb_counts_src"].astype(str) if "fb_counts_src" in frame.columns else pd.Series("", index=frame.index)
    frame["_cov_counts"] = ss.where(src == "sofascore", fb)
    xg = frame["_xg_src"].astype(str) if "_xg_src" in frame.columns else pd.Series("", index=frame.index)
    frame["_cov_xg"] = pd.to_numeric(frame["minutes"], errors="coerce").where(xg.isin(["understat_live", "fotmob", "sofascore"]), fb)
    return {c: ("ss_minutes" if c in _SS_COLS else "_cov_counts" if c in _FB_FROM_SS else "_cov_xg" if c in _US_P90
                else "_fb_minutes") for c in acs.MAP}


def player_frame(league: str, season: str | None = None):
    """players_full과 대회별 선발 수를 합친 선수 데이터 단일 진입점.

    리그 레벨(_league_level)과 리그 내 순위 폼(_form)을 붙인다. 요청마다 수십 번 불리므로 DB 수정
    시각 기준으로 캐시하고, 호출부가 고쳐 써도 안전하게 사본을 준다. season(예: "2025_2026")을 주면
    그 시즌 표(지난 시즌 대비 성장 계산용).
    """
    if season == f"{SEASON_START}_{SEASON_START + 1}":
        season = None                   # 이번 시즌을 이름으로 불러도 같은 표(포지션 OVR·캐시) — fee_comps
    key = (league, season, ds._db_mtime())
    hit = _FRAME_CACHE.get(key)
    if hit is not None:
        return hit.copy()
    frame = _raw_frame(league, season)
    if frame is None:
        return None
    if season is None and "_main_pos" not in frame.columns:   # 이번 시즌 = 포지션별 OVR(대표 포지션 OVR 을 _ovr 로)
        if _POS_BUSY[0]:
            return frame.copy()         # 포지션 표를 계산하는 중(세부 지표 표가 이 표를 부름) — 공통 OVR 표 그대로
        apply_positions(league, frame)
    if len(_FRAME_CACHE) > 24:          # 8개 리그 × 이번·지난 시즌(16) + 여유 — 넘치면 전부 비워 다시 계산하므로 넉넉히
        _FRAME_CACHE.clear()
    _FRAME_CACHE[key] = frame
    return frame.copy()


_RAW_CACHE: dict = {}
_POS_BUSY = [0]


def _raw_frame(league: str, season: str | None):
    """포지션 OVR 을 붙이기 전 선수 표(빌드 캐시 → 없으면 계산). 붙인 뒤에도 같은 객체라 메모리를 두 배로 쓰지 않는다."""
    key = (league, season, ds._db_mtime())
    hit = _RAW_CACHE.get(key)
    if hit is not None:
        return hit
    frame = _disk_get(frame_cache_name(league, season))
    if frame is None:
        frame = _build_frame(league, season)
    if frame is not None:
        if len(_RAW_CACHE) > 24:
            _RAW_CACHE.clear()
        _RAW_CACHE[key] = frame
    return frame


@contextmanager
def pos_busy():
    """포지션 표 계산 중 — player_frame 이 공통 OVR 표를 그대로 준다(세부 지표 표 → player_frame → 포지션 표 순환 끊기)."""
    _POS_BUSY[0] += 1
    try:
        yield
    finally:
        _POS_BUSY[0] -= 1


def apply_positions(league: str, frame: pd.DataFrame) -> None:
    """이번 시즌 표에 포지션별 OVR(src/position_ovr.py) — _ovr_common(공통) · _ovr(대표 포지션 OVR, 표시값 버티기 뒤) ·
    _ovr_pos_raw(대표 반올림 전) · _main_pos · _pos_ovr({역할: OVR} JSON) · _pos_fam({역할: 익숙함 0~1} JSON). 표는 8개 리그를 함께 봐야 해서(같은 템플릿 백분위) api.main._position_table 이 만든다.
    실패하면 공통 OVR 그대로 두고 _main_pos 만 비운다(다음 DB 에서 다시)."""
    import json  # noqa: PLC0415
    if "_ovr_common" not in frame.columns:
        frame["_ovr_common"] = frame["_ovr"]
    try:
        from api import main as M  # noqa: PLC0415
        table = M._position_table().get(league, {})
    except Exception as e:  # noqa: BLE001
        print(f"[position_ovr] {league}: 공통 OVR 그대로 {type(e).__name__}: {e}")
        table = {}
    mains, ovrs, raws, by, fam = [], [], [], [], []
    for idx, common in zip(frame.index, frame["_ovr_common"]):
        r = table.get(idx)
        mains.append(r["main"] if r else None)
        ovrs.append(r["ovr"] if r else common)
        raws.append(r["raw"] if r else None)
        by.append(json.dumps(r["by_role"], separators=(",", ":")) if r and r["by_role"] else None)
        fam.append(json.dumps(r["fam"], separators=(",", ":")) if r and r.get("fam") else None)
    frame["_ovr"] = ovrs
    frame["_ovr_pos_raw"] = raws
    frame["_main_pos"] = mains
    frame["_pos_ovr"] = by
    frame["_pos_fam"] = fam


_MOVED_CACHE: dict = {}
_ROLE_CACHE: dict = {}
_DOB_CACHE: dict = {}


def _birth_dates() -> dict[str, str]:
    """tm_id → 생년월일(TM 계약 표, 전 리그 — 리그를 옮긴 선수도). DB 시각마다 한 번."""
    key = ds._db_mtime()
    hit = _DOB_CACHE.get(key)
    if hit is not None:
        return hit
    from leagues import LEAGUES  # noqa: PLC0415
    out: dict[str, str] = {}
    for lg in LEAGUES:
        t = ds.read_table("transfermarkt_contracts", league=lg)
        if t is None or t.empty or not {"tm_id", "birth_date"} <= set(t.columns):
            continue
        for tid, b in zip(t["tm_id"], t["birth_date"]):
            try:
                if b == b and b and tid == tid:
                    out.setdefault(str(int(float(tid))), str(b)[:10])
            except (TypeError, ValueError):
                continue
    _DOB_CACHE.clear()
    _DOB_CACHE[key] = out
    return out


def season_end_age(frame: pd.DataFrame, season: str) -> pd.Series:
    """지난 시즌 표의 나이 → 그 시즌이 끝난 날(다음 해 7/1) 나이. 지난 시즌 표의 나이는 시즌 시작 때 값인데
    시장가치는 시즌 끝(7/1) 값이라, 한 살 어린 나이로 OVR 을 계산해 베테랑 보정(30~32세 +1.2)·유망주 잠재력 몫
    빼기(22~23세 +0.8)가 한 해만큼 어긋났다 — '지난 시즌 대비'가 나이와 상관없이 +1 떠 있었다(2026-11-05).
    생년월일(TM)이 있으면 그것으로, 없으면 시즌 시작 나이 + 1."""
    end = pd.Timestamp(f"{int(season[:4]) + 1}-07-01")
    dob = _birth_dates()
    age = pd.to_numeric(frame.get("age"), errors="coerce")
    tid = frame["tm_id"] if "tm_id" in frame.columns else pd.Series(None, index=frame.index)

    def one(t, a):
        try:
            b = dob.get(str(int(float(t)))) if t == t and t is not None else None
        except (TypeError, ValueError):
            b = None
        if b:
            d = pd.to_datetime(b, errors="coerce")
            if d == d:
                return float((end - d).days // 365.25)
        return a + 1 if a == a else a
    return pd.Series([one(t, a) for t, a in zip(tid, age)], index=frame.index, dtype="float64")


def role_counts(season: str | None = None) -> dict:
    """전 리그 ESPN 선발(그 시즌 1.0 + 직전 시즌 0.5) → {정규화 이름: Counter(역할)} — src/positions.py."""
    import positions as ps  # noqa: PLC0415
    from leagues import DATA_DIR, SEASON_START  # noqa: PLC0415
    from player_names import read_lineup_csv  # noqa: PLC0415
    start = int(season[:4]) if season else SEASON_START
    key = (start, ds._db_mtime())
    if key in _ROLE_CACHE:
        return _ROLE_CACHE[key]
    disk = _disk_get(f"roles_{start}.pkl")
    if disk is not None:
        _ROLE_CACHE[key] = disk
        return disk
    frames, weights = [], []
    for tag, w in ((f"{start}_{start + 1}", 1.0), (f"{start - 1}_{start}", 0.5)):
        for path in sorted(DATA_DIR.glob(f"espn_lineups*_{tag}.csv")):
            try:
                frames.append(read_lineup_csv(path, ["squad", "event_id", "formation", "starter", "player",
                                                     "espn_pos", "formation_place"]))   # 이름 정규화
                weights.append(w)
            except (ValueError, OSError):
                continue
    if len(_ROLE_CACHE) > 4:          # 이번·지난 시즌 둘을 번갈아 부르므로 하나만 남기면 매번 다시 계산했다
        _ROLE_CACHE.clear()
    _ROLE_CACHE[key] = ps.role_counts(frames, weights)
    return _ROLE_CACHE[key]


def _played_line(frame: pd.DataFrame, season: str | None) -> list:
    """실제로 선 자리(선발 3회+)의 라인 — TM 이 '수비형 미드'로 둔 풀백(Lewis-Skelly) 등을 실제 역할로."""
    import positions as ps  # noqa: PLC0415
    rc = role_counts(season)
    out = []
    for name, tmp in zip(frame["player"], frame.get("tm_position", pd.Series([None] * len(frame), index=frame.index))):
        prof = ps.profile(ps.lookup(rc, name), tmp if isinstance(tmp, str) else None)
        out.append(ps.LINE_OF.get(prof.get("primary")) if prof.get("source") != "tm" else None)
    return out


def _nk(row) -> str:
    k = row.get("norm_key")
    return unidecode(str(k if isinstance(k, str) and k.strip() else row.get("player") or "")).lower().strip()


def _moved_out(season: str | None) -> set[tuple[str, str]]:
    """(norm_key, 떠난 팀) — 다른 팀(전 리그)에 TM 매칭된 행이 있고 그 행의 직전 팀이 이 팀인 선수."""
    from leagues import LEAGUES  # noqa: PLC0415
    key = (season, ds._db_mtime())
    if key in _MOVED_CACHE:
        return _MOVED_CACHE[key]
    out: set[tuple[str, str]] = set()
    for lg in LEAGUES:
        f = ds.read_table("players_full", league=lg, season=season)
        if f is None or "tm_id" not in f.columns or "prev_squad" not in f.columns:
            continue
        for _, r in f[f["tm_id"].notna() & f["prev_squad"].notna()].iterrows():
            if r["prev_squad"] != r.get("squad"):
                out.add((_nk(r), str(r["prev_squad"])))
    _MOVED_CACHE.clear()
    _MOVED_CACHE[key] = out
    return out


def match_rows(league: str):
    """경기별 출전·골·도움·평점 — 원천 평균 합본(src/match_ratings.py), 없으면 FotMob 경기별 표(11/29 에서 멈춤).
    세부 기록(슈팅·xG …)이 필요한 곳만 fotmob_match_ratings 를 직접 읽는다."""
    t = ds.read_table("match_ratings", league=league)
    return t if t is not None and not t.empty else ds.read_table("fotmob_match_ratings", league=league)


def _build_frame(league: str, season: str | None = None):
    frame = ds.read_table("players_full", league=league, season=season)
    if frame is None:
        return None

    frame = frame.copy()
    if season is not None and "age" in frame.columns:      # 지난 시즌 표 — 나이를 시장가치와 같은 때(시즌 끝)로
        frame["age"] = season_end_age(frame, season)
    # 이적 전 팀 잔류 행 제거 — 시즌 중 옮긴 선수의 옛 팀 행(TM 매칭 없음)이 리그 목록에 중복으로 남아
    # 'Enzo Fernández(Chelsea) 89' 처럼 보였다. 새 팀 행의 직전 팀이 이 팀일 때만(동명이인 보호).
    if "tm_id" in frame.columns:
        moved = _moved_out(season)
        if moved:
            stale = frame["tm_id"].isna() & pd.Series(
                [(_nk(r), str(r.get("squad"))) in moved for _, r in frame.iterrows()], index=frame.index)
            frame = frame[~stale].copy()
    # 리그 출전인데 표에 없는 선수 줄 + 원천마다 이름이 다른 선수 짝(src/live_roster.py) — 주간 표(FBref)가 멈추거나 늦어도
    # 경기 20분 뒤 FotMob 기록으로. 2026-11-03 사용자: 메슬리에 '출전 없음' → FBref 10/13 캐시, 그 뒤 데뷔 선수가 표에 없었다
    if season is None:
        try:
            import live_roster as lr  # noqa: PLC0415
            from leagues import SEASON_START as _S0  # noqa: PLC0415
            frame = lr.add_debuts(frame, match_rows(league), league,
                                  ds.read_table("fotmob_squads", league=league),
                                  ds.read_table("transfermarkt_contracts", league=league),
                                  prev_read=lambda lg, s: ds.read_table("players_full", league=lg, season=s),
                                  season_start=_S0, version=ds._db_mtime(),
                                  squads_read=lambda lg: ds.read_table("fotmob_squads", league=lg))
        except Exception as e:  # noqa: BLE001 — 경기별 기록이 없으면 주간 표 그대로
            print(f"[live_roster] {league}: 건너뜀 {type(e).__name__}: {e}")
    # 평점 리그 보정용(ratings_v3) — 행마다 리그 레벨을 실어 어느 호출부에서든 같은 보정이 되게
    import league_level  # noqa: PLC0415
    frame["_league_level"] = league_level.level(league)
    if "norm_key" not in frame.columns:
        frame["norm_key"] = None
    missing = frame["norm_key"].isna() | frame["norm_key"].astype(str).str.strip().isin(
        ["", "nan", "None"]
    )
    if missing.any():
        frame.loc[missing, "norm_key"] = frame.loc[missing, "player"].map(
            lambda value: unidecode(str(value)).lower().strip()
        )

    try:
        usage = pd.read_csv(
            data_path("player_comp_usage", league, season),
            usecols=[
                "squad",
                "norm_key",
                "ucl_starts",
                "uel_starts",
                "conf_starts",
                "cup_starts",
            ],
        )
        frame = frame.merge(usage, on=["squad", "norm_key"], how="left")
    except (OSError, KeyError, ValueError):
        pass
    # 평점 = Sofascore + FotMob 두 출처 평균(src/rating_blend.py) — 직전·2시즌 전 기록도 FotMob 으로 보강
    try:
        import rating_blend as rb  # noqa: PLC0415
        frame = rb.attach(frame, league, season, lambda lg, s: ds.read_table("fotmob_ratings", league=lg, season=s))
        if season is None:                                   # 세 번째 원천 365Scores(이번 시즌만 수집) — src/fetch_365_ratings.py
            frame = rb.attach_365(frame, ds.read_table("s365_ratings", league=league))
        from leagues import LEAGUES as _LG  # noqa: PLC0415
        frame = rb.blend(frame, lite=bool(getattr(_LG.get(league), "lite", False)))
    except Exception as e:  # noqa: BLE001 — FotMob 표가 없으면 Sofascore 만
        print(f"[rating_blend] {league} {season}: 건너뜀 {type(e).__name__}: {e}")
    # 골·도움·출전 분을 경기 직후 값으로 — 경기별 합본의 리그 경기 합이 FBref(주간)보다 최신일 때(src/season_totals.py).
    # 2026-10-20 사용자: 홀란 리그 8골인데 6골. OVR·리더·득점왕이 모두 이 표를 읽으므로 여기 한 곳에서.
    if season is None:
        # 입단일 = 계약 만료일이거나 미래면 TM 표를 잘못 읽은 값(39명) — '입단 2028' 로 보였다(2026-12-29)
        if {"tm_joined_date", "tm_contract_until"} <= set(frame.columns):
            j = frame["tm_joined_date"].astype(str).str[:10]
            bad = (j == frame["tm_contract_until"].astype(str).str[:10]) | ((j > kst.clock().isoformat()) & j.str.match(r"\d{4}-"))
            frame = frame.assign(tm_joined_date=frame["tm_joined_date"].mask(bad))
        try:
            import season_totals as st  # noqa: PLC0415
            # xG 계열 먼저(FBref 분과 비교해야 하므로 FotMob 이 분을 바꾸기 전에) — Understat 매일, 5대 리그
            frame["_fb_minutes"] = pd.to_numeric(frame.get("minutes"), errors="coerce")   # 주간 표(FBref)가 반영한 분 — 세부 지표 채우기용
            frame = st.apply_understat_live(st.blank_missing_xg(frame), ds.read_table("understat_players", league=league))
            # Understat 가 없거나(빅5 밖·접속 불가) 낡은 선수는 FotMob(Opta) 리그 경기 합으로 — 2026-11-03 사용자 '대체 사이트'
            frame = st.apply_fotmob_xg(frame, ds.read_table("fotmob_match_ratings", league=league), league)
            frame = st.apply_sofa_xg(frame)                  # 둘 다 멈춘 동안 Sofascore 시즌 합(2026-12-23)
            frame = st.apply_live_totals(frame, match_rows(league), league)
            frame = st.apply_gk_live(frame, ds.read_table("players_sofascore_stats", league=league))   # GK 클린시트% 최신
        except Exception as e:  # noqa: BLE001 — 경기별 기록이 없으면 FBref 그대로
            print(f"[season_totals] {league}: 건너뜀 {type(e).__name__}: {e}")
        # 세부 지표 — 원천(Sofascore 매일·FBref 주간, 둘 다 이 PC 에서만 받음)이 아직 반영하지 않은 최근 리그 경기를
        # FotMob 경기별 기록(클라우드 매일)으로 채운다(src/allcomp_stats.top_up_league). PC 가 꺼져도 레이더·템플릿이 멈추지 않게(2026-10-27)
        try:
            import allcomp_stats as acs  # noqa: PLC0415
            frame = acs.top_up_league(frame, ds.read_table("fotmob_match_ratings", league=league), _detail_cover(frame))
        except Exception as e:  # noqa: BLE001
            print(f"[topup] {league}: 건너뜀 {type(e).__name__}: {e}")
    # 유럽·컵 평점(그 시즌 + 직전 시즌) — OVR 경기력이 리그 평점만 보던 것(src/allcomp_stats.py, 2026-10-21 PSG).
    # 지난 시즌 표에도 같은 방식으로 붙인다 — '지난 시즌 OVR'(▲▼ 비교 기준)이 유럽 평점 없이 계산돼 올 시즌 OVR 과
    # 공식이 달랐다(크바라츠헬리아 지난 시즌 87 로 보여 +2, 같은 공식이면 90 → −1, 2026-10-21 검수)
    try:
        import allcomp_stats as acs  # noqa: PLC0415
        from leagues import SEASON_START as _S0  # noqa: PLC0415
        rd = lambda t, lg, s: ds.read_table(t, league=lg, season=s)   # noqa: E731
        ver = ds._db_mtime()
        y0 = int(season[:4]) if season else _S0
        frame = acs.attach_x(frame, acs.x_tables(rd, f"{y0}_{y0 + 1}", ver), acs.x_tables(rd, f"{y0 - 1}_{y0}", ver))
        # 대표팀 경기(nt_*) — OVR 경기력에만(폼·세부 지표는 클럽 경기). 2026-10-27 사용자: 국대 활약도 넣자
        frame = acs.attach_x(frame, acs.nt_tables(rd, f"{y0}_{y0 + 1}", ver), acs.nt_tables(rd, f"{y0 - 1}_{y0}", ver),
                             names=("nt", "prev_nt"))
        # 키퍼 큰 무대 몫(rv3 gk_stage) — 지난 시즌 기록을 모으지 않은 리그에서 뛰었거나 표 밖에서 온 선수는 '안 뛴 것'이 아니라 '모름'.
        # 지난 시즌 표엔 그 전 시즌이 통째로 없다
        got = acs.x_leagues(rd, f"{y0 - 1}_{y0}", ver)
        pl = frame["prev_league"] if "prev_league" in frame.columns else pd.Series(None, index=frame.index, dtype=object)
        frame["_prev_x_known"] = [bool(p in got) for p in pl]
        frame["_prev_nt_known"] = season is None
    except Exception as e:  # noqa: BLE001 — 경기별 기록이 없으면 리그 평점만
        print(f"[allcomp] {league} {season or ''}: 건너뜀 {type(e).__name__}: {e}")
    # 나이·세부 포지션 빈칸 — FotMob 팀 명단(src/fotmob_squads.py)으로. 'Mahdi Jazuli MF 0세'(TM 은 'Mahdi Nicoll-Jazuli'라
    # 못 붙음)처럼 8개 리그 158명이 나이 없이 '0세'로 보였다(2026-10-22 사용자). 이번 시즌 표만
    if season is None:
        try:
            import fotmob_squads as fsq  # noqa: PLC0415
            frame = fsq.fill_frame(frame, ds.read_table("fotmob_squads", league=league),
                                   ds.read_table("fotmob_player_info", league=league),
                                   ds.read_table("fotmob_match_ratings", league=league))
        except Exception as e:  # noqa: BLE001
            print(f"[fotmob_squads] {league}: 건너뜀 {type(e).__name__}: {e}")
    import ratings_v3 as rv3  # noqa: PLC0415
    try:
        frame["_line"] = _played_line(frame, season)
    except Exception:  # noqa: BLE001 — 라인업이 없으면 TM 역할로
        frame["_line"] = None
    frame = rv3.add_form_column(frame)
    # 최근 폼(최근 3·5경기, 전 대회) — FotMob 경기별 평점(src/recent_form.py). 지난 시즌 표엔 붙이지 않는다
    if season is None:
        try:
            import recent_form as rf  # noqa: PLC0415
            # 최근 폼 — 경기별 평점 원천 평균(src/match_ratings.py), 없으면 FotMob 경기별 표(2026-12 FotMob 막힌 뒤 11/29 에서 멈췄다)
            _mr = ds.read_table("match_ratings", league=league)
            frame = rf.add_recent_form(frame, _mr if _mr is not None and not _mr.empty
                                       else ds.read_table("fotmob_match_ratings", league=league))
        except Exception as e:  # noqa: BLE001 — 경기별 평점 표가 없으면 시즌 폼만
            print(f"[recent_form] {league}: 건너뜀 {type(e).__name__}: {e}")
    # OVR 은 행 데이터만으로 정해지므로 표를 만들 때 한 번만 — 추천 1회에 3,500번 다시 계산하던 것.
    # 반올림 전 값(_ovr_raw)도 — 포지션 OVR 과 표시값 버티기(api _position_table)가 쓴다
    frame["_ovr_raw"] = [rv3.ovr_of_row(r, exact=True) for _, r in frame.iterrows()]
    # TEAM FORM(v3.15) — 팀 몫을 더하기 전 OVR 로 리그 안 '스쿼드 수준 ~ 승점' 회귀를 세워 잔차를 붙이고 다시 계산.
    # 2026-11-05 사용자: 라치오 1위인데 OVR 낮고 맨유 꼴찌인데 86~87 — 순위를 따라 움직이게
    frame["_ovr_base"] = frame["_ovr_raw"]
    frame["_team_resid"], frame["_team_games"] = None, None
    try:
        resid = rv3.team_residuals(frame, ds.read_table("standings", league=league, season=season))
    except Exception as e:  # noqa: BLE001 — 순위표가 없으면 팀 몫 없이
        print(f"[team_form] {league} {season or ''}: 건너뜀 {type(e).__name__}: {e}")
        resid = {}
    if resid:
        frame["_team_resid"] = frame["squad"].astype(str).map(lambda t: resid.get(t, (None, None))[0])
        frame["_team_games"] = frame["squad"].astype(str).map(lambda t: resid.get(t, (None, None))[1])
        frame["_ovr_raw"] = [rv3.ovr_of_row(r, exact=True) for _, r in frame.iterrows()]
    frame["_ovr"] = [int(round(v)) for v in frame["_ovr_raw"]]
    # 이번 시즌 활약의 끝 — 자리 지표 몫도 그 위로 올리지 않게(api _position_table → position_ovr.limit)
    frame["_season_top"] = pd.Series([rv3.season_top(r) if v >= rv3.RISE_ELITE - 3 else None for v, (_, r) in zip(frame["_ovr_raw"], frame.iterrows())],
                                   index=frame.index, dtype="float64")
    return frame
