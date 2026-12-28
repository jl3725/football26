"use client";
import Icon from "./Icon";

// 휴대폰 아래 메뉴 — 엄지가 닿는 자리에 큰 이동 여섯. 떠 있던 채팅 버블(내용을 가렸다)과 화면마다 맨 위를 차지하던 검색 줄을 여기로 옮겼다.
export const ASK_EVENT = "scout:open";
export default function MobileNav({ at, team, logo, onHome, onLeague, onTeam, onFind }: {
  at: "all" | "league" | "team"; team: string; logo?: string; onHome: () => void; onLeague: () => void; onTeam: () => void; onFind: () => void;
}) {
  const items: [string, string, string, () => void, boolean][] = [
    ["HOME", "홈", "home", onHome, at === "all"], ["LEAGUE", "리그", "trophy", onLeague, at === "league"], ["TEAM", team, "users", onTeam, at === "team"],
    ["ARENA", "선수 카드 게임", "flame", () => { window.location.href = "/arena"; }, false], ["SEARCH", "검색", "search", onFind, false], ["ASK", "AI 질문", "chat", () => window.dispatchEvent(new Event(ASK_EVENT)), false]];
  return (
    <nav className="mnav" aria-label="빠른 이동">
      {items.map(([en, kr, icon, go, on]) => (
        <button key={en} type="button" onClick={go} aria-current={on ? "page" : undefined} aria-label={`${en} ${kr}`}>
          {en === "TEAM" && logo ? <img src={logo} alt="" /> : <Icon name={icon} size={20} color="currentColor" />}
          <b>{en}</b>
        </button>
      ))}
    </nav>
  );
}
