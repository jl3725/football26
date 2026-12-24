/** 같은 팀의 다른 탭으로 — 주소를 바꾸고 화면(app/page.tsx)이 주소를 다시 읽게 한다. */
export function goTab(tab: string): void {
  const u = new URL(window.location.href);
  u.searchParams.set("tab", tab); u.searchParams.delete("player"); u.searchParams.delete("report");
  window.history.pushState(null, "", u.search);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo({ top: 0 });
}
