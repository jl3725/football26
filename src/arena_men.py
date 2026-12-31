"""ARENA 출전 명단 — 경기에 설 수 있는 모든 선수. 팩에 나오는 카드(OVR 72+, /api/arena 의 players)와 따로 둔다.

2026-12-31: 카드 목록이 '팩에서 나오는 선수'와 '경기에 설 수 있는 선수'를 겸하고 있어, 상대 구단의 72 미만 선발 198명이 기록 없는 이름으로만 나왔고
(84곳 924명 중 22%) 84곳 중 48곳은 벤치 일곱 자리를 못 채웠다. 72 미만으로 내려간 카드도 새 자료를 받을 길이 없었다.
전원(약 7천 명)을 처음부터 내려보내지 않는다 — 배포본을 만들 때 선수마다 한 줄씩 적어 둔 작은 DB(arena_men.db)에서 번호로 찾은 줄만 보낸다
(GET /api/arena/players). 서버는 계산도, 전원을 메모리에 올리는 일도 하지 않는다.
한 줄의 꼴은 카드와 같다(arena_pool.FIELDS). 세부 기록이 없는 선수의 능력·성향·체력은 0 그대로 — 화면이 '추정'으로 적는다(지어내지 않는다).
"""
from __future__ import annotations

import json
import re
import sqlite3
from pathlib import Path

from arena_pool import FIELDS, slot_ovr
from positions import LINE_OF

FILE = "arena_men.db"
ASK, ID_MAX = 100, 80       # 한 번에 물을 수 있는 선수 수 · 번호 길이(이름으로 만든 번호가 가장 길다 — 40자 안팎)
BENCH = 7
COVER = (("GK",), ("CB",), ("LB", "RB"), ("DM", "CM"), ("CM", "AM"), ("LW", "RW"), ("ST",))      # 벤치 일곱 자리 — web/lib/arena/bench.ts 와 같다
_ID, _CLUB, _OVR, _POS, _AT = (FIELDS.index(k) for k in ("id", "club", "ovr", "pos", "at"))
_OK = re.compile(rf"[^,\x00-\x1f\x7f]{{1,{ID_MAX}}}")      # web/lib/arena/men.ts 와 같은 규칙
_LINE = {"GK": 0, "DEF": 1, "MID": 2, "ATT": 3}


def bench(pool: list) -> list:
    """명단 줄들 → 벤치에 앉힐 최대 일곱 줄(골키퍼 · 수비 · 중원 · 공격 순). 일곱 자리에 한 명씩, 그 자리 OVR 의 합이 가장 큰 조합 — 자리를 맡을 선수가 모자라면
    남은 선수 중 OVR 높은 순. 골키퍼 자리에는 골키퍼만, 골키퍼는 그 자리에만."""
    top = sorted(pool, key=lambda e: (-e[_OVR], str(e[_ID])))
    best: dict[int, tuple[float, tuple]] = {0: (0.0, ())}      # 채운 자리(비트) → (합, 앉힌 줄 번호)
    for i, e in enumerate(top):
        for full, (v, who) in list(best.items()):
            for j, seat in enumerate(COVER):
                if full >> j & 1 or (e[_POS] == "GK") != (seat[0] == "GK"):
                    continue
                w = v + max(slot_ovr(e[_AT], e[_POS], e[_OVR], r) for r in seat)
                if w > best.get(full | 1 << j, (-1.0, ()))[0]:
                    best[full | 1 << j] = (w, (*who, i))
    got = list(best[max(best, key=lambda m: (bin(m).count("1"), best[m][0]))][1])
    got += [i for i in sorted(range(len(top)), key=lambda i: top[i][_POS] == "GK") if i not in got][:BENCH - len(got)]
    return sorted((top[i] for i in got), key=lambda e: (_LINE[LINE_OF[e[_POS]]], -e[_OVR]))


