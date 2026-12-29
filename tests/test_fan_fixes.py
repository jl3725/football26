"""2026-12-29 전 화면 점검에서 나온 오류가 다시 생기지 않게 — 한 규칙에 한 시험(DB 없이 도는 것만)."""
import datetime as dt
import json
import random
import subprocess
import sys
from pathlib import Path

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT)]
WEB = ROOT / "web"
TSC = WEB / "node_modules" / "typescript" / "bin" / "tsc"


# ── 확률 ────────────────────────────────────────────────────────────────
def _probs(n=400):
    rnd = random.Random(7)
    out = [{"h": .444, "d": .283, "a": .273}, {"h": 1 / 3, "d": 1 / 3, "a": 1 / 3}, {"h": 0.0, "d": 0.0, "a": 0.0}, {"h": .005, "d": .005, "a": .99}]
    for _ in range(n):
        x = [rnd.random() for _ in range(3)]
        out.append(dict(zip("hda", (round(v / sum(x), 4) for v in x))))
    return out


def test_pct3_adds_to_100() -> None:
    from match_center import pct3
    for p in _probs():
        assert sum(pct3(p).values()) == (100 if sum(p.values()) else 0), p


@pytest.mark.skipif(not TSC.exists(), reason="web/node_modules 필요(npm ci)")
def test_web_helpers_match_python(tmp_path) -> None:
    """화면과 서버가 같은 정수 확률 · 복귀일 말 · 다음 경기 규칙."""
    from match_center import pct3
    run = lambda *a: subprocess.run(["node", *map(str, a)], capture_output=True, text=True, encoding="utf-8", cwd=WEB, timeout=110)   # noqa: E731
    (tmp_path / "tsconfig.json").write_text(json.dumps({"compilerOptions": {
        "outDir": str(tmp_path / "out"), "rootDir": str(WEB), "baseUrl": str(WEB), "paths": {"@/*": ["./*"]}, "module": "commonjs", "target": "es2022",
        "moduleResolution": "node", "skipLibCheck": True, "jsx": "react-jsx", "esModuleInterop": True, "types": [], "noEmitOnError": False},
        "files": [str(WEB / "lib" / "match.ts"), str(WEB / "lib" / "meaning.ts"), str(WEB / "lib" / "zones.ts")]}), encoding="utf-8")
    run(TSC, "-p", tmp_path / "tsconfig.json")
    js = tmp_path / "t.js"
    js.write_text("""
const M=require("module"),path=require("path"),r0=M._resolveFilename,out=process.argv[2],web=process.argv[3];
M._resolveFilename=function(q,...a){return r0.call(this,q.startsWith("@/")?path.join(out,q.slice(2)):/^(react|next)(\\/|$)/.test(q)?path.join(web,"node_modules",q):q,...a)};
const D=Date;class F extends D{constructor(...a){super(...(a.length?a:[D.UTC(2026,11,29,3)]))}static now(){return D.UTC(2026,11,29,3)}}global.Date=F;
const {pct3}=require(path.join(out,"lib/match.js")),{backBy,untilText}=require(path.join(out,"lib/meaning.js")),K=require(path.join(out,"lib/kst.js")),Z=require(path.join(out,"lib/zones.js"));
const ps=JSON.parse(require("fs").readFileSync(process.argv[4],"utf8"));
console.log(JSON.stringify({p:ps.map(pct3),u:["03/01/2027","20/12/2026","2027-01-03","12월 초 복귀 예상","1월 말 복귀 예상","출전 불투명","",null].map(untilText),b:backBy("03/01/2027"),
 n:K.nextIndex([{status:"completed",date:"2026-12-01"},{status:"scheduled",date:"2026-12-03"},{status:"scheduled",date:"2026-12-30"}]),
 z:[["EPL",4,20],["Championship",2,24],["Championship",3,24],["Bundesliga",16,18],["MLS",15,15]].map(([l,r,t])=>Z.zoneOf(l,r,t)?.kind??null)}))""", encoding="utf-8")
    (tmp_path / "p.json").write_text(json.dumps(_probs()), encoding="utf-8")
    r = run(js, tmp_path / "out", WEB, tmp_path / "p.json")
    assert r.returncode == 0, r.stderr[-2500:]
    got = json.loads(r.stdout)
    assert got["p"] == [pct3(p) for p in _probs()]
    assert got["u"] == ["1/3 복귀 예정", "복귀 시점 미정", "1/3 복귀 예정", "복귀 시점 미정", "1월 말 복귀 예상", "출전 불투명", "", ""] and got["b"] == "1/3"
    assert got["n"] == 2                                            # 결과를 못 받은 12/3 경기가 'NEXT'가 아님
    assert got["z"] == ["ucl", "promo", "ppo", "rpo", None]


