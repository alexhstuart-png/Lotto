-- HomeCrew: plan end times.
-- Lets a plan carry how long it runs ("6pm to 8pm", "Fri to Sun"). The app
-- fills these in from a duration picker. Only cal_ objects are touched.
-- Apply after 0006_billing.sql.

alter table public.cal_events
  add column end_time text
    check (end_time is null or end_time ~ '^[0-2][0-9]:[0-5][0-9]$');

-- An end time needs a start time, and on a single day it must come after it.
alter table public.cal_events
  add constraint cal_events_end_after_start check (
    end_time is null
    or (
      start_time is not null
      and ((end_date is not null and end_date > date) or end_time > start_time)
    )
  );

-- Busy plans of other members show the end time too. Return type changes,
-- so the function is recreated.
drop function if exists public.cal_busy_events(date, date);
create or replace function public.cal_busy_events(p_from date, p_to date)
returns table (
  id uuid,
  household_id uuid,
  person_id uuid,
  date date,
  end_date date,
  start_time text,
  end_time text,
  owner_id uuid,
  countdown boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.household_id, e.person_id, e.date, e.end_date, e.start_time, e.end_time, e.owner_id, e.countdown
  from public.cal_events e
  where e.household_id = (select cal_private.my_household())
    and e.visibility = 'busy'
    and e.owner_id is distinct from (select auth.uid())
    and e.date <= p_to
    and coalesce(e.end_date, e.date) >= p_from
$$;
revoke all on function public.cal_busy_events(date, date) from public, anon;
grant execute on function public.cal_busy_events(date, date) to authenticated;
