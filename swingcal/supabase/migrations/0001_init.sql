-- SwingCal schema. Everything SwingCal owns is prefixed cal_ so it can share
-- a Supabase project with other apps. Apply to a fresh project with
--   supabase db push      (or paste into the SQL editor)
-- Reproduces exactly what is live in the dev project.

-- ---------------------------------------------------------------------------
-- Private schema for helper functions that must not be exposed by PostgREST.
-- (Do not add cal_private to the API "Exposed schemas" list.)
-- ---------------------------------------------------------------------------
create schema if not exists cal_private;
grant usage on schema cal_private to authenticated;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.cal_households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) >= 1 and char_length(name) <= 80),
  invite_code text not null unique
              default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  created_at  timestamptz not null default now()
);

create table public.cal_people (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.cal_households(id) on delete cascade,
  user_id      uuid references auth.users(id) on delete set null,
  name         text not null check (char_length(name) >= 1 and char_length(name) <= 40),
  color        text not null default '#2f6fd0' check (color ~ '^#[0-9a-fA-F]{6}$'),
  -- {start:'YYYY-MM-DD', on:int, off:int, mode:'days'|'nights'|'alt'|'split', split?:int}
  roster       jsonb,
  sort         integer not null default 0,
  created_at   timestamptz not null default now(),
  unique (id, household_id)
);
create unique index cal_people_user_uidx on public.cal_people (user_id) where user_id is not null;
create index cal_people_household_idx on public.cal_people (household_id);