# ── 이적설 ──────────────────────────────────────────────────────────────
@pytest.mark.parametrize("title, stage", [
    ("Barcelona eye Alvarez alternative as striker search goes on", "interest"),
    ("Arsenal complete signing of Christos Tzolis from Club Brugge", "done"),
    ("Official: Tonali joins Tottenham", "done"),
])
def test_wire_done_needs_a_signing_word(title, stage) -> None:
    from news_classify import stage_cap
    assert stage_cap(title, "done") == stage or (stage == "interest" and stage_cap(title, "done") not in ("done", "agreed"))


def test_agreed_needs_two_outlets_and_falls_after_denials() -> None:
    from rumor_map import settle
    day = dt.date(2026, 12, 29)
    n = lambda o, s, d: {"outlet": o, "stage": s, "date": d}  # noqa: E731
    assert settle("agreed", [n("A", "agreed", "2026-12-27")], day) != "agreed"
    assert settle("agreed", [n("A", "agreed", "2026-12-27"), n("B", "agreed", "2026-12-26")], day) == "agreed"
    assert settle("agreed", [n("A", "agreed", "2026-12-20"), n("B", "agreed", "2026-12-20"), n("C", "denied", "2026-12-27"), n("D", "denied", "2026-12-28")], day) != "agreed"


def test_wrong_way_headline_is_not_a_rumour() -> None:
    from rumor_map import wrong_way
    assert wrong_way("Midtjylland's Osorio sale to Crystal Palace complete", "Dario Osorio", "Crystal Palace")
    assert wrong_way("United in race to sign the next Erling Haaland", "Erling Haaland", "Manchester City")
    assert not wrong_way("Haaland to Barcelona talks begin", "Erling Haaland", "Manchester City")


# ── 경기 상태·일정 ──────────────────────────────────────────────────────
def test_unplayed_match_is_not_finished() -> None:
    """ESPN 의 연기·미정(state=post · completed=False)은 예정 — 아시안컵 36경기가 '0-0 종료'였다."""
    from espn_common import event_state
    ev = lambda s, c: {"status": {"type": {"state": s, "completed": c}}}  # noqa: E731
    assert [event_state(ev("post", False)), event_state(ev("post", True)), event_state(ev("in", False)), event_state({})] == ["pre", "post", "in", "pre"]
    for f in ("src/intl_comps.py", "src/fetch_intl.py", "api/services/intl_hub.py"):
        assert '"state", "pre")' not in (ROOT / f).read_text(encoding="utf-8"), f        # 상태를 직접 읽지 않고 event_state 로


def test_next_season_matches_are_not_playoffs() -> None:
    src = (ROOT / "src" / "lite_league.py").read_text(encoding="utf-8")
    assert "{cal}-12-31" in src


# ── 기록 ────────────────────────────────────────────────────────────────
def test_missing_xg_is_blank_not_zero() -> None:
    import season_totals as st
    f = pd.DataFrame({"player": ["Mbappé", "Keeper", "Real"], "minutes": [1521, 1530, 900], "npg_per90": [1.0, 0.0, 0.3],
                      "xg_p90": [0.0, 0.0, 0.31], "xg_chain_p90": [0.0, 0.02, 0.5], "npxg_p90": [1.0, 0.0, 0.31]})
    out = st.blank_missing_xg(f)
    assert out["xg_p90"].isna().tolist() == [True, False, False] and out["npxg_p90"].isna().tolist() == [True, False, False]
    assert st._xg_covered(out).tolist() == [0.0, 1530.0, 900.0]                         # 값이 없으면 다음 원천이 채운다
    assert f["xg_p90"].tolist() == [0.0, 0.0, 0.31]                                     # 원본은 그대로


