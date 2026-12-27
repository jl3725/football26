"""배경 없는 선수 사진 표(scripts/build_cutouts.py) — 원천이 비거나 막힌 주에 멀쩡한 표를 덮지 않는다(2026-12-28)."""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pandas as pd
import requests

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "scripts"), str(ROOT)]
import build_cutouts as bc  # noqa: E402


def test_shrunk_table_is_not_written(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(bc, "OUT", tmp_path)
    old = {"Ajax": {f"p{i}": str(i) for i in range(1, 11)}}
    (tmp_path / "Eredivisie.json").write_text(json.dumps(old), encoding="utf-8")
    monkeypatch.setattr(bc, "tm_ids", lambda: {})
    monkeypatch.setattr(bc, "build", lambda lg: {"Ajax": {"p1": "1"}})
    bc.main(["Eredivisie"])
    assert bc.saved("Eredivisie") == old                                 # 10명 → 1명 = 원천 이상
    monkeypatch.setattr(bc, "build", lambda lg: {"Ajax": {f"p{i}": str(i) for i in range(1, 9)}})
    bc.main(["Eredivisie"])
    assert len(bc.saved("Eredivisie")["Ajax"]) == 8                      # 이적으로 조금 줄어든 것은 반영


def test_official_photo_numbers_survive_source_failure(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(bc, "OUT", tmp_path)
    (tmp_path / "EPL.json").write_text(json.dumps({"Arsenal": {"Bukayo Saka": "961995/223340", "New Boy": "5"}}), encoding="utf-8")

    def down(frame):
        raise requests.ConnectionError("fpl")
    monkeypatch.setattr(bc, "premier_codes", down)
    assert bc.premier_or_saved(pd.DataFrame()) == {("Arsenal", "Bukayo Saka"): 223340}
    monkeypatch.setattr(bc, "premier_codes", lambda frame: {("Arsenal", "Bukayo Saka"): 1})
    assert bc.premier_or_saved(pd.DataFrame()) == {("Arsenal", "Bukayo Saka"): 1}
