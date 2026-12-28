"""뉴스 답 보관 — 뉴스가 바뀌면 옛 뉴스로 만든 답을 메모리에서 바로 버리고, 뉴스와 상관없는 답은 그대로 둔다."""
from __future__ import annotations

import api.main as M


def test_old_news_answers_leave_memory(monkeypatch) -> None:
    monkeypatch.setattr(M, "_MEMO", {})
    monkeypatch.setattr(M, "_MEMO_NEWS", [None])
    now = {"news": 1.0}
    monkeypatch.setattr(M.ds, "news_mtime", lambda: now["news"])
    ran = []

    @M._memo(ttl=3600, news=True)
    def feed(team: str):
        ran.append(team)
        return {"team": team, "news": now["news"]}

    @M._memo(ttl=3600)
    def squad(team: str):
        ran.append("squad")
        return team

    assert feed("Arsenal")["news"] == 1.0 and squad("Arsenal") == "Arsenal"
    feed("Chelsea")
    assert feed("Arsenal")["news"] == 1.0 and ran == ["Arsenal", "squad", "Chelsea"] and len(M._MEMO) == 3
    now["news"] = 2.0
    assert feed("Arsenal")["news"] == 2.0                                    # 새 뉴스로 다시 계산
    assert sorted(k[0] for k in M._MEMO) == ["feed", "squad"]                # 옛 뉴스 답 둘은 없다 · 스쿼드는 그대로
    squad("Arsenal")
    assert ran == ["Arsenal", "squad", "Chelsea", "Arsenal"]
