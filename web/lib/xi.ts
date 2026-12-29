// 포메이션 칸·라인·가까운 자리·배치 계산 — Best XI 빌더(SquadBuilder)와 ARENA(lib/arena)가 같이 쓴다.
export type Role = "GK" | "LB" | "CB" | "RB" | "DM" | "CM" | "AM" | "LW" | "RW" | "ST";
export type Slot = { role: Role; x: number; y: number };
export const LINE: Record<Role, string> = { GK: "GK", LB: "DEF", CB: "DEF", RB: "DEF", DM: "MID", CM: "MID", AM: "MID", LW: "ATT", RW: "ATT", ST: "ATT" };
export const COLOR: Record<string, string> = { GK: "#f4cf5e", DEF: "#6aa6e0", MID: "#4fc27f", ATT: "#e0707a" };
export const NEAR: Record<Role, Role[]> = { LB: ["CB", "LW"], RB: ["CB", "RW"], CB: ["LB", "RB", "DM"], DM: ["CM", "CB"], CM: ["DM", "AM"],
  AM: ["CM", "LW", "RW", "ST"], LW: ["RW", "AM", "ST", "LB"], RW: ["LW", "AM", "ST", "RB"], ST: ["AM", "LW", "RW"], GK: [] };
// y: 0 = 상대 골문(위) … 100 = 우리 골문, x: 왼쪽 → 오른쪽
export const FORMATIONS: Record<string, Slot[]> = {
  "4-3-3": [{ role: "GK", x: 50, y: 92 }, { role: "LB", x: 14, y: 72 }, { role: "CB", x: 38, y: 77 }, { role: "CB", x: 62, y: 77 }, { role: "RB", x: 86, y: 72 },
    { role: "CM", x: 27, y: 50 }, { role: "DM", x: 50, y: 57 }, { role: "CM", x: 73, y: 50 }, { role: "LW", x: 18, y: 24 }, { role: "ST", x: 50, y: 16 }, { role: "RW", x: 82, y: 24 }],
  "4-2-3-1": [{ role: "GK", x: 50, y: 92 }, { role: "LB", x: 14, y: 72 }, { role: "CB", x: 38, y: 77 }, { role: "CB", x: 62, y: 77 }, { role: "RB", x: 86, y: 72 },
    { role: "DM", x: 36, y: 57 }, { role: "DM", x: 64, y: 57 }, { role: "LW", x: 18, y: 33 }, { role: "AM", x: 50, y: 34 }, { role: "RW", x: 82, y: 33 }, { role: "ST", x: 50, y: 14 }],
  "4-4-2": [{ role: "GK", x: 50, y: 92 }, { role: "LB", x: 14, y: 72 }, { role: "CB", x: 38, y: 77 }, { role: "CB", x: 62, y: 77 }, { role: "RB", x: 86, y: 72 },
    { role: "LW", x: 14, y: 46 }, { role: "CM", x: 38, y: 51 }, { role: "CM", x: 62, y: 51 }, { role: "RW", x: 86, y: 46 }, { role: "ST", x: 38, y: 18 }, { role: "ST", x: 62, y: 18 }],
  "4-1-4-1": [{ role: "GK", x: 50, y: 92 }, { role: "LB", x: 14, y: 72 }, { role: "CB", x: 38, y: 77 }, { role: "CB", x: 62, y: 77 }, { role: "RB", x: 86, y: 72 },
    { role: "DM", x: 50, y: 60 }, { role: "LW", x: 14, y: 40 }, { role: "CM", x: 38, y: 44 }, { role: "CM", x: 62, y: 44 }, { role: "RW", x: 86, y: 40 }, { role: "ST", x: 50, y: 15 }],
  "3-4-3": [{ role: "GK", x: 50, y: 92 }, { role: "CB", x: 28, y: 76 }, { role: "CB", x: 50, y: 78 }, { role: "CB", x: 72, y: 76 },
    { role: "LB", x: 12, y: 50 }, { role: "CM", x: 39, y: 53 }, { role: "CM", x: 61, y: 53 }, { role: "RB", x: 88, y: 50 }, { role: "LW", x: 20, y: 22 }, { role: "ST", x: 50, y: 15 }, { role: "RW", x: 80, y: 22 }],
  "3-5-2": [{ role: "GK", x: 50, y: 92 }, { role: "CB", x: 28, y: 76 }, { role: "CB", x: 50, y: 78 }, { role: "CB", x: 72, y: 76 },
    { role: "LB", x: 10, y: 50 }, { role: "CM", x: 33, y: 47 }, { role: "DM", x: 50, y: 56 }, { role: "CM", x: 67, y: 47 }, { role: "RB", x: 90, y: 50 }, { role: "ST", x: 39, y: 18 }, { role: "ST", x: 61, y: 18 }],
};

// 헝가리안(최소 비용) — 칸 n ≤ 선수 m. 비용 = -점수. 반환: 칸마다 선수 인덱스(-1 = 없음)
export function assign(cost: number[][]): number[] {
  const n = cost.length, m = cost[0]?.length ?? 0;
  if (!n || !m) return Array(n).fill(-1);
  const INF = 1e18, u = Array(n + 1).fill(0), v = Array(m + 1).fill(0), p = Array(m + 1).fill(0), way = Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = Array(m + 1).fill(INF), used = Array(m + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = INF, j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const res = Array(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) res[p[j] - 1] = j - 1;
  return res;
}
