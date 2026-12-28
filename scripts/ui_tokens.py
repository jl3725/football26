"""
화면 글자 크기·모서리·글자색을 토큰만 쓰게 한다 — 날것의 숫자를 가장 가까운 토큰으로 바꾸고(--write), 새로 섞이면 알린다(CI --check).

2026-12-28: 한 화면에 글자 크기 20~28종 · 모서리 13~20종 · 글자색 23~44종이 섞여 있었다(9 · 9.5 · 10 · 10.5 · 11 · 11.5 · 12 · 12.5px 가
같은 '작은 글자'였고 11px 미만이 휴대폰 뉴스에만 136곳). 토큰은 web/app/globals.css :root 한 곳:

  글자   --t1 12 · --t2 13 · --t3 15 · --t4 18 · --t5 22 · --t6 28 · --t7 36 · --t8 64 · --t9 112   (가장 작은 글자 12px)
  모서리 --rx 4(막대·눈금) · --r0 8(단추·칩) · --r1 14(카드) · --r2 알약 · 원은 50% · 표지만 --r-cut
  글자색 --txt · --ink2 · --muted · --muted-2 / 뜻: --positive · --danger · --warning · --caution · --info · --violet / 밝은 바탕 위 --on

바꾸지 않는 것: SVG 안 글자(그림 비율로 커지고 작아진다 — <text className> 에서 자동으로 찾음) · clamp()/min() 큰 제목 · 인쇄용 ·
ui2(-skin).css(옛 v2 시안) · 같은 줄에 ui-ok 주석이 있는 규칙.

사용: python scripts/ui_tokens.py --write | --check
"""
from __future__ import annotations

import colorsys
import re
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"
SKIP = {"ui2.css", "ui2-skin.css"}
OK = "ui-ok"
SIZES = ((12.4, "--t1"), (13.9, "--t2"), (16.4, "--t3"), (19.9, "--t4"), (24.9, "--t5"), (31.9, "--t6"), (47.9, "--t7"))
RADII = ((5.4, "--rx"), (10.9, "--r0"), (21, "--r1"))
RULE = re.compile(r"([^{}]*)\{([^{}]*)\}")
CSS_SIZE = re.compile(r"(font-size:\s*)([\d.]+)px")
CSS_FONT = re.compile(r"(?<![-\w])(font:\s*(?:(?:italic|normal|bold|\d{3})\s+)*)([\d.]+)px")
CSS_RADIUS = re.compile(r"((?:^|(?<=[;\s{]))border-radius:\s*)([^;}]+)")
CSS_COLOR = re.compile(r"((?:^|(?<=[;\s{]))color:\s*)(#[0-9a-fA-F]{3,6}\b|rgba?\([^)]*\))")
TSX_SIZE = re.compile(r"(fontSize:\s*)([\d.]+)(?=\s*[,}])")
TSX_FONT = re.compile(r"(font:\s*\"(?:\d{3}\s+)?)([\d.]+)px")
TSX_RADIUS = re.compile(r"(borderRadius:\s*)([\d.]+)(?=\s*[,}])")


def step(px: float, table) -> str | None:
    return next((t for hi, t in table if px <= hi), None)


def size(px: str) -> str | None:
    v = float(px)
    return None if v == 0 else step(v, SIZES)


def radius(value: str) -> str:
    """border-radius 값 하나 — 한 숫자는 단계로, 비스듬한 표지 모서리(22 8 22 8)는 두 가지로, 막대 윗모서리(4 4 0 0)는 숫자만 고른다."""
    bang = " !important" if "!important" in value else ""
    parts = value.replace("!important", "").split()
    if not parts or any(not re.fullmatch(r"0|[\d.]+px", p) for p in parts):
        return value
    n = [float(p.removesuffix("px")) for p in parts]
    if len(n) == 1:
        if n[0] == 0:
            return value
        return f"var({'--r2' if n[0] >= 100 else step(n[0], RADII) or '--r1'}){bang}"
    if len(n) == 4 and n[0] == n[2] and n[1] == n[3] and 0 < n[1] < n[0]:
        return f"var({'--r-cut' if n[0] > 12 else '--r-cut-s'}){bang}"
    return " ".join("0" if v == 0 else f"var({step(v, RADII) or '--r1'})" for v in n) + bang


def color(value: str) -> str | None:
    """글자색 → 토큰. 회색은 밝기로, 색은 색상(hue)으로 뜻에 묶는다."""
    v = value.lower().replace(" ", "")
    m = re.fullmatch(r"rgba?\((\d+),?(\d+),?(\d+)[,/]([\d.]+)\)", v) or re.fullmatch(r"rgba?\((255)(255)(255)/([\d.]+)\)", v)
    if m or v.startswith("rgb"):
        a = re.search(r"[,/]\s*([\d.]+)\)$", value.replace(" ", ""))
        if not re.match(r"rgba?\(\s*255[,\s]+255[,\s]+255", value) or not a:
            return None
        a = float(a.group(1))
        return "var(--txt)" if a >= .86 else "var(--w1)" if a >= .69 else "var(--w2)" if a >= .4 else None
    h = v[1:]
    h = "".join(c * 2 for c in h) if len(h) == 3 else h
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    hue, lum, sat = colorsys.rgb_to_hls(r, g, b)
    hue *= 360
    if lum < .16:
        return "var(--on)"
    if max(r, g, b) - min(r, g, b) < .1 or sat < .24:
        return "var(--txt)" if lum > .9 else "var(--ink2)" if lum > .7 else "var(--muted)" if lum > .52 else "var(--muted-2)"
    if 95 <= hue < 172:
        return "var(--positive)"
    if hue >= 330 or hue < 14:
        return "var(--danger)"
    if hue < 40:
        return "var(--caution)"
    if hue < 95:
        return "var(--warning)"
    return "var(--violet)" if hue >= 250 else "var(--info)"


