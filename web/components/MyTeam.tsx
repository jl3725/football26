"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { getInbox, getNews, getTeamFixtures, getTeamSeason, getThisWeek,
  type Fixture, type Inbox, type InboxMsg, type News, type TableRow, type TeamSeason, type ThisWeek, type WeekAbsence } from "@/lib/api";
import { usePins, type Pin } from "@/lib/pins";
import { useStandings } from "@/lib/standings";
import { leagueInfo, leagueLabel } from "@/lib/leagues";
import { useLeagueGroups } from "@/lib/leagueMap";
import { situation, streak, zoneOf } from "@/lib/zones";
import { TONE, type Tone } from "@/lib/meaning";
import { useSinceVisit } from "@/lib/lastVisit";
import MatchCard, { FormBoxes } from "./MatchCard";
import { MatchRecap } from "./MatchReview";
import { StageMeter } from "./NewsTab";
import { usePeek } from "./PlayerPeek";
import SectionHead from "./SectionHead";
import { Skel } from "./Skeleton";
import s from "./MyTeam.module.css";

// 내 팀 첫 화면(v2) — 고정한 팀 하나를 '지금 처지 → 다음 경기 → 지난 방문 뒤 바뀐 것 → 지난 경기 → 이적설 → 순위' 순서로.
// 자세한 분석은 팀 화면에 있다. 여기는 매일 들어와 1분 안에 읽는 요약이라 섹션마다 몇 줄만 보인다.
type Go = (team: string, league?: string, tab?: string) => void;
type Load<T> = T | null | undefined;   // undefined = 받는 중 · null = 못 받음