create table public.cal_events (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.cal_households(id) on delete cascade,
  person_id    uuid,
  date         date not null,
  end_date     date,
  start_time   text check (start_time is null or start_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  title        text not null check (char_length(title) >= 1 and char_length(title) <= 140),
  note         text check (note is null or char_length(note) <= 2000),
  created_at   timestamptz not null default now(),
  check (end_date is null or end_date >= date),
  -- person must belong to the same household; removing the person keeps the plan
  foreign key (person_id, household_id)
    references public.cal_people(id, household_id) on delete set null (person_id)
);
create index cal_events_household_date_idx on public.cal_events (household_id, date);
create index cal_events_person_idx on public.cal_events (person_id, household_id);

create table public.cal_day_notes (
  household_id uuid not null references public.cal_households(id) on delete cascade,
  date         date not null,
  note         text not null check (char_length(note) >= 1 and char_length(note) <= 4000),
  primary key (household_id, date)
);

create table public.cal_month_notes (
  household_id uuid not null references public.cal_households(id) on delete cascade,
  ym           text not null check (ym ~ '^[0-9]{4}-[0-9]{2}$'),
  note         text not null check (char_length(note) >= 1 and char_length(note) <= 8000),
  primary key (household_id, ym)
);

create table public.cal_shift_overrides (
  person_id    uuid not null,
  household_id uuid not null references public.cal_households(id) on delete cascade,
  date         date not null,
  shift        text not null check (shift in ('D', 'N', 'O', 'L')),
  primary key (person_id, date),
  foreign key (person_id, household_id)
    references public.cal_people(id, household_id) on delete cascade
);
create index cal_shift_overrides_household_idx on public.cal_shift_overrides (household_id, date);
create index cal_shift_overrides_person_hh_idx on public.cal_shift_overrides (person_id, household_id);

-- ---------------------------------------------------------------------------
-- Helper: the household of the signed in user (one household per login)
-- ---------------------------------------------------------------------------
create or replace function cal_private.my_household()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select household_id from public.cal_people where user_id = (select auth.uid()) limit 1
$$;
revoke all on function cal_private.my_household() from public;
grant execute on function cal_private.my_household() to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.cal_households      enable row level security;
alter table public.cal_people          enable row level security;
alter table public.cal_events          enable row level security;
alter table public.cal_day_notes       enable row level security;
alter table public.cal_month_notes     enable row level security;
alter table public.cal_shift_overrides enable row level security;

-- anon gets nothing; authenticated goes through the policies below
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on
  public.cal_households, public.cal_people, public.cal_events,
  public.cal_day_notes, public.cal_month_notes, public.cal_shift_overrides
  to authenticated;

-- households: read and rename your own; create/delete only via RPC
create policy cal_households_select on public.cal_households
  for select to authenticated
  using (id = (select cal_private.my_household()));
create policy cal_households_update on public.cal_households
  for update to authenticated
  using (id = (select cal_private.my_household()))
  with check (id = (select cal_private.my_household()));

-- people
create policy cal_people_select on public.cal_people
  for select to authenticated
  using (household_id = (select cal_private.my_household()));
create policy cal_people_insert on public.cal_people
  for insert to authenticated
  with check (household_id = (select cal_private.my_household()) and user_id is null);
create policy cal_people_update on public.cal_people
  for update to authenticated
  using (household_id = (select cal_private.my_household()))
  with check (
    household_id = (select cal_private.my_household())
    and (user_id is null or user_id = (select auth.uid()))
  );
create policy cal_people_delete on public.cal_people
  for delete to authenticated
  using (household_id = (select cal_private.my_household()) and user_id is null);

-- everything else: full access inside your own household
create policy cal_events_all on public.cal_events
  for all to authenticated
  using (household_id = (select cal_private.my_household()))
  with check (household_id = (select cal_private.my_household()));
create policy cal_day_notes_all on public.cal_day_notes
  for all to authenticated
  using (household_id = (select cal_private.my_household()))
  with check (household_id = (select cal_private.my_household()));
create policy cal_month_notes_all on public.cal_month_notes
  for all to authenticated
  using (household_id = (select cal_private.my_household()))
  with check (household_id = (select cal_private.my_household()));
create policy cal_shift_overrides_all on public.cal_shift_overrides
  for all to authenticated
  using (household_id = (select cal_private.my_household()))
  with check (household_id = (select cal_private.my_household()));

-- ---------------------------------------------------------------------------
-- RPCs for onboarding
-- ---------------------------------------------------------------------------
create or replace function public.cal_create_household(p_name text, p_my_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); v_id uuid;
begin
  if v_uid is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from public.cal_people where user_id = v_uid) then raise exception 'You already belong to a calendar'; end if;
  insert into public.cal_households(name) values (btrim(p_name)) returning id into v_id;
  insert into public.cal_people(household_id, user_id, name, color, sort) values (v_id, v_uid, btrim(p_my_name), '#2f6fd0', 0);
  return v_id;
end $$;

create or replace function public.cal_join_household(p_code text, p_my_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); v_id uuid; v_n int;
  v_colors text[] := array['#2f6fd0','#c2417a','#5d7f2e','#8a4fc7','#0f8a8a','#b5562b'];
begin
  if v_uid is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from public.cal_people where user_id = v_uid) then raise exception 'You already belong to a calendar'; end if;
  select id into v_id from public.cal_households where invite_code = upper(btrim(p_code));
  if v_id is null then raise exception 'That invite code was not found'; end if;
  select count(*) into v_n from public.cal_people where household_id = v_id;
  if (select count(*) from public.cal_people where household_id = v_id and user_id is not null) >= 6 then raise exception 'This calendar already has the most sign ins allowed'; end if;
  insert into public.cal_people(household_id, user_id, name, color, sort) values (v_id, v_uid, btrim(p_my_name), v_colors[(v_n % 6) + 1], v_n);
  return v_id;
end $$;

revoke all on function public.cal_create_household(text, text) from public, anon;
revoke all on function public.cal_join_household(text, text) from public, anon;
grant execute on function public.cal_create_household(text, text) to authenticated, service_role;
grant execute on function public.cal_join_household(text, text) to authenticated, service_role;

-- Live sync uses Realtime Broadcast on channel cal-{household_id}; it needs no
-- table replication, so nothing is added to supabase_realtime here.
