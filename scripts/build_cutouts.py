"""선수 컷아웃(배경 없는 사진) 표 → web/public/cutouts/{리그}.json  {"팀": {"선수": "422685" | "422685/141746"}}

앞 = FotMob 번호(전 리그, 192×192 얼굴 18KB — 작은 자리) · 뒤 = 프리미어리그 공식 번호(EPL, 상반신 — 큰 자리). 이미지는 받지 않고 번호만 담는다 — 주소는 web/lib/cutouts.ts.
이름·팀은 서버가 쓰는 선수 표(player_frame) 그대로라 화면 이름과 항상 같다. TM 사진은 배경이 제각각이라 네모로 오려 붙인 티가 났다(2026-12-24).

    python scripts/build_cutouts.py [리그 …]      # 없으면 전 리그 · ids = TM 번호 표만
매주 화요일 kg_reload.yml 이 돌린다(서버 DB 를 이미 만들어 둔 작업) — 이적·새 등록 선수가 사진 없이 남지 않게(2026-12-28).
"""
from __future__ import annotations

import json
import sys
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT)]

import pandas as pd  # noqa: E402
import requests  # noqa: E402

import fetch_fpl_bps as fpl  # noqa: E402
from api.services.player_data import player_frame  # noqa: E402
from leagues import LEAGUES  # noqa: E402
from squads import to_ours  # noqa: E402
from unidecode import unidecode  # noqa: E402

OUT, SRC = ROOT / "web" / "public" / "cutouts", ROOT / "data"
KEEP = 0.7            # 새 표가 지난번의 이 비율보다 작으면 원천 이상으로 보고 덮지 않는다(이적시장 뒤에도 이만큼은 안 준다)
PL = "https://resources.premierleague.com/premierleague25/photos/players/500x500/{}.png"


def norm(s: str) -> str:
    return " ".join(unidecode(str(s)).lower().replace("-", " ").replace("'", "").split())


def _num(v) -> int | None:
    try:
        return int(v) if v is not None and not pd.isna(v) and int(v) > 0 else None
    except (TypeError, ValueError):
        return None


def premier_codes(frame: pd.DataFrame) -> dict[tuple[str, str], int]:
    """(팀, 선수) → 프리미어리그 사진 번호. 같은 팀에서 이름이 같거나, 성이 하나뿐으로 맞을 때만. 사진이 실제로 있는 번호만."""
    boot, ours = fpl._get("bootstrap-static/"), sorted(set(frame["squad"].dropna().astype(str)))
    teams = {t["id"]: to_ours(t["name"], "EPL", ours) or t["name"] for t in boot["teams"]}
    by: dict[str, dict[str, int]] = {}
    for el in boot["elements"]:
        by.setdefault(teams.get(el["team"], ""), {})[norm(fpl.player_name(el))] = int(el["code"])
    out = {}
    for r in frame[["squad", "player"]].dropna().itertuples(index=False):
        own, n = by.get(r.squad, {}), norm(r.player)
        code = own.get(n)
        if code is None:
            hits = {c for k, c in own.items() if k.split()[-1:] == n.split()[-1:] or set(k.split()) >= set(n.split()) or set(n.split()) >= set(k.split())}
            code = hits.pop() if len(hits) == 1 else None
        if code:
            out[(r.squad, r.player)] = code

    def alive(code: int) -> bool:
        try:
            return requests.head(PL.format(code), timeout=15).status_code == 200
        except requests.RequestException:
            return False
    codes = sorted(set(out.values()))
    with ThreadPoolExecutor(8) as ex:
        ok = dict(zip(codes, ex.map(alive, codes)))
    return {k: c for k, c in out.items() if ok[c]}


def bench(league: str, frame: pd.DataFrame) -> pd.DataFrame:
    """이번 시즌 출전이 없어 선수 표에 없는 등록 선수(장기 부상 등) — 결장 목록에 나온다. 번호는 FotMob 명단·지난 평점에서 이름이 한 사람으로만 맞을 때."""
    fs = sorted(SRC.glob(f"transfermarkt_contracts_{'' if league == 'EPL' else league + '_'}[0-9]*_[0-9]*.csv"))   # 맨 뒤 = 이번 시즌
    if not fs:
        return pd.DataFrame(columns=["squad", "player", "fotmob_id"])
    have = {(r.squad, norm(r.player)) for r in frame[["squad", "player"]].dropna().itertuples(index=False)}
    x = pd.read_csv(fs[-1], usecols=["squad", "player"]).dropna().drop_duplicates()
    x = x[[(t, norm(p)) not in have for t, p in x.itertuples(index=False)]].copy()
    ids = known_ids()
    x["fotmob_id"] = [next(iter(ids[norm(p)])) if len(ids.get(norm(p), ())) == 1 else None for p in x["player"]]
    return x


