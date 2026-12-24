"""새 모양(v2) 스킨 만들기 — web/styles/ui2-skin.src.css(짧은 선택자) → web/app/ui2-skin.css(v2 범위를 붙인 선택자).

    python scripts/build_ui2_skin.py          # 만들기
    python scripts/build_ui2_skin.py --check  # 원본과 결과가 다르거나 범위 밖 규칙이 있으면 실패

원본에서 '떠 있는 창' 주석 아래 규칙은 .content 밖에 뜨는 창(미리보기·검색·Ask Scout)에 걸린다.
"""
import re
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"
SRC, OUT = WEB / "styles" / "ui2-skin.src.css", WEB / "app" / "ui2-skin.css"
CONTENT, POPUP = '.app[data-ui="2"] .content ', 'body:has(.app[data-ui="2"]) '


def build(text: str) -> str:
    prefix, out = CONTENT, []
    for line in text.split("\n"):
        if line.startswith("/* ──") and "떠 있는 창" in line:
            prefix = POPUP
        m = re.match(r"^(\s*)([.#a-zA-Z*\[][^{]*)\{(.*)$", line)
        if not m:
            out.append(line)
            continue
        indent, sel, body = m.groups()
        xs = [x.strip() for x in sel.split(",")]
        pseudo, plain = [x for x in xs if "::" in x], [x for x in xs if "::" not in x]   # ::before 는 :is() 안에 못 들어간다
        parts = [prefix + (plain[0] if len(plain) == 1 else ":is(" + ", ".join(plain) + ")")] if plain else []
        out.append(indent + ", ".join(parts + [prefix + x for x in pseudo]) + " {" + body)
    return "\n".join(out)


def leaks(css: str) -> list[str]:
    """v2 범위가 없는 규칙 — 예전 화면까지 바꿔 버린다."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    sels = (m[1].strip() for m in re.finditer(r"([^{}]+)\{[^{}]*\}", css))
    return [s for s in sels if not s.startswith("@")
            and not all('[data-ui="2"]' in x for x in re.split(r",(?![^(]*\))", re.sub(r":is\(.*\)", "", s)) if x.strip())]


if __name__ == "__main__":
    css = build(SRC.read_text(encoding="utf-8"))
    bad = leaks(css)
    if bad:
        sys.exit(f"v2 범위 밖 규칙 {len(bad)}개: {bad[:5]}")
    if "--check" in sys.argv:
        if OUT.read_text(encoding="utf-8").replace("\r\n", "\n") != css:
            sys.exit("ui2-skin.css 가 원본과 다름 — python scripts/build_ui2_skin.py 로 다시 만들기")
        print("ui2 스킨 OK")
    else:
        OUT.write_text(css, encoding="utf-8", newline="\n")
        print("만듦", OUT)
