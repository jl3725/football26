import { heat } from "../HeatmapPitch";
import s from "./player.module.css";

// 활동 구역 — 색 열지도(보라 → 주황 → 흰빛, 밝을수록 자주 머문 곳 — 밝기만으로도 읽혀 색각과 무관). 위 = 상대 골문.
// 원천 격자 12×8(공격 →)을 세로로 세우고 촘촘히 보간한다.
const NX = 26, NY = 40, U = 5, W = NX * U, H = NY * U;
export default function HeatPitch({ grid, gw, gh }: { grid: number[]; gw: number; gh: number }) {
  const at = (x: number, y: number) => grid[Math.max(0, Math.min(gh - 1, y)) * gw + Math.max(0, Math.min(gw - 1, x))] ?? 0;
  const val = (fx: number, fy: number) => {
    const x = fx * gw - 0.5, y = fy * gh - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0;
    return (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
  };
  const max = Math.max(...grid, 1), lo = [...grid].sort((a, b) => a - b)[Math.floor(grid.length * 0.2)], cells = [];
  for (let r = 0; r < NY; r++) for (let c = 0; c < NX; c++) {
    const v = (val(1 - (r + 0.5) / NY, (c + 0.5) / NX) - lo) / (max - lo || 1);
    if (v > 0.04) cells.push(<rect key={`${r}-${c}`} x={c * U} y={r * U} width={U} height={U} shapeRendering="crispEdges" fill={heat(v * 100)} />);
  }
  return (
    <svg className={s.heat} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="시즌 활동 구역 — 위가 상대 골문, 밝을수록 자주 머문 곳">
      <defs><filter id="hz" x="0" y="0" width="100%" height="100%"><feGaussianBlur stdDeviation="2.2" /></filter></defs>
      <rect width={W} height={H} className={s.turf} /><g filter="url(#hz)">{cells}</g>
      <g className={s.lines}><rect x=".5" y=".5" width={W - 1} height={H - 1} /><path d={`M0 ${H / 2}H${W}M${W * 0.2} 0v${H * 0.157}h${W * 0.6}V0M${W * 0.2} ${H}v${-H * 0.157}h${W * 0.6}v${H * 0.157}`} /><circle cx={W / 2} cy={H / 2} r="17" /></g>
    </svg>
  );
}
