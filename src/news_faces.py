"""뉴스 IN THE NEWS — 최근 2주 기사에 이름이 나온 이 팀 선수(web/components/news/Faces.tsx). 기사 수·종류·날짜별 수·최근 기사 몇 건."""
from __future__ import annotations

import datetime as dt

DAYS, TOP, LATEST = 14, 9, 5
KINDS = ("transfer", "injury", "match", "interview", "official", "other")


def faces(arts: list[dict], end: dt.date) -> list[dict]:
    """arts: {players, day(YYYY-MM-DD), kind, stage, headline, headline_en, source, link}. 같은 제목(여러 곳에 실린 기사)은 한 건."""
    first = end - dt.timedelta(days=DAYS - 1)
    got: dict[str, dict] = {}
    for a in sorted(arts, key=lambda a: a["day"], reverse=True):
        try:
            i = (dt.date.fromisoformat(a["day"]) - first).days
        except ValueError:
            continue
        if not 0 <= i < DAYS:
            continue
        for p in dict.fromkeys(a["players"]):
            f = got.setdefault(p, {"player": p, "n": 0, "days": [0] * DAYS, "kinds": {}, "articles": [], "_seen": set()})
            key = " ".join(str(a["headline_en"] or a["headline"]).lower().split())[:70]
            if key in f["_seen"]:
                continue
            f["_seen"].add(key)
            f["n"] += 1
            f["days"][i] += 1
            k = a["kind"] if a["kind"] in KINDS else "other"
            f["kinds"][k] = f["kinds"].get(k, 0) + 1
            if len(f["articles"]) < LATEST:
                f["articles"].append({x: a.get(x, "") for x in ("headline", "headline_en", "source", "link", "kind", "stage", "day")})
    out = sorted(got.values(), key=lambda f: (-f["n"], f["player"]))[:TOP]
    return [{k: v for k, v in f.items() if k != "_seen"} for f in out]