def svg_classes() -> set[str]:
    """<text>·<tspan> 에 쓰인 클래스 — 그림 안 글자는 화면 크기가 아니라 그림 좌표다."""
    out: set[str] = set()
    for f in WEB.glob("components/**/*.tsx"):
        for tag in re.findall(r"<(?:text|tspan)\b[^>]*", f.read_text(encoding="utf-8")):
            for c in re.findall(r"className=(\"[^\"]*\"|\{[^}]*\})", tag):
                out |= set(re.findall(r"[a-zA-Z][\w-]+", c.split("${")[0].replace("s.", " "))[:1])   # 둘째부터는 good·bad 같은 꾸밈말
    return out


def fix_css(text: str, svg: set[str]) -> str:
    in_print = [(m.start(), _close(text, m.end())) for m in re.finditer(r"@media print\s*\{", text)]
    line_ok = lambda i: OK in text[text.rfind("\n", 0, i) + 1:(text.find("\n", i) + 1 or len(text))]  # noqa: E731

    def rule(m: re.Match) -> str:
        sel, body = m.group(1), m.group(2)
        if line_ok(m.start(2)) or any(a <= m.start() < b for a, b in in_print) or "@font-face" in sel:
            return m.group(0)
        pick = sel.rsplit("*/", 1)[-1]
        is_svg = bool(re.search(r"(?<![-.\w])(?:text|tspan)(?![-\w])", pick)) or any(c in svg for c in re.findall(r"\.([\w-]+)", pick))
        if not is_svg:
            f = lambda k: (lambda t: f"{k.group(1)}var({t})" if t else k.group(0))(size(k.group(2)))  # noqa: E731
            body = CSS_FONT.sub(f, CSS_SIZE.sub(f, body))
        body = CSS_RADIUS.sub(lambda k: k.group(1) + radius(k.group(2)), body)
        body = CSS_COLOR.sub(lambda k: k.group(1) + (color(k.group(2)) or k.group(2)), body)
        return f"{sel}{{{body}}}"
    return RULE.sub(rule, text)


def _close(text: str, i: int) -> int:
    depth = 1
    while i < len(text) and depth:
        depth += {"{": 1, "}": -1}.get(text[i], 0)
        i += 1
    return i


def fix_tsx(text: str) -> str:
    def line(s: str) -> str:
        if OK in s:
            return s
        s = TSX_SIZE.sub(lambda k: (lambda t: f'{k.group(1)}"var({t})"' if t else k.group(0))(size(k.group(2))), s)
        s = TSX_FONT.sub(lambda k: (lambda t: f"{k.group(1)}var({t})" if t else k.group(0))(size(k.group(2))), s)
        return TSX_RADIUS.sub(lambda k: k.group(0) if float(k.group(2)) == 0 else f'{k.group(1)}"{radius(k.group(2) + "px")}"', s)
    return "".join(line(s) for s in text.splitlines(keepends=True))


def clash() -> list[str]:
    """@property 로 등록한 이름이 :root 토큰과 같은 것 — 등록하면 형식이 안 맞는 토큰 값이 버려져, 그 토큰을 쓰는 화면 전체의 색이 사라진다
    (2026-12-28 홀로그램의 '켜짐' 값 --on 이 '밝은 바탕 위 글자색' --on 을 0 으로 만들어 흰 버튼의 글자가 안 보였다)."""
    css = [f.read_text(encoding="utf-8") for f in WEB.glob("app/**/*.css")] + [f.read_text(encoding="utf-8") for f in WEB.glob("components/**/*.css")]
    tokens = {n for t in css for b in re.findall(r":root\s*\{([^}]*)\}", t) for n in re.findall(r"(--[\w-]+)\s*:", b)}
    return sorted({n for t in css for n in re.findall(r"@property\s+(--[\w-]+)", t)} & tokens)


def main() -> int:
    write, svg, bad = "--write" in sys.argv, svg_classes(), 0
    if same := clash():
        print(f"@property 이름이 디자인 토큰과 겹침: {', '.join(same)} — 이름을 바꾸세요")
        return 1
    for f in sorted([*WEB.glob("app/**/*.css"), *WEB.glob("components/**/*.css"), *WEB.glob("app/**/*.tsx"), *WEB.glob("components/**/*.tsx")]):
        if f.name in SKIP:
            continue
        old = f.read_bytes().decode("utf-8")
        new = fix_css(old, svg) if f.suffix == ".css" else fix_tsx(old)
        if new == old:
            continue
        diff = [(i, a, b) for i, (a, b) in enumerate(zip(old.splitlines(), new.splitlines()), 1) if a != b]
        bad += len(diff)
        if write:
            f.write_bytes(new.encode("utf-8"))
        rel = f.relative_to(WEB.parent).as_posix()
        print(f"{'고침' if write else '날것의 값'} {rel} {len(diff)}줄" + ("" if write else "".join(f"\n  {rel}:{i}  {a.strip()[:110]}" for i, a, _ in diff[:5])))
    if bad and not write:
        print(f"\n글자 크기·모서리·글자색은 토큰만 씁니다({bad}줄) — python scripts/ui_tokens.py --write")
    return 1 if bad and not write else 0


if __name__ == "__main__":
    sys.exit(main())