def link(names: list[str], squad: list[str], norm) -> dict[str, str]:
    """선발표의 이름들 → 그 구단 명단의 이름들. 똑같은 이름부터 잇고, 남은 이름은 아직 아무와도 안 이어진 선수 가운데서 —
    스쿼드의 이름 규칙(같은 팀에 하나뿐인 성 — live_roster), 그래도 없으면 철자만 다른 이름(Targhaline ↔ Targhalline)."""
    import difflib  # noqa: PLC0415

    import live_roster as lrs  # noqa: PLC0415
    by = {norm(n): n for n in squad}
    out = {n: n if n in squad else by[norm(n)] for n in names if n in squad or norm(n) in by}
    for n in names:
        rest = [x for x in squad if x not in out.values()]
        if n not in out and rest:
            hit = lrs.match_in_squad(n, rest) or next((by[x] for x in difflib.get_close_matches(norm(n), [norm(x) for x in rest], n=1, cutoff=.88)), None)
            if hit:
                out[n] = hit
    return out


def known(name: str, age, rows: list, norm) -> bool:
    """계약 명단의 선수가 번호(TM) 없는 줄로 이미 있는가 — 긴 낱말 하나가 거의 같고 나이가 한 살 안(모르면 같은 것으로). 'Yegor Yarmolyuk' ↔ 'Yehor Yarmoliuk',
    'Isi Palazón' ↔ 'Isaac Palazón Camacho'. 한 사람이 두 줄로 들어가는 것보다 기록 없는 유망주 하나를 빠뜨리는 쪽이 낫다. rows = [(이름, 나이)]."""
    import difflib  # noqa: PLC0415

    def words(n: str) -> list[str]:
        return [w for w in norm(n).split() if len(w) >= 4]
    return any((not age or not a or abs(age - a) <= 1) and any(difflib.SequenceMatcher(None, x, y).ratio() >= .8 for x in words(name) for y in words(n)) for n, a in rows)


def put(path: Path, rows: list, crests: dict, stamp, size) -> None:
    """명단 → DB 파일. 다 쓴 뒤에 바꿔 넣는다(쓰다 만 파일을 읽지 않게). crests = 구단 → [문장, 색](카드 목록에 없는 약한 구단의 선수도 문장이 있게),
    stamp·size = 이 명단을 만든 서버 DB(player_data.same_build)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.unlink(missing_ok=True)
    con = sqlite3.connect(tmp)
    con.execute("create table meta(k text primary key, v)")
    con.execute("create table men(id text primary key, club text, row text) without rowid")
    con.execute("create table crests(club text primary key, v text) without rowid")
    con.executemany("insert into meta values(?,?)", [("stamp", stamp), ("size", size), ("fields", json.dumps(FIELDS))])
    js = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))  # noqa: E731
    con.executemany("insert into men values(?,?,?)", sorted((str(e[_ID]), e[_CLUB], js(e)) for e in rows))
    con.executemany("insert into crests values(?,?)", sorted((c, js(v)) for c, v in crests.items()))
    con.commit()
    con.close()
    tmp.replace(path)


def asked(ids: str) -> list[str] | None:
    """쉼표로 이은 번호들 — 비었거나 너무 많거나 번호가 아닌 것이 섞이면 None."""
    if not ids or len(ids) > ASK * (ID_MAX + 1):
        return None
    out = list(dict.fromkeys(ids.split(",")))
    return out if len(out) <= ASK and all(_OK.fullmatch(x) for x in out) else None


def get(path: Path, ids: list[str], same) -> bytes | None:
    """번호들 → {"fields", "players", "crests"} JSON. 없는 번호는 빠진 채로. 파일이 없거나 다른 DB 로 만든 것이면 None(화면은 카드 목록만으로 한다).
    적어 둔 줄을 그대로 이어 붙인다 — 풀고 다시 적지 않는다."""
    if not path.exists():
        return None
    try:
        con = sqlite3.connect(f"file:{path.as_posix()}?mode=ro", uri=True)
        try:
            meta = dict(con.execute("select k, v from meta"))
            if not same(meta.get("stamp"), meta.get("size")):
                return None
            rows = con.execute(f"select row, club from men where id in ({','.join('?' * len(ids))})", ids).fetchall()
            clubs = sorted({c for _, c in rows})
            marks = [f"{json.dumps(c, ensure_ascii=False)}:{v}" for c, v in con.execute(f"select club, v from crests where club in ({','.join('?' * len(clubs))})", clubs)]
        finally:
            con.close()
    except sqlite3.Error:                                # 받는 중이거나 깨진 파일 — 없는 것과 같다
        return None
    return f'{{"fields":{meta["fields"]},"players":[{",".join(r for r, _ in rows)}],"crests":{{{",".join(marks)}}}}}'.encode()
