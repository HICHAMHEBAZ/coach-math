-- The coach's tables, in a private schema that the web API cannot see.
-- The server only calls the two functions at the end, and each one checks DB_SECRET.
-- Run once per project, then store the fingerprint of DB_SECRET (README.md, "Base de données").

create schema if not exists maths_coach;
revoke all on schema maths_coach from public, anon, authenticated;

create table if not exists maths_coach.secret (hash bytea primary key);

create table if not exists maths_coach.exercises (
  id text primary key, created text not null, skill text not null, mode text not null, source text not null, template text,
  params text, data jsonb not null, attempts int not null, hints int not null, solved boolean not null, last_answer text
);
create table if not exists maths_coach.outcomes (
  id text primary key, exercise text not null, skill text not null, day text not null, "time" text not null, result text not null, mode text not null
);
create table if not exists maths_coach.attempts (
  id text primary key, exercise text not null, skill text not null, day text not null, "time" text not null, correct boolean not null,
  hints int not null, mode text not null
);
create table if not exists maths_coach.mistakes (
  id text primary key, skill text not null, tag text not null, say text not null, "time" text not null
);
create table if not exists maths_coach.log (
  id text primary key, "time" text not null, kind text not null, text text not null
);
create table if not exists maths_coach.ai_cost (
  id text primary key, "time" text not null, job text not null, tokens_in bigint not null, tokens_out bigint not null,
  cost double precision not null, ms double precision not null
);
create table if not exists maths_coach.templates (id text primary key, skill text not null, data jsonb not null);
create table if not exists maths_coach.kv (id text primary key, value text);

-- No policy on purpose: nobody reads a table directly.
alter table maths_coach.secret enable row level security;
alter table maths_coach.exercises enable row level security;
alter table maths_coach.outcomes enable row level security;
alter table maths_coach.attempts enable row level security;
alter table maths_coach.mistakes enable row level security;
alter table maths_coach.log enable row level security;
alter table maths_coach.ai_cost enable row level security;
alter table maths_coach.templates enable row level security;
alter table maths_coach.kv enable row level security;

create or replace function maths_coach.check_secret(given text) returns void
language plpgsql set search_path = '' as $$
begin
  if given is null or not exists (select 1 from maths_coach.secret s where s.hash = sha256(convert_to(given, 'UTF8'))) then
    raise exception 'wrong database secret' using errcode = '28000';
  end if;
end $$;

-- Everything the server keeps in memory. Limits: same as KEEP in api/store.ts, plus the last flagged messages.
create or replace function public.maths_coach_load(secret text, month text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform maths_coach.check_secret(secret);
  return jsonb_build_object(
    'exercises', (select coalesce(jsonb_agg(r), '[]') from (select * from maths_coach.exercises order by id collate "C" desc limit 300) r),
    'outcomes', (select coalesce(jsonb_agg(r), '[]') from maths_coach.outcomes r),
    'attempts', (select coalesce(jsonb_agg(r), '[]') from maths_coach.attempts r),
    'mistakes', (select coalesce(jsonb_agg(r), '[]') from maths_coach.mistakes r),
    'log', (select coalesce(jsonb_agg(r), '[]') from (
      (select * from maths_coach.log order by id collate "C" desc limit 500)
      union
      (select * from maths_coach.log where kind = 'flag' order by id collate "C" desc limit 200)) r),
    'ai_cost', (select coalesce(jsonb_agg(r), '[]') from maths_coach.ai_cost r where starts_with(r."time", month)),
    'templates', (select coalesce(jsonb_agg(r), '[]') from maths_coach.templates r),
    'kv', (select coalesce(jsonb_agg(r), '[]') from maths_coach.kv r)
  );
end $$;

-- Adds or replaces the rows given, all or nothing.
create or replace function public.maths_coach_save(secret text, changes jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t text;
  columns text;
begin
  perform maths_coach.check_secret(secret);
  foreach t in array array['exercises', 'outcomes', 'attempts', 'mistakes', 'log', 'ai_cost', 'templates', 'kv'] loop
    continue when not changes ? t;
    select string_agg(format('%1$I = excluded.%1$I', a.attname), ', ') into columns
      from pg_catalog.pg_attribute a
      where a.attrelid = format('maths_coach.%I', t)::regclass and a.attnum > 0 and not a.attisdropped;
    execute format('insert into maths_coach.%1$I select * from jsonb_populate_recordset(null::maths_coach.%1$I, $1)
      on conflict (id) do update set %2$s', t, columns) using changes -> t;
  end loop;
  delete from maths_coach.kv where value is null;
end $$;

-- "anon" is the public key the server uses; without DB_SECRET both functions refuse.
revoke all on function maths_coach.check_secret(text) from public;
revoke all on function public.maths_coach_load(text, text) from public, authenticated;
revoke all on function public.maths_coach_save(text, jsonb) from public, authenticated;
grant execute on function public.maths_coach_load(text, text) to anon;
grant execute on function public.maths_coach_save(text, jsonb) to anon;