function useLoad<T>(fn: () => Promise<T>, key: string): Load<T> {
  const [v, setV] = useState<{ key: string; d: Load<T> }>({ key: "", d: undefined });
  useEffect(() => {
    let on = true;
    fn().then((d) => on && setV({ key, d })).catch(() => on && setV({ key, d: null }));
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return v.key === key ? v.d : undefined;   // 팀을 바꾼 직후 이전 팀 값이 새 이름 아래 보이지 않게
}

const Empty = ({ children }: { children: ReactNode }) => <p className={s.empty}>{children}</p>;
const TONES: Record<string, Tone> = { good: "good", bad: "bad", warn: "weak", info: "avg" };
const CAT: Record<string, string> = { form: "FORM", injury: "INJURY", squad: "SQUAD", contract: "CONTRACT", value: "VALUE", manager: "MANAGER", match: "MATCH" };
const md = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(5, 10).replace("-", "/") : "");   // 날짜가 아닌 말('경기마다 점검')은 빈칸

function Hero({ pin, season, rows, onOpen }: { pin: Pin; season: Load<TeamSeason>; rows: TableRow[]; onOpen: () => void }) {
  const row = rows.find((r) => r.team === pin.team);
  const euro = (leagueInfo(pin.league)?.confed ?? "UEFA") === "UEFA";
  const run = row ? streak(row.form) : "";
  const where = row ? situation(rows, pin.team, euro) : "";
  const z = row ? zoneOf(row.rank, rows.length, euro) : null;
  return (
    <section className={s.hero}>
      <button className={s.heroMain} onClick={onOpen} aria-label={`${pin.team} 팀 화면 열기`}>
        {pin.logo ? <img className={s.crest} src={pin.logo} alt="" /> : <span className={s.crest} />}
        <span className={s.heroTxt}>
          <span className={s.league}>{leagueLabel(pin.league)}</span>
          <b className={s.name}>{pin.team}</b>
        </span>
        {row && <span className={`${s.rank} ${z?.cls ?? ""}`}><b>{row.rank}</b><small>위</small></span>}
      </button>
      {season === undefined ? <Skel h={44} r={10} /> : row ? (
        <>
          <p className={s.say}>{[run, where].filter(Boolean).join(" · ")}</p>
          <div className={s.facts}>
            <span><b>{row.points}</b>점</span>
            <span>{row.won}승 {row.drawn}무 {row.lost}패</span>
            <span>득실 {row.gd > 0 ? `+${row.gd}` : row.gd}</span>
            <FormBoxes form={row.form} />
          </div>
        </>
      ) : <Empty>순위 기록 없음</Empty>}
    </section>
  );
}

function Absences({ list, team, label }: { list: WeekAbsence[]; team: string; label: string }) {
  const peek = usePeek();
  if (!list.length) return <div className={s.abs}><em>{label}</em><span className={s.none}>결장 없음</span></div>;
  return (
    <div className={s.abs}>
      <em>{label} <b>{list.length}</b></em>
      <div className={s.absList}>
        {list.slice(0, 5).map((a) => (
          <button key={a.player} className={s.absP} onClick={(e) => peek(e, { name: a.player, club: team, hint: { photo: a.photo } })}
            title={[a.injury, md(a.until) ? `${md(a.until)} 복귀 예상` : a.until].filter(Boolean).join(" · ")}>
            {a.photo ? <img src={a.photo} alt="" /> : <i>{a.player.slice(0, 1)}</i>}
            <span>{a.player.split(" ").slice(-1)[0]}<small>{md(a.until) ? `~${md(a.until)}` : "미정"}</small></span>
          </button>
        ))}
        {list.length > 5 && <span className={s.none}>+{list.length - 5}</span>}
      </div>
    </div>
  );
}

function News1({ m, team, fresh }: { m: InboxMsg; team: string; fresh: boolean }) {
  const peek = usePeek();
  const c = TONE[TONES[m.tone] ?? "avg"].c;
  const name = m.action?.kind === "player" ? m.action.name : "";
  const body = (
    <>
      <span className={s.msgIc}>{m.photo ? <img src={m.photo} alt="" /> : m.icon}</span>
      <span className={s.msgTxt}>
        <b>{m.title}{m.player ? ` · ${m.player}` : ""}</b>
        <span>{m.detail}</span>
      </span>
      <span className={s.msgMeta}><em style={{ color: c }}>{CAT[m.cat] ?? m.cat.toUpperCase()}</em>{md(m.date)}</span>
    </>
  );
  const cls = `${s.msg}${fresh ? ` ${s.fresh}` : ""}`;
  return name
    ? <button className={cls} style={{ ["--tc" as string]: c }} onClick={(e) => peek(e, { name, club: team, hint: { photo: m.photo } })}>{body}</button>
    : <div className={cls} style={{ ["--tc" as string]: c }}>{body}</div>;
}

// 경기 자체(다음·지난 경기)는 위아래 카드에 있어 소식에서 뺀다
const isNews = (m: InboxMsg) => m.type !== "match_next" && m.type !== "match_last";

function SinceVisit({ inbox, team, onAll }: { inbox: Load<Inbox>; team: string; onAll: () => void }) {
  const msgs = useMemo(() => (inbox?.messages ?? []).filter(isNews), [inbox]);
  const ids = useMemo(() => (inbox ? msgs.map((m) => m.id) : null), [inbox, msgs]);
  const { since, isNew } = useSinceVisit(team, ids);
  const fresh = msgs.filter((m) => isNew(m.id)).sort((a, b) => b.prio - a.prio);
  const recent = [...msgs].filter((m) => !isNew(m.id)).sort((a, b) => b.date.localeCompare(a.date) || b.prio - a.prio);
  const shown = [...fresh.slice(0, 5), ...recent.slice(0, Math.max(0, 4 - fresh.length))];
  return (
    <section className="card">
      <SectionHead title={since ? "SINCE LAST VISIT" : "LATEST"} kr={since ? "지난 방문 뒤 달라진 것" : "최근 소식"}
        meta={inbox ? (since ? `${md(since)} 이후 ${fresh.length ? `새 소식 ${fresh.length}건` : "새 소식 없음"}` : undefined) : undefined}
        info={<><p>부상·폼·선발 제외·계약·시장가치·감독 소식의 자동 감지.</p><p className="muted">지난 방문 시각은 이 브라우저에만 저장.</p></>}
        action="INBOX" onAction={onAll} />
      {inbox === undefined ? <Skel h={180} r={12} /> : !shown.length ? <Empty>{inbox ? "소식 없음" : "소식을 못 불러옴"}</Empty>
        : <div className={s.msgs}>{shown.map((m) => <News1 key={m.id} m={m} team={team} fresh={isNew(m.id)} />)}</div>}
      {fresh.length > 5 && <button className={s.more} onClick={onAll}>새 소식 {fresh.length - 5}건 더</button>}
    </section>
  );
}

function TransferTalk({ news, onAll }: { news: Load<News>; onAll: () => void }) {
  const list = (news?.stories ?? []).filter((x) => x.kind === "transfer").slice(0, 3);
  return (
    <section className="card">
      <SectionHead title="TRANSFER TALK" kr="이적설" meta="여러 매체가 다룬 것만" action="NEWS" onAction={onAll} />
      {news === undefined ? <Skel h={120} r={12} /> : !list.length ? <Empty>최근 14일 이적설 없음</Empty> : (
        <ul className={s.talk}>
          {list.map((x) => (
            <li key={x.id}>
              <b>{x.title}</b>
              <span><StageMeter stage={x.stage} track={news?.track} /><small>매체 {x.sources.length}곳 · {md(x.last)}</small></span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TableSlice({ rows, team, league, onPick, onAll }: { rows: TableRow[]; team: string; league: string; onPick: Go; onAll: () => void }) {
  const t = [...rows].sort((a, b) => a.rank - b.rank);
  const i = t.findIndex((r) => r.team === team);
  if (i < 0) return null;
  const from = Math.max(0, Math.min(i - 2, t.length - 5));
  const euro = (leagueInfo(league)?.confed ?? "UEFA") === "UEFA";
  return (
    <section className="card">
      <SectionHead title="TABLE" kr="순위표" meta={leagueLabel(league)} action="FULL TABLE" onAction={onAll} />
      <div className={s.table}>
        {t.slice(from, from + 5).map((r) => (
          <button key={r.team} className={`${s.tr}${r.team === team ? ` ${s.me}` : ""}`} onClick={() => onPick(r.team, league)}>
            <span className={`${s.pos} ${zoneOf(r.rank, t.length, euro).cls}`}>{r.rank}</span>
            {r.logo ? <img src={r.logo} alt="" /> : <span />}
            <b>{r.team}</b>
            <span className={s.gd}>{r.gd > 0 ? `+${r.gd}` : r.gd}</span>
            <span className={s.pts}>{r.points}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

function TeamHome({ pin, onPick, onLeague }: { pin: Pin; onPick: Go; onLeague: (l: string) => void }) {
  const { team, league } = pin;
  const key = `${league}|${team}`;
  const season = useLoad(() => getTeamSeason(team, league), key);
  const week = useLoad<ThisWeek>(() => getThisWeek(team, league), key);
  const inbox = useLoad(() => getInbox(team, league), key);
  const news = useLoad(() => getNews(team, league), key);
  // 7일 안에 경기가 없으면(휴식기) 그다음 경기를 따로 받는다
  const noWeek = week === null || (!!week && !week.week.length);
  const later = useLoad<Fixture | null>(() => (noWeek ? getTeamFixtures(team, league, 1).then((d) => d.next[0] ?? null) : Promise.resolve(null)), `${key}|${noWeek}`);
  const live = useStandings(league);
  const rows: TableRow[] = live.on ? live.rows : season?.table ?? [];
  const next = week?.week[0] ?? (noWeek ? later : null);
  const last = season?.recent?.[0];
  return (
    <div className={s.grid}>
      <div className={s.col}>
        <Hero pin={pin} season={season} rows={rows} onOpen={() => onPick(team, league)} />
        <section>
          <SectionHead title="NEXT MATCH" kr="다음 경기" action="SCHEDULE" onAction={() => onPick(team, league, "schedule")} />
          {week === undefined || (noWeek && later === undefined) ? <Skel h={230} r={16} /> : next ? <MatchCard m={next} onPick={(t, lg) => lg && onPick(t, lg)} />
            : <div className="card"><Empty>잡힌 경기 없음</Empty></div>}
          {week && <div className={s.absBox}>
            <Absences list={week.absences} team={team} label="결장" />
            {week.opponent?.covered && <Absences list={week.opponent.absences} team={week.opponent.team} label="상대 결장" />}
          </div>}
        </section>
        <SinceVisit inbox={inbox} team={team} onAll={() => onPick(team, league, "signals")} />
      </div>
      <div className={s.col}>
        <section>
          <SectionHead title="LAST MATCH" kr="지난 경기" />
          {season === undefined ? <Skel h={170} r={16} /> : last ? <div className={s.one}><MatchRecap results={[last]} n={1} /></div> : <div className="card"><Empty>지난 경기 없음</Empty></div>}
        </section>
        <TransferTalk news={news} onAll={() => onPick(team, league, "news")} />
        <TableSlice rows={rows} team={team} league={league} onPick={onPick} onAll={() => onLeague(league)} />
      </div>
    </div>
  );
}

/** 고정한 팀이 없을 때 — 리그 상위 팀에서 바로 고르거나 검색으로. */
export function PickMyTeam({ onPicked }: { onPicked: () => void }) {
  const { toggle } = usePins();
  const g = useLeagueGroups();
  const tops = g[1].flatMap((l) => l.top.map((t) => ({ ...t, league: l.key })));
  return (
    <section className={s.pick}>
      <SectionHead title="PICK YOUR TEAM" kr="내 팀 고르기" meta="고르면 첫 화면이 그 팀 소식으로 바뀜" />
      <div className={s.pickRow}>
        {tops.map((t) => (
          <button key={`${t.league}|${t.team}`} onClick={() => { toggle({ team: t.team, league: t.league, logo: t.logo }); onPicked(); }}>
            <img src={t.logo} alt="" /><span>{t.team}</span>
          </button>
        ))}
      </div>
      <p className={s.pickNote}>다른 팀은 검색으로 연 뒤 ‘내 팀 고정’</p>
    </section>
  );
}

export default function MyTeam({ onPick, onLeague }: { onPick: Go; onLeague: (l: string) => void }) {
  const { pins } = usePins();
  const [cur, setCur] = useState("");
  const pin = pins.find((p) => p.team === cur) ?? pins[0];
  if (!pin) return null;
  return (
    <div className={s.wrap}>
      {pins.length > 1 && (
        <div className={s.pins} role="tablist" aria-label="내 팀 고르기">
          {pins.map((p) => (
            <button key={p.team} role="tab" aria-selected={p.team === pin.team} className={p.team === pin.team ? s.on : ""} onClick={() => setCur(p.team)}>
              {p.logo && <img src={p.logo} alt="" />}{p.team}
            </button>
          ))}
        </div>
      )}
      <TeamHome key={`${pin.league}|${pin.team}`} pin={pin} onPick={onPick} onLeague={onLeague} />
    </div>
  );
}