def test_pass_rate_from_counts_and_best_rated_scorer() -> None:
    import match_review as mr
    p = {"state": "post", "detail": "FT", "score": {"home": 2, "away": 2}, "cards": [], "pens": [], "venue": "", "attendance": None,
         "goals": [{"minute": "10'", "m": 10, "side": "home", "scorer": "Rasmus Højlund", "assist": "", "kind": "goal"},
                   {"minute": "30'", "m": 30, "side": "home", "scorer": "Scott McTominay", "assist": "", "kind": "goal"},
                   {"minute": "50'", "m": 50, "side": "away", "scorer": "A B", "assist": "", "kind": "goal"},
                   {"minute": "60'", "m": 60, "side": "away", "scorer": "C D", "assist": "", "kind": "goal"}],
         "stats": {"passPct": {"home": "0.9", "away": "0.8"}, "accuratePasses": {"home": "412", "away": "300"}, "totalPasses": {"home": "480", "away": "385"}}}
    out = mr.build(p, "Napoli", "X", ctx={"ratings": [("home", "Rasmus Højlund", 6.9), ("home", "Scott McTominay", 8.8)],
                                          "form": {"home": {"streak": "4연승", "rank": 2}}})
    assert out["star"]["player"] == "Scott McTominay"
    row = next(s for s in out["stats"] if "패스" in s["label"])
    assert (row["h"], row["a"]) == (86, 78)
    assert any("공식전 4연승" in x for x in out["lines"])


# ── 이름 ────────────────────────────────────────────────────────────────
def test_one_spelling_and_departed_names(monkeypatch) -> None:
    import api.main as M
    k = [("Tottenham", 4, 25)] * 2 + [("Nice", 5, 20)] * 2 + [("Tottenham", 1, 2)]
    assert M._one_spelling(["Luca Williams Barnett", "Luca Williams-Barnett", "Xavier Mandza", "Xavier Mandza Tsiendi", "Luca Williams Barnett"], k) == [True, False, True, False, True]
    monkeypatch.setattr(M, "_gone_names", lambda t, lg: ["Jordan Larsson", "Fran García"])
    assert M._is_gone("København", "DanishSuperliga", ["Jordan Larsson", "J. Larsson", "Gonzalo García", "Fran García"]) == [True, False, False, True]
    assert M._is_gone("Real", "LaLiga", ["Jordan  Larsson"]) == [True]


def test_korean_date_everywhere_in_the_api() -> None:
    """서버(UTC) 날짜로 'D-3'을 세면 오전 9시까지 하루 어긋난다 — 응답을 만드는 코드는 kst 만."""
    bad = [str(p.relative_to(ROOT)) for p in (ROOT / "api" / "services").glob("*.py") if "date.today()" in p.read_text(encoding="utf-8")]
    assert not bad, bad


# ── 리뷰의 예측 ─────────────────────────────────────────────────────────
def test_past_return_date_still_counts_as_out() -> None:
    import api.main as M
    day = dt.date(2026, 12, 29)
    assert M._weeks_out("20/12/2026", day) == 1.0 and M._weeks_out("12월 초 복귀 예상", day) == 1.0      # 예정일이 지났는데 아직 명단에 있음
    assert 0 < M._weeks_out("02/01/2027", day) < 1


def test_belgian_substitution_reads_both_players(monkeypatch) -> None:
    """벨기에 중계 문장에는 들어온 선수만 — 나간 선수는 이름표(participants)에서. 문장이 온전한 리그는 그대로."""
    import fetch_espn_subs as s
    a = lambda n: {"athlete": {"displayName": n}}  # noqa: E731
    body = {"keyEvents": [
        {"type": {"type": "substitution"}, "text": "Dennis Praet (Royal Antwerp) Substitution at 75'", "participants": [a("Dennis Praet"), a("Cedric Jan Van Meirvenne")]},
        {"type": {"type": "substitution"}, "text": "Substitution, Arsenal. Kai Havertz replaces Viktor Gyökeres.", "participants": [a("Kai Havertz"), a("Viktor Gyökeres")]}]}
    monkeypatch.setattr(s.requests, "get", lambda *x, **k: type("R", (), {"status_code": 200, "json": lambda self: body})())
    assert [(r["player_in"], r["player_out"]) for r in s.scrape_event("1")] == [("Dennis Praet", "Cedric Jan Van Meirvenne"), ("Kai Havertz", "Viktor Gyökeres")]


def test_month_without_year_near_new_year():
    """'12월 초 복귀 예상'이 1월 1일부터 올해 12월로 읽혀 부상자 114명이 1년 결장이 될 참이었다(2026-12-29)."""
    import api.main as M
    d = dt.date
    assert M._month_year(12, d(2027, 1, 2)) == 2026 and M._month_year(10, d(2027, 1, 2)) == 2026
    assert M._month_year(2, d(2026, 12, 29)) == 2027 and M._month_year(12, d(2026, 12, 29)) == 2026
    assert M._month_year(8, d(2026, 12, 29)) == 2027                                    # 긴 부상 — 여덟 달 뒤
    assert M._weeks_out("12월 초 복귀 예상", d(2027, 1, 2)) == 1.0                      # 지났으면 시점 미정(1주로 센다)
    assert 4 < M._weeks_out("2월 초 복귀 예상", d(2026, 12, 29)) < 8


