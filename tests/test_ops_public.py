"""공개 데이터 상태에는 파일·워크플로·종료 코드·점검 원문이 나오지 않는다(2026-12-28)."""
from __future__ import annotations

import datetime as dt
import json
import re

import ops_status as os_

NOW = dt.datetime(2026, 12, 28, 4, 0, tzinfo=dt.timezone.utc)
ENTRIES = [{"t": "2026-12-27T03:00:00+00:00", "runner": "daily_data", "step": "schedule", "league": "EPL", "ok": True, "code": 0},
           {"t": "2026-12-28T03:00:00+00:00", "runner": "daily_data", "step": "schedule", "league": "EPL", "ok": False, "code": 1, "note": "Traceback src/x.py"}]


def test_public_view_has_no_internal_names() -> None:
    full = os_.build_status(NOW, ENTRIES)
    full["watchdog"] = {"checked": "2026-12-28T08:00:00+00:00", "results": {"fresh": [], "screen": ["data/x.csv 낡음"]}, "ai_cause": "- src/y.py"}
    text = json.dumps(os_.public_view(full), ensure_ascii=False)
    bad = re.findall(r"[\w/.-]*\.(?:ya?ml|py|csv|json|sh|db)\b|src/|scripts/|data/|Traceback|local-|이 PC|\"(?:runners|outputs|failing|recent_failures|unregistered_steps|ai_cause|checks|extras)\"|\b[a-z]+_[a-z]+\)", text)
    assert not bad, bad


def test_public_view_keeps_what_visitors_need() -> None:
    full = os_.build_status(NOW, ENTRIES)
    pub = os_.public_view(full)
    shown = [a for a in full["agents"] if a["key"] not in os_._BEHIND]
    assert [a["key"] for a in pub["agents"]] == [a["key"] for a in shown]
    assert sum(pub["counts"].values()) == sum(len(a["feeds"]) for a in shown)
    f = next(f for a in pub["agents"] for f in a["feeds"] if f["key"] == "schedule")
    assert f["state"] == "warn" and f["age_h"] == 25.0 and f["cadence"]
