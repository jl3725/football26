"use client";
import type { Stat } from "@/lib/arena/sim";
import { ROUTES } from "@/lib/arena/tactics";
import type { Nums } from "@/lib/arena/tally";
import { Versus } from "./ui";
import c from "./sheet.module.css";

/** 새 엔진의 경기 기록 — 화면의 숫자는 전부 경기 중에 실제로 일어난 사건의 수. */
export function Sheet({ s }: { s: [Stat, Stat] }) {
  const v = (k: keyof Stat) => [s[0][k] as number, s[1][k] as number] as const, p = (x: keyof Stat, y: keyof Stat) => s.map((t) => (100 * (t[x] as number)) / Math.max(1, t[y] as number)) as [number, number], ball = (100 * s[0].ball) / Math.max(1, s[0].ball + s[1].ball), R = (label: string, x: readonly [number, number], fix = 0, unit = "", max?: number) => <Versus label={label} l={x[0]} r={x[1]} fix={fix} unit={unit} max={max} />;
  return <div className={c.sheet}><div>{R("기대 득점", v("xg"), 2)}{R("슛", v("shots"))}{R("유효 슛", v("sot"))}{R("점유율", [ball, 100 - ball], 0, "%", 100)}{R("패스", v("pass"))}{R("패스 성공률", p("passOk", "pass"), 0, "%", 100)}{R("파이널 서드", v("f3"))}{R("침투 성공", v("throughOk"))}{R("크로스 성공", v("crossOk"))}</div><div>{R("1대1 돌파", v("takeOk"))}{R("전방 탈취", v("high"))}{R("태클", v("tackle"))}{R("공중 경합 승", v("airWon"))}{R("코너킥", v("corner"))}{R("오프사이드", v("offside"))}{R("파울", v("foul"))}{R("경고", v("yellow"))}{R("뛴 거리(km)", s.map((t) => t.dist / 1000) as [number, number], 1)}</div></div>;
}
/** 공격 길마다의 기대 득점 — 두 팀 나란히. */
export const Ways = ({ q, colors }: { q: [Nums, Nums]; colors: [string, string] }) => { const m = Math.max(0.01, ...ROUTES.flatMap((r) => [q[0][r.k] ?? 0, q[1][r.k] ?? 0])); return <ul className={c.ways}>{ROUTES.map((r) => <li key={r.k}><b>{(q[0][r.k] ?? 0).toFixed(2)}</b><i><u style={{ width: `${(100 * (q[0][r.k] ?? 0)) / m}%`, background: colors[0] }} /></i><span>{r.ko}</span><i><u style={{ width: `${(100 * (q[1][r.k] ?? 0)) / m}%`, background: colors[1] }} /></i><b>{(q[1][r.k] ?? 0).toFixed(2)}</b></li>)}</ul>; };
