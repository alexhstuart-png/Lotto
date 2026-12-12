-- SwingCal countdowns. Apply after 0004_household_types.sql. Only cal_ objects.

-- Plans can be counted down to.
alter table public.cal_events add column countdown boolean not null default false;
create index cal_events_countdown_idx on public.cal_events (household_id, date) where countdown;

-- Per user: the automatic "days off in N days" card. cal_user_settings comes
-- from 0002_gratitude.sql; the guard below only matters on a project where
-- that migration was skipped.
do $$
begin
  if to_regclass('public.cal_user_settings') is null then
    create table public.cal_user_settings (
      user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
    alter table public.cal_user_settings enable row level security;
    revoke all on public.cal_user_settings from anon;
    grant select, insert, update, delete on public.cal_user_settings to authenticated;
    create policy cal_user_settings_all on public.cal_user_settings
      for all to authenticated
      using (user_id = (select auth.uid()))
      with check (user_id = (select auth.uid()));
  end if;
end $$;

alter table public.cal_user_settings add column show_roster_countdown boolean not null default true;

-- Busy plans of other members now also report the countdown flag, so a busy
-- countdown shows as "Busy" like the plan itself. Return type changes, so
-- the function is recreated.
drop function if exists public.cal_busy_events(date, date);
create or replace function public.cal_busy_events(p_from date, p_to date)
returns table (
  id uuid,
  household_id uuid,
  person_id uuid,
  date date,
  end_date date,
  start_time text,
  owner_id uuid,
  countdown boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.household_id, e.person_id, e.date, e.end_date, e.start_time, e.owner_id, e.countdown
  from public.cal_events e
  where e.household_id = (select cal_private.my_household())
    and e.visibility = 'busy'
    and e.owner_id is distinct from (select auth.uid())
    and e.date <= p_to
    and coalesce(e.end_date, e.date) >= p_from
$$;
revoke all on function public.cal_busy_events(date, date) from public, anon;
grant execute on function public.cal_busy_events(date, date) to authenticated;
