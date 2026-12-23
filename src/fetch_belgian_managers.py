"""
벨기에 프로리그 감독 프로필 수집기 — 클럽 위키 문서 인포박스(manager·head coach)에서.

다른 리그 수집기(fetch_eredivisie_managers 등)는 위키 시즌 문서의 감독표를 읽는데, 벨기에 시즌 문서
('2026–27 Belgian Pro League')에는 감독표가 없어 지금까지 벨기에만 감독 프로필이 비었다(2026-10 시즌 전환 메모).
클럽 문서 제목은 data/wiki_titles.json(위키 스쿼드 수집기가 찾아 둔 것), 없으면 위키 검색으로 찾아(인포박스가
축구 클럽일 때만) 캐시에 더한다. 이후 사진·전술·한글 소개 보강은 다른 리그와 같다(enrich_one).
출력: data/manager_profiles_BelgianProLeague_<시즌>.json. 시즌 문서 감독표가 없어 detect_manager_changes 대신
직전 프로필과 비교해 바뀐 감독을 data/manager_changes_BelgianProLeague_<시즌>.csv 에 남긴다(Inbox·홈 감독 변화).

사용: python src/fetch_belgian_managers.py
"""
from __future__ import annotations

import datetime as dt
import json
import re
import sys
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:  # noqa: BLE001
    pass

from enrich_manager_profiles import enrich_one  # noqa: E402
from fetch_manager_photos import _search_photo, _tm_photo  # noqa: E402
from leagues import data_path  # noqa: E402
from sync_manager_profiles import (append_change_log, current_teams, fetch_json, fetch_photo_urls,  # noqa: E402
                                   load_profiles, save_profiles)

LEAGUE = "BelgianProLeague"
API = "https://en.wikipedia.org/w/api.php"
TITLES = Path(__file__).resolve().parent.parent / "data" / "wiki_titles.json"
FALLBACK = ["Club Brugge", "Genk", "Union SG", "Anderlecht", "Antwerp", "Gent", "Westerlo", "Sint-Truiden", "Mechelen",
            "Standard Liège", "Charleroi", "Cercle Brugge", "OH Leuven", "Zulte Waregem", "Dender", "La Louvière"]
# "= " 뒤 공백은 줄을 넘지 않게(공백·탭만) — \s* 가 줄바꿈까지 먹어 빈 감독 칸 다음 줄 "|league =" 를 감독 이름으로 읽었다
# (2026-11-08 라 루비에르 감독 "|league   =", 11/16 점검)
FIELD = re.compile(r"^[ \t]*\|[ \t]*(manager|manager[ _]?title|mgrtitle|head[ _]?coach|coach)[ \t]*=[ \t]*(.*)$", re.I | re.M)


def _api(**params) -> dict:
    return fetch_json(f"{API}?{urllib.parse.urlencode({'format': 'json', 'formatversion': 2, **params})}")


_BOSS = re.compile(r"director|president|general manager|chairman|\bCEO\b", re.I)
_ACTING = re.compile(r"\((caretaker|interim|a\.?i\.?|acting)[^)]*\)|\b(interim|caretaker|acting)\b", re.I)


def infobox_coaches(wikitext: str) -> list[dict]:
    """인포박스가 적은 감독 [{name, title, acting}] — 공동 감독이면 여럿, 비었거나 TBA·공석이면 [].
    같은 'manager' 칸이 구단마다 뜻이 다르다: manager_title 이 단장·사장이면(MLS — LAFC·올랜도·토론토) 감독은 coach 칸이다(2026-12-23)."""
    got: dict[str, str] = {}
    for k, v in FIELD.findall(wikitext or ""):
        got.setdefault(re.sub(r"[ _]", "", k.lower()), v)
    title = got.get("managertitle") or got.get("mgrtitle") or ""
    boss = bool(_BOSS.search(title))
    raw = "" if boss else got.get("manager", "")
    raw = raw if raw.strip() else got.get("headcoach") or got.get("coach") or ""
    v = re.sub(r"<ref[^>]*/>|<ref[^>]*>.*?</ref>|<!--.*?-->", "", raw, flags=re.S)
    v = re.sub(r"\{\{[^{}]*(?:\}\}|$)", "", v).strip()              # 각주 틀 — 여러 줄이면 첫 줄만 잡힌다. 안의 'interim' 은 남 얘기
    acting = bool(_ACTING.search(v)) or (not boss and bool(_ACTING.search(title)))
    out = []
    for m in re.finditer(r"\[\[([^\]|]+)(?:\|([^\]]+))?\]\]", v):
        t = m.group(1).strip()
        out.append({"name": (m.group(2) or re.sub(r"\s*\([^)]*\)$", "", t)).strip(), "title": t, "acting": acting})
    if not out:
        n = re.sub(r"\s*\((caretaker|interim|a\.?i\.?|acting)\)", "", v, flags=re.I).strip(" ,'\"")
        out = [{"name": n, "title": n, "acting": acting}]
    return [c for c in out if c["name"] and c["name"].upper() not in ("TBA", "TBD", "N/A", "-", "VACANT")
            and not c["name"].startswith("|") and "=" not in c["name"]]


def infobox_manager(wikitext: str) -> tuple[str, str] | None:
    """인포박스 감독 → (표시 이름, 위키 문서 제목). 비었거나 TBA 면 None. 공동 감독이면 첫 사람."""
    c = infobox_coaches(wikitext)
    return (c[0]["name"], c[0]["title"]) if c else None


