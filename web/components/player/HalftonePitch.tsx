import s from "./player.module.css";

// 활동 구역 — 무지갯빛 열지도 대신 망점(점이 클수록 자주 머문 곳). 색 하나라 색각에 상관없이 읽히고, 공격 방향이 위라 폰에서도 좁지 않다.
// 원천 격자는 12×8(공격 →). 점 격자 28×18 로 부드럽게 보간해 세로로 세운다.
const NX = 18, NY = 28, U = 10, W = NX * U, H = NY * U;
export default function HalftonePitch({ grid, gw, gh }: { grid: number[]; gw: number; gh: number }) {
  const at = (x: number, y: number) => grid[Math.max(0, Math.min(gh - 1, y)) * gw + Math.max(0, Math.min(gw - 1, x))] ?? 0;
  const val = (fx: number, fy: number) => {
    const x = fx * gw - 0.5, y = fy * gh - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), tx = x - x0, ty = y - y0;
    return (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
  };
  const max = Math.max(...grid, 1), lo = [...grid].sort((a, b) => a - b)[Math.floor(grid.length * 0.2)];   // 어디나 조금씩 밟는 바닥값은 뺀다
  const dots = [];
  for (let r = 0; r < NY; r++) for (let c = 0; c < NX; c++) {
    const v = (val(1 - (r + 0.5) / NY, (c + 0.5) / NX) - lo) / (max - lo || 1);       // 위 = 공격, 왼쪽 = 왼쪽 측면
    if (v > 0) dots.push(<circle key={`${r}-${c}`} cx={(c + 0.5) * U} cy={(r + 0.5) * U} r={(0.5 + v ** 0.8 * 4.6).toFixed(2)} />);
  }
  return (
    <svg className={s.pitch} viewBox={`-2 -2 ${W + 4} ${H + 4}`} role="img" aria-label="시즌 활동 구역 — 위가 상대 골문, 점이 클수록 자주 머문 곳">
      <g className={s.dots}>{dots}</g>
      <g className={s.lines}>
        <rect x="0" y="0" width={W} height={H} /><line x1="0" y1={H / 2} x2={W} y2={H / 2} /><circle cx={W / 2} cy={H / 2} r="24" />
        <rect x={W * 0.2} y="0" width={W * 0.6} height={H * 0.157} /><rect x={W * 0.2} y={H * 0.843} width={W * 0.6} height={H * 0.157} />
        <rect x={W * 0.365} y="0" width={W * 0.27} height={H * 0.052} /><rect x={W * 0.365} y={H * 0.948} width={W * 0.27} height={H * 0.052} />
      </g>
    </svg>
  );
}
