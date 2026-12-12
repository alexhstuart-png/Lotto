-- SwingCal household types and private plans. Apply after 0002_gratitude.sql.
-- Only cal_ objects are touched.

-- ---------------------------------------------------------------------------
-- Household type
-- ---------------------------------------------------------------------------
alter table public.cal_households
  add column type text not null default 'family'
  check (type in ('couple', 'family', 'housemates'));

-- Per user: show the "who's home" strip (null = default for the household type)
alter table public.cal_user_settings
  add column show_whos_home boolean;

-- Create household now takes the type. Drop the old signature so PostgREST
-- never has to choose between overloads.
drop function if exists public.cal_create_household(text, text);
create or replace function public.cal_create_household(p_name text, p_my_name text, p_type text default 'family')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := (select auth.uid()); v_id uuid;
begin
  if v_uid is null then raise exception 'Sign in first'; end if;
  if exists (select 1 from public.cal_people where user_id = v_uid) then raise exception 'You already belong to a calendar'; end if;
  if p_type not in ('couple', 'family', 'housemates') then raise exception 'Unknown calendar type'; end if;
  insert into public.cal_households(name, type) values (btrim(p_name), p_type) returning id into v_id;
  insert into public.cal_people(household_id, user_id, name, color, sort) values (v_id, v_uid, btrim(p_my_name), '#2f6fd0', 0);
  return v_id;
end $$;
revoke all on function public.cal_create_household(text, text, text) from public, anon;
grant execute on function public.cal_create_household(text, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Plan visibility and ownership
-- ---------------------------------------------------------------------------
alter table public.cal_events
  add column visibility text not null default 'shared'
  check (visibility in ('shared', 'busy', 'private'));

-- Existing rows keep owner_id null (= shared, editable by anyone in the
-- household). New rows default to the inserting user.
alter table public.cal_events add column owner_id uuid references auth.users(id) on delete set null;
alter table public.cal_events alter column owner_id set default auth.uid();
create index cal_events_owner_idx on public.cal_events (owner_id);

-- A busy or private plan must have an owner, otherwise nobody could edit it.
alter table public.cal_events
  add constraint cal_events_owner_for_hidden
  check (visibility = 'shared' or owner_id is not null);

-- Ownership can only be set on insert, or claimed on a legacy row with no
-- owner. It can never be moved to another user.
create or replace function cal_private.events_guard_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.owner_id is distinct from old.owner_id then
    if old.owner_id is not null then
      raise exception 'A plan cannot change owner';
    end if;
    if new.owner_id is distinct from (select auth.uid()) then
      raise exception 'A plan can only be claimed by the signed in user';
    end if;
  end if;
  return new;
end $$;
create trigger cal_events_guard_owner before update on public.cal_events
  for each row execute function cal_private.events_guard_owner();

-- Replace the single "all" policy with per command policies.
drop policy if exists cal_events_all on public.cal_events;

-- Read: my own rows, shared rows and legacy rows with no owner. Busy rows of
-- other members are NOT readable here (title and note stay hidden); they come
-- through cal_busy_events() below.
create policy cal_events_select on public.cal_events
  for select to authenticated
  using (
    household_id = (select cal_private.my_household())
    and (owner_id = (select auth.uid()) or owner_id is null or visibility = 'shared')
  );

-- Insert: into my household, as myself.
create policy cal_events_insert on public.cal_events
  for insert to authenticated
  with check (
    household_id = (select cal_private.my_household())
    and owner_id = (select auth.uid())
  );

-- Update and delete: owners always; anyone in the household for shared rows.
-- A non-owner cannot turn a shared row into busy or private (with check).
create policy cal_events_update on public.cal_events
  for update to authenticated
  using (
    household_id = (select cal_private.my_household())
    and (owner_id = (select auth.uid()) or visibility = 'shared')
  )
  with check (
    household_id = (select cal_private.my_household())
    and (owner_id = (select auth.uid()) or visibility = 'shared')
  );
create policy cal_events_delete on public.cal_events
  for delete to authenticated
  using (
    household_id = (select cal_private.my_household())
    and (owner_id = (select auth.uid()) or visibility = 'shared')
  );

-- Busy plans of other members, with no title or note, for a date range.
create or replace function public.cal_busy_events(p_from date, p_to date)
returns table (
  id uuid,
  household_id uuid,
  person_id uuid,
  date date,
  end_date date,
  start_time text,
  owner_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.household_id, e.person_id, e.date, e.end_date, e.start_time, e.owner_id
  from public.cal_events e
  where e.household_id = (select cal_private.my_household())
    and e.visibility = 'busy'
    and e.owner_id is distinct from (select auth.uid())
    and e.date <= p_to
    and coalesce(e.end_date, e.date) >= p_from
$$;
revoke all on function public.cal_busy_events(date, date) from public, anon;
grant execute on function public.cal_busy_events(date, date) to authenticated;
