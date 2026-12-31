import { tally, type Job } from "./tally";
// 화면이 멈추지 않게 경기 계산만 따로 — 받은 묶음을 돌려 합만 보낸다.
self.onmessage = (e: MessageEvent<{ id: number; job: Job }>) => { (self as unknown as Worker).postMessage({ id: e.data.id, sum: tally(e.data.job) }); };