@lru_cache(1)
def known_ids() -> dict[str, set[int]]:
    """이름 → FotMob 번호들(전 리그·전 시즌). 동명이인이면 번호가 둘 이상이라 쓰지 않는다."""
    out: dict[str, set[int]] = {}
    for f in [*SRC.glob("fotmob_squads_*.csv"), *SRC.glob("fotmob_ratings_*.csv"), *SRC.glob("fotmob_injury_changes_*.csv")]:
        d = pd.read_csv(f, low_memory=False)
        if {"player", "fotmob_id"} <= set(d.columns):
            for p, i in d[["player", "fotmob_id"]].dropna().drop_duplicates().itertuples(index=False):
                if _num(i):
                    out.setdefault(norm(p), set()).add(int(i))
    return out


def saved(name: str) -> dict:
    p = OUT / f"{name}.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}


def premier_or_saved(frame: pd.DataFrame) -> dict[tuple[str, str], int]:
    """공식 번호 — 프리미어리그 쪽이 막히면 지난번에 찾은 번호를 그대로(상반신 사진이 통째로 사라지지 않게)."""
    old = {(t, p): int(v.split("/")[1]) for t, ps in saved("EPL").items() for p, v in ps.items() if "/" in v}
    try:
        new = premier_codes(frame)
    except (requests.RequestException, ValueError, KeyError) as e:
        print(f"EPL: 공식 번호 원천 실패({type(e).__name__}) — 지난번 번호 {len(old)}개 유지")
        return old
    return new if len(new) >= KEEP * len(old) else {**old, **new}


def shrunk(new: dict, old: dict) -> bool:
    """새 표가 지난번보다 크게 작은가 — 원천(FotMob 명단·선수 표)이 비었을 때 멀쩡한 표를 덮지 않게."""
    count = lambda d: sum(len(v) if isinstance(v, dict) else 1 for v in d.values())  # noqa: E731
    return count(new) < KEEP * count(old)


def build(league: str) -> dict[str, dict[str, str]]:
    frame = player_frame(league)
    frame = pd.concat([frame, bench(league, frame)], ignore_index=True)
    pl = premier_or_saved(frame) if league == "EPL" else {}
    out: dict[str, dict[str, str]] = {}
    for r in frame.to_dict("records"):
        key, fid = (r.get("squad"), r.get("player")), next((x for x in map(_num, (r.get("fm_id"), r.get("fm_photo_id"), r.get("fotmob_id"))) if x), None)
        v = f"{fid or ''}/{pl[key]}" if key in pl else str(fid or "")
        if v and key[0] and key[1]:
            out.setdefault(str(key[0]), {})[str(key[1])] = v
    mins = pd.to_numeric(frame.get("minutes"), errors="coerce").fillna(0) >= 450
    have = sum(bool(out.get(s, {}).get(p)) for s, p in frame.loc[mins, ["squad", "player"]].itertuples(index=False))
    print(f"{league}: {sum(map(len, out.values()))}/{len(frame)}명 · 450분+ {have}/{int(mins.sum())} · 공식 {len(pl)}")
    return out


def tm_ids() -> dict[str, int]:
    """TM 선수 번호 → FotMob 번호(전 리그) — 사진 주소만 아는 옛 부품(components/v2/Photo)이 같은 컷아웃을 쓰게. 앞에서 만든 표를 먼저, 없으면 이름이 한 사람일 때만."""
    out: dict[str, int] = {}
    names = known_ids()
    for lg in LEAGUES:
        fs = sorted(SRC.glob(f"transfermarkt_contracts_{'' if lg == 'EPL' else lg + '_'}[0-9]*_[0-9]*.csv"))
        table = json.loads((OUT / f"{lg}.json").read_text(encoding="utf-8")) if (OUT / f"{lg}.json").exists() else {}
        for f in fs:
            for r in pd.read_csv(f, usecols=["squad", "player", "tm_id"]).dropna().itertuples(index=False):
                own = table.get(r.squad, {}).get(r.player, "").split("/")[0]
                hit = names.get(norm(r.player), set())
                if fid := _num(own or None) or (next(iter(hit)) if len(hit) == 1 else None):
                    out[str(int(r.tm_id))] = fid
    print(f"TM → FotMob {len(out)}명")
    return out


def main(argv: list[str]) -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    for lg in [a for a in argv if a != "ids"] or ([] if argv else list(LEAGUES)):
        d = build(lg)
        if shrunk(d, saved(lg)):
            print(f"::warning title=사진 표 유지::{lg} — 새 표가 지난번의 {KEEP:.0%} 미만이라 덮지 않음")
        elif d:                                     # 빈 표로 덮지 않는다
            (OUT / f"{lg}.json").write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    if (ids := tm_ids()) and not shrunk(ids, saved("ids")):
        (OUT / "ids.json").write_text(json.dumps(ids, separators=(",", ":"), sort_keys=True) + "\n", encoding="utf-8", newline="\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
