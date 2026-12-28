"""이적시장 감시 — 리그 이적 페이지 파싱, 우리 데이터에 없는 이적이 있는 클럽만 다시 받기, 마감 직전 60분 간격."""
from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "scripts"), str(ROOT / "src")]

import transfer_watch as tw  # noqa: E402

HTML = """
<div class="box"><h2>Transfer record</h2><table></table></div>
<div class="box"><h2><a>Arsenal FC</a></h2>
  <table><thead><tr><th>In</th></tr></thead><tbody>
    <tr><td><a>Bruno Guimarães</a></td></tr><tr><td><a>Ezri Konsa</a></td></tr></tbody></table>
  <table><thead><tr><th>Out</th></tr></thead><tbody><tr><td><a>Gabriel Martinelli</a></td></tr></tbody></table>
</div>
<div class="box"><h2>Chelsea FC</h2>
  <table><tbody><tr><td><a>New Signing</a></td></tr></tbody></table>
  <table><tbody></tbody></table>
</div>
"""


def test_parse_and_changed_clubs() -> None:
    page = tw.parse_league_page(HTML)
    assert set(page) == {"Arsenal FC", "Chelsea FC"}
    assert page["Arsenal FC"]["in"] == {"bruno guimaraes", "ezri konsa"}
    ours = pd.DataFrame([
        {"squad": "Arsenal", "season_id": 2026, "window": "summer", "direction": "in", "player": "Bruno Guimarães"},
        {"squad": "Arsenal", "season_id": 2026, "window": "summer", "direction": "in", "player": "Ezri Konsa"},
        {"squad": "Arsenal", "season_id": 2026, "window": "summer", "direction": "in", "player": "Karl Hein"},  # 임대 복귀 등 우리만 가진 행은 무관
        {"squad": "Arsenal", "season_id": 2026, "window": "summer", "direction": "out", "player": "Gabriel Martinelli"},
        {"squad": "Chelsea", "season_id": 2026, "window": "summer", "direction": "in", "player": "Old Name"},
    ])
    assert tw.changed_clubs(page, ours, 2026, "summer") == ["Chelsea"]
    # 겨울 창 기준이면 아스날 이적도 우리 데이터(여름 행)에 없으니 다시 받는다
    assert tw.changed_clubs(page, ours, 2026, "winter") == ["Arsenal", "Chelsea"]


def test_interval_tightens_before_deadline() -> None:
    at = lambda *d: tw.interval_min({str(i): {"days": x} for i, x in enumerate(d)})  # noqa: E731
    assert (at(22), at(4), at(2), at(-1)) == (180, 60, 30, 30)
    assert at(30, 5) == 60                                               # 열린 리그 중 가장 가까운 마감


def test_only_open_leagues_are_watched(monkeypatch) -> None:
    opened = {"EPL": "winter", "MLS": "winter"}
    monkeypatch.setattr(tw, "league_window", lambda lg, today=None: {"is_open": lg in opened, "window": opened.get(lg, "summer"), "days": 9})
    assert list(tw.open_leagues(["EPL", "SwissSuperLeague", "MLS"])) == ["EPL"]   # 닫힌 리그 · 달력 연도 리그의 겨울은 뺀다