def club_titles(teams: list[str], country: str = "Belgium") -> dict[str, str]:
    """{클럽: 위키 문서 제목} — 캐시, 없으면 검색 첫 결과 중 축구 클럽 인포박스가 있는 문서(캐시에 더한다).
    country — 검색어에 붙이는 나라(라이트 리그 감독 보강이 같이 쓴다, src/lite_league.enrich_managers)."""
    cache = json.loads(TITLES.read_text(encoding="utf-8")) if TITLES.exists() else {}
    out, added = {}, False
    for t in teams:
        if cache.get(t):
            out[t] = cache[t]
            continue
        res = _api(action="query", list="search", srsearch=f"{t} football club {country}", srlimit=3)
        for hit in (res.get("query") or {}).get("search") or []:
            txt = _wikitext([hit["title"]]).get(hit["title"], "")
            if re.search(r"\{\{\s*Infobox football club", txt, re.I):
                out[t] = cache[t] = hit["title"]
                added = True
                break
    if added:
        TITLES.write_text(json.dumps(cache, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")
    return out


def _wikitext(titles: list[str]) -> dict[str, str]:
    """{요청 제목: 첫 절 wikitext} — 넘겨주기 따라감, 50개씩."""
    out: dict[str, str] = {}
    for i in range(0, len(titles), 50):
        chunk = titles[i:i + 50]
        q = _api(action="query", prop="revisions", rvprop="content", rvslots="main", rvsection=0,
                 titles="|".join(chunk), redirects=1).get("query", {})
        back = {t: t for t in chunk}
        for m in q.get("normalized", []) + q.get("redirects", []):
            for k, v in list(back.items()):
                if v == m["from"]:
                    back[k] = m["to"]
        got = {p["title"]: ((p.get("revisions") or [{}])[0].get("slots", {}).get("main", {}).get("content", ""))
               for p in q.get("pages", [])}
        out.update({req: got.get(fin, "") for req, fin in back.items()})
    return out


def main() -> int:
    teams = current_teams(LEAGUE, FALLBACK)
    titles = club_titles(teams)
    texts = _wikitext(list(titles.values()))
    profiles: dict = {}
    for sq in teams:
        mg = infobox_manager(texts.get(titles.get(sq, ""), ""))
        if mg:
            profiles[sq] = {"name": mg[0], "wiki_title": mg[1], "appointed": "", "nationality": "", "style": "",
                            "formation": "", "focus": ""}
    if not profiles:
        print("[belgian-mgr] 인포박스 감독을 하나도 못 읽음", file=sys.stderr)
        return 1
    print(f"[belgian-mgr] 감독 {len(profiles)}/{len(teams)}팀 — 사진·전술 보강 중…")
    photos = fetch_photo_urls([p["wiki_title"] for p in profiles.values()])
    for p in profiles.values():
        ph = photos.get(p["wiki_title"], "") or photos.get(p["name"], "")
        if not ph.startswith("http"):
            ph = _search_photo(p["name"]) or _tm_photo(p["name"])
        p["photo_url"] = ph if ph.startswith("http") else ""
    for sq, p in profiles.items():
        try:
            e = enrich_one(p)
            for k in ("formation", "bio_ko", "bio_source", "tactics_ko", "tactics_source"):
                if e.get(k):
                    p[k] = e[k]
        except Exception as exc:  # noqa: BLE001
            print(f"  [enrich 실패] {sq}: {exc}", file=sys.stderr)
        print(f"  {sq:16} {p['name']:24} 사진{'O' if p['photo_url'] else 'X'} {p.get('formation') or ''}")
    out = data_path("manager_profiles", LEAGUE, ext="json")
    prev = load_profiles(out) if out.exists() else {}
    # 인포박스 감독 칸이 빈 팀 = 공석 기록(lite_league 와 같은 꼴 — 서버 _managers 는 감독으로 안 씀, watchdog 은 빠짐 아님)
    today = dt.date.today().isoformat()
    for sq in teams:
        if sq in profiles:
            continue
        old = prev.get(sq) or {}
        last = old.get("previous_name", "") if old.get("vacant") else old.get("name", "")
        if "|" in str(last) or "=" in str(last):            # 예전 파싱 오류로 남은 이름은 전임으로 쓰지 않음
            last = ""
        profiles[sq] = {"name": "", "vacant": True, "previous_name": last, "vacant_since": old.get("vacant_since") or today}
    changed = [{"team": sq, "local": (prev.get(sq) or {}).get("name", ""), "source": p["name"] or "Vacant", "change_type": "infobox"}
               for sq, p in profiles.items() if (prev.get(sq) or {}).get("name") and prev[sq]["name"] != p["name"]]
    for c in changed:
        if not profiles[c["team"]].get("vacant"):
            profiles[c["team"]]["previous_name"] = c["local"]
        print(f"  [감독 변화] {c['team']}: {c['local']} → {c['source']}")
    append_change_log(data_path("manager_changes", LEAGUE), changed, True)
    save_profiles(out, profiles)
    print(f"[OK] {out.name} · {len(profiles)}팀 · 사진 {sum(1 for p in profiles.values() if p.get('photo_url'))}/{len(profiles)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
