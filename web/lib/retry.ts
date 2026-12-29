// 요청 한 번 실패로 화면이 회색 자리표시에 멈추지 않게 — 무료 서버(Render)가 깨는 중이면 첫 요청이 시간 초과될 수 있어 조금 뒤 한 번 더.
// 예전엔 전체 홈만 다시 받았고, 리그 홈은 한 번 실패하면 끝까지 로딩 화면이었다(2026-12-29 점검)
export function retryOnce<T>(f: () => Promise<T>, waitMs = 15000): Promise<T> {
  return f().catch(() => new Promise<T>((res, rej) => setTimeout(() => f().then(res, rej), waitMs)));
}
