-- ARENA 계정 저장소. Supabase → SQL Editor 에 통째로 붙여 넣고 한 번 실행한다(다시 실행해도 된다).
-- 원칙: 화면(공개 열쇠)은 아래 표를 읽지도 쓰지도 못한다. 서버(비밀 열쇠)만 다룬다.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nick text not null check (char_length(nick) between 2 and 12), nick_key text not null unique,
  role text not null default 'user' check (role in ('user', 'admin')),
  agreed_at timestamptz not null, created_at timestamptz not null default now());
create table if not exists public.saves (
  user_id uuid not null references public.profiles(id) on delete cascade, slot text not null check (slot in ('main', 'test')),
  rev integer not null default 1, save jsonb not null, updated_at timestamptz not null default now(), primary key (user_id, slot));
create table if not exists public.picks (                         -- TONIGHT PACK 에서 고른 것 한 줄씩(시험용은 안 남는다)
  user_id uuid not null references public.profiles(id) on delete cascade, day date not null, round smallint not null,
  card text not null, ai text not null, ovr smallint, grade text, rating real, ai_rating real, goals smallint, hit boolean, ai_hit boolean, vs text, coin integer,
  created_at timestamptz not null default now(), settled_at timestamptz, primary key (user_id, day, round));
create table if not exists public.daily (                         -- 하루 한 줄 — 관리자 화면의 접속·팩·코인 흐름
  user_id uuid not null references public.profiles(id) on delete cascade, day date not null,
  visits integer not null default 0, packs integer not null default 0, premium integer not null default 0, games integer not null default 0, wins integer not null default 0, earned integer not null default 0, coins integer not null default 0,
  primary key (user_id, day));
create table if not exists public.kv (key text primary key, val jsonb not null);
create index if not exists picks_day on public.picks (day);
create index if not exists daily_day on public.daily (day);

-- 저장본 + 고른 기록 + 하루 집계를 한 번에. 읽은 뒤로 바뀌었으면(rev 가 다르면) 아무것도 안 하고 false.
create or replace function public.commit_save(p_user uuid, p_slot text, p_rev integer, p_save jsonb, p_picks jsonb, p_day date, p_daily jsonb)
returns boolean language plpgsql set search_path = '' as $$
declare n integer;
begin
  if p_rev = 0 then
    insert into public.saves (user_id, slot, save) values (p_user, p_slot, p_save) on conflict do nothing;
  else
    update public.saves set save = p_save, rev = rev + 1, updated_at = now() where user_id = p_user and slot = p_slot and rev = p_rev;
  end if;
  get diagnostics n = row_count;
  if n = 0 then return false; end if;
  if p_slot = 'test' then return true; end if;
  insert into public.picks as t (user_id, day, round, card, ai, ovr, grade, rating, ai_rating, goals, hit, ai_hit, vs, coin, settled_at)
    select p_user, x.day, x.round, x.card, x.ai, x.ovr, x.grade, x.rating, x.ai_rating, x.goals, x.hit, x.ai_hit, x.vs, x.coin, case when x.grade is not null then now() end
    from jsonb_to_recordset(coalesce(p_picks, '[]'::jsonb)) as x(day date, round smallint, card text, ai text, ovr smallint, grade text, rating real, ai_rating real, goals smallint, hit boolean, ai_hit boolean, vs text, coin integer)
  on conflict (user_id, day, round) do update set grade = excluded.grade, rating = excluded.rating, ai_rating = excluded.ai_rating, goals = excluded.goals, hit = excluded.hit, ai_hit = excluded.ai_hit, vs = excluded.vs, coin = excluded.coin, settled_at = excluded.settled_at
    where t.settled_at is null;
  insert into public.daily as t (user_id, day, visits, packs, premium, games, wins, earned, coins)
    values (p_user, p_day, coalesce((p_daily->>'visits')::int, 0), coalesce((p_daily->>'packs')::int, 0), coalesce((p_daily->>'premium')::int, 0), coalesce((p_daily->>'games')::int, 0), coalesce((p_daily->>'wins')::int, 0), coalesce((p_daily->>'earned')::int, 0), coalesce((p_daily->>'coins')::int, 0))
  on conflict (user_id, day) do update set visits = t.visits + excluded.visits, packs = t.packs + excluded.packs, premium = t.premium + excluded.premium, games = t.games + excluded.games, wins = t.wins + excluded.wins, earned = t.earned + excluded.earned, coins = excluded.coins;
  return true;
end $$;

do $$ declare t text; begin
  foreach t in array array['profiles', 'saves', 'picks', 'daily', 'kv'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated, service_role', t);
    execute format('grant select, insert, update, delete on table public.%I to service_role', t);
  end loop;
end $$;
revoke all on function public.commit_save(uuid, text, integer, jsonb, jsonb, date, jsonb) from public, anon, authenticated;
grant execute on function public.commit_save(uuid, text, integer, jsonb, jsonb, date, jsonb) to service_role;
