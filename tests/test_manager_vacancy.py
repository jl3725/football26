"""감독 공석 — FotMob 감독 칸이 빈 팀은 공석 기록(watchdog 빠짐 아님), 서버는 감독으로 안 씀(2026-11-10 MLS 몽레알·뉴잉글랜드)."""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "src"), str(ROOT)]

import lite_league as ll  # noqa: E402


def test_vacant_record_written_and_filtered(tmp_path, monkeypatch) -> None:
    p = tmp_path / "manager_profiles_MLS.json"
    p.write_text(json.dumps({"CF Montréal": {"name": "Old Coach", "nationality": "FRA"}}), encoding="utf-8")
    monkeypatch.setattr(ll, "data_path", lambda *a, **k: p)
    coaches = {"Los Angeles FC": {"name": "Marc Dos Santos", "nationality": "CAN", "photo_url": "", "fotmob_id": 1}}
    ll.write_managers("MLS", coaches, ["Los Angeles FC", "CF Montréal"])
    d = json.loads(p.read_text(encoding="utf-8"))
    assert d["CF Montréal"]["vacant"] is True and d["CF Montréal"]["previous_name"] == "Old Coach" and d["CF Montréal"]["name"] == ""
    assert d["Los Angeles FC"]["name"] == "Marc Dos Santos"
    import api.main as m
    monkeypatch.setattr(m, "data_path", lambda *a, **k: p)
    assert set(m._managers("MLS")) == {"Los Angeles FC"}          # 공석은 감독이 아님


def _sync(tmp_path, monkeypatch, profile: dict, source: str) -> tuple[dict, str]:
    """sync_manager_profiles --write 를 네트워크 없이 한 번 — (프로필, 교체 기록)."""
    import sync_manager_profiles as sm
    prof, log = tmp_path / "p.json", tmp_path / "c.csv"
    prof.write_text(json.dumps({"Ipswich Town": profile}), encoding="utf-8")
    monkeypatch.setattr(sm, "fetch_source_managers", lambda *_: {"Ipswich Town": source})
    monkeypatch.setattr(sm, "fetch_appointment_dates", lambda *_: {})
    monkeypatch.setattr(sm, "fetch_photo_urls", lambda *_: {})
    monkeypatch.setattr(sm, "current_teams", lambda *_: ["Ipswich Town"])
    assert sm.main(["--profiles", str(prof), "--report", str(tmp_path / "r.md"), "--changes", str(log), "--write"]) == 0
    return json.loads(prof.read_text(encoding="utf-8"))["Ipswich Town"], log.read_text(encoding="utf-8") if log.exists() else ""


def test_vacant_seat_is_not_a_change_every_day(tmp_path, monkeypatch) -> None:
    """공석을 빈 이름으로 적은 다음 날 위키의 'Vacant' 를 새 감독으로 읽어 전임 이름을 지우던 것(2026-12-23 입스위치)."""
    vac = {"name": "", "vacant": True, "previous_name": "Gary O'Neil", "vacant_since": "2026-12-21"}
    p, log = _sync(tmp_path, monkeypatch, vac, "Vacant")
    assert p["previous_name"] == "Gary O'Neil" and p["name"] == "" and log == ""
    p, log = _sync(tmp_path, monkeypatch, {"name": "Gary O'Neil"}, "Vacant")                 # 진짜로 비면 기록한다
    assert p["name"] == "Vacant" and p["previous_name"] == "Gary O'Neil" and "Gary O'Neil,Vacant" in log
    p, _ = _sync(tmp_path, monkeypatch, vac, "New Boss")                                     # 새 감독이 오면 교체
    assert p["name"] == "New Boss"


def test_last_manager_from_the_change_log(tmp_path) -> None:
    import manager_bio as mb
    f = tmp_path / "c.csv"
    f.write_text("detected_at,team,previous_manager,detected_manager,change_type,accepted\n"
                 "2026-12-21,Ipswich Town,Gary O'Neil,Vacant,detected,true\n2026-12-23,Ipswich Town,,Vacant,detected,true\n"
                 "2026-11-16,La Louvière,|league   =,Vacant,infobox,true\n", encoding="utf-8")
    assert mb.last_manager(f, "Ipswich Town") == "Gary O'Neil"
    assert mb.last_manager(f, "La Louvière") == "" and mb.last_manager(f, "Lecce") == "" and mb.last_manager(tmp_path / "x", "A") == ""
