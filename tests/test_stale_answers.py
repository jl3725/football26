"""고르는 화면의 늦은 답 — 리그·팀·선수를 바꾼 뒤 앞 요청의 답이 새 화면을 덮지 않는지(2026-12-31).

리그를 빨리 바꾸면 늦게 온 앞 리그의 구단 목록이 새 리그 이름 아래 그대로 남았다. 화면 코드를 훑어 두 가지를 본다.
1. 고른 값에 따라 다시 도는 useEffect 가 요청의 답을 상태에 넣으면, 바뀔 때 앞 요청을 버리는 장치가 있어야 한다
2. 누를 때마다 보내는 요청(useEffect 밖)의 답을 바로 상태에 넣으면 lib/retry.ts 의 latest() 를 거쳐야 한다"""
import re
from pathlib import Path

WEB = Path(__file__).resolve().parents[1] / "web"
FILES = [p for d in ("app", "components", "lib") for p in sorted((WEB / d).rglob("*.ts*"))]
DROP = re.compile(r"return \(\) => \{[^}]*(=\s*(false|true)\b|\.abort\()|\w+ = \+\+\w+\.current")


def _effects(s: str):
    """(시작 자리, 끝 자리, 본문, 의존값) — useEffect 하나씩."""
    for m in re.finditer(r"useEffect\(\(\) => \{", s):
        i = j = m.end()
        depth = 1
        while depth and j < len(s):
            depth += {"{": 1, "}": -1}.get(s[j], 0)
            j += 1
        dep = re.match(r"\s*,\s*\[([^\]]*)\]", s[j:])
        yield i, j, s[i:j - 1], (dep.group(1).strip() if dep else "?")


def _late_effects(s: str) -> list[int]:
    # 답을 받아 쓰는 것만 — then(() => …) 처럼 답을 안 읽으면 늦게 와도 앞 것이 보일 수 없다(TONIGHT 의 새 후보 알림)
    return [s[:i].count("\n") + 1 for i, _, body, dep in _effects(s)
            if dep and re.search(r"\.then\(\s*(set[A-Z]|\(?\w+\)? =>[^\n]*set[A-Z])", body) and not DROP.search(body)]


def _late_clicks(s: str) -> list[int]:
    inside = [(i, j) for i, j, *_ in _effects(s)]
    return [s[:m.start()].count("\n") + 1 for m in re.finditer(r"(?<!last\()\bget[A-Z]\w*\([^\n]*?\)\.then\(set[A-Z]", s)
            if not any(i <= m.start() < j for i, j in inside)]


def test_changed_selection_drops_the_late_answer():
    bad = [f"{p.relative_to(WEB).as_posix()}:{n}" for p in FILES for n in _late_effects(p.read_text(encoding="utf-8"))]
    assert not bad, f"고른 값이 바뀌어도 앞 요청의 답을 버리지 않는 곳: {bad}"


def test_repeated_clicks_keep_only_the_last_answer():
    bad = [f"{p.relative_to(WEB).as_posix()}:{n}" for p in FILES for n in _late_clicks(p.read_text(encoding="utf-8"))]
    assert not bad, f"누를 때마다 보내는데 마지막 답만 쓰지 않는 곳: {bad}"


def test_the_scan_sees_the_old_mistakes():
    """점검 자체의 확인 — 고치기 전의 모양을 넣으면 잡는다."""
    assert _late_effects("useEffect(() => {\n getTeams().then(setTeams).catch(() => {});\n}, [league]);")
    assert _late_effects("useEffect(() => {\n getCalendar(league).then((d) => setEvents(d.events));\n}, [league]);")
    assert not _late_effects("useEffect(() => {\n let a = true; getX(t).then((d) => a && setD(d));\n return () => { a = false; };\n}, [t]);")
    assert not _late_effects("useEffect(() => {\n if (gone) void run({ t: 'sync' }).then(() => { setSel(null); });\n}, [gone]);")
    assert _late_clicks("const go = () => { getFit(p, r).then(setRes); };") and not _late_clicks("const go = () => { last(getFit(p, r)).then(setRes); };")