def test_past_return_date_is_unknown():
    import api.main as M
    y = M._today_kst().year
    assert M._tm_until_kr(f"01/01/{y - 1}") == "복귀 시점 미정" and M._tm_until_kr(f"15/02/{y + 1}") == f"{y + 1}/2/15 복귀 예상"
    assert M._fm_return_kr(f"Early January {y - 1}") == "복귀 시점 미정" and M._fm_return_kr(f"Early December {y + 1}") == "12월 초 복귀 예상"


def test_same_full_name_only():
    import api.main as M
    assert not M._same_full("Abdulai Juma Bah", "Alexander Bah")                        # 아우크스부르크 주전이 '벤피카 임대'였다
    assert not M._same_full("Lucas Lund Pedersen", "Lasse Pedersen")
    assert M._same_full("Heung-min Son", "Son Heung-Min") and M._same_full("Abdulai Juma Bah", "Juma Bah")


def test_player_on_contract_list_is_not_gone(monkeypatch):
    """팔고 다시 빌린 선수·형제·다시 계약한 선수는 남는다, 겨울에 은퇴한 선수는 계약 명단이 늦어도 떠난 것(2026-12-29 점검)."""
    import api.main as M
    ct = pd.DataFrame({"squad": ["X"] * 5, "player": ["Lucca Brughmans", "Nigel Ogidi Nwankwo", "Old Captain", "Daley Sinkgraven", "Someone Else"]})
    row = lambda p, d, w, c: {"squad": "X", "season_id": 2026, "window": w, "direction": d, "player": p, "club": c}  # noqa: E731
    tr = pd.DataFrame([row("Old Captain", "out", "winter", "Retired"), row("Daley Sinkgraven", "out", "winter", "Without Club"),
                       row("Daley Sinkgraven", "in", "winter", "Without Club")])
    monkeypatch.setattr(M.ds, "read_table", lambda t, **k: ct if t == "transfermarkt_contracts" else tr if t == "transfers" else None)
    monkeypatch.setattr(M, "_league_window", lambda lg: {"season_id": 2026, "window": "winter"})
    monkeypatch.setattr(M, "_departures", lambda *a: {1: {"player": "Lucca Brughmans"}, 2: {"player": "Neville Ogidi Nwankwo"}, 3: {"player": "Jorgen Larsson"}})
    monkeypatch.setattr(M, "_gone_names", M._gone_names.__wrapped__ if hasattr(M._gone_names, "__wrapped__") else M._gone_names)
    names = ["Lucca Brughmans", "Nigel Ogidi Nwankwo", "Old Captain", "Daley Sinkgraven", "J. Larsson"]
    got = dict(zip(names, M._is_gone("X", "EPL", names)))
    assert got == {"Lucca Brughmans": False, "Nigel Ogidi Nwankwo": False, "Old Captain": True, "Daley Sinkgraven": False, "J. Larsson": True}


def test_leaving_headline_is_not_wrong_way():
    import rumor_map as rm
    assert not rm.wrong_way("Kevin De Bruyne close to Napoli exit as PSV Eindhoven move nears completion", "Kevin De Bruyne", "Napoli")
    assert not rm.wrong_way("Federico Chiesa Edges Closer to Liverpool Exit as Roma…", "Federico Chiesa", "Liverpool")
    assert rm.wrong_way("FC Midtjylland's Dario Osorio sale to Crystal Palace now complete at £25m", "Darío Osorio", "Crystal Palace")


def test_impossible_xg_is_blank():
    f = pd.DataFrame({"xg_p90": [0.0, 0.0, 0.4], "xg_chain_p90": [0.3, 0.0, 0.5], "npxg_p90": [1.08, 0.0, 0.3], "npg_per90": [1.067, 0.0, 0.2]})
    import season_totals as st
    out = st.blank_missing_xg(f)
    assert out["xg_p90"].isna().tolist() == [True, True, False]


def test_scout_report_rumour_without_probability():
    import scout_report as sr
    src = Path(sr.__file__).read_text(encoding="utf-8")
    assert 'r.get("probability") != r.get("probability")' in src                       # NaN → None(JSON 500)
