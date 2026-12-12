-- SwingCal billing: one Stripe subscription per household, 14 day trial,
-- 7 day grace after a failed payment, read only when lapsed.
-- Apply after 0005_countdowns.sql. Only cal_ objects are touched.

-- ---------------------------------------------------------------------------
-- Household billing columns (written only by the Stripe webhook, never clients)
-- ---------------------------------------------------------------------------
alter table public.cal_households
  add column trial_ends_at          timestamptz not null default (now() + interval '14 days'),
  add column stripe_customer_id     text unique,
  add column stripe_subscription_id text,
  add column subscription_status    text
    check (subscription_status is null or subscription_status in
      ('trialing', 'active', 'past_due', 'canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'paused')),
  add column current_period_end     timestamptz,
  add column billing_owner          uuid references auth.users(id) on delete set null;

-- Existing households start a fresh 14 day trial today.
update public.cal_households set trial_ends_at = now() + interval '14 days';

-- Clients may only rename a calendar or change its type. Billing columns are
-- off limits at the column privilege level, on top of RLS.
revoke update on public.cal_households from authenticated;
grant update (name, type) on public.cal_households to authenticated;

-- ---------------------------------------------------------------------------
-- Is the household allowed to write? Trial, paid, or 7 day grace after a
-- failed payment.
-- ---------------------------------------------------------------------------
create or replace function cal_private.household_active(p_household uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select now() < h.trial_ends_at
        or h.subscription_status in ('active', 'trialing')
        or (h.subscription_status = 'past_due' and now() < h.current_period_end + interval '7 days')
    from public.cal_households h
    where h.id = p_household
  ), false)
$$;
revoke all on function cal_private.household_active(uuid) from public;
grant execute on function cal_private.household_active(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Processed Stripe events, for idempotent webhooks. Service role only.
-- ---------------------------------------------------------------------------
create table public.cal_stripe_events (
  id          text primary key,
  type        text not null,
  received_at timestamptz not null default now()
);
alter table public.cal_stripe_events enable row level security;
revoke all on public.cal_stripe_events from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Writes need an active household. Reads are unchanged everywhere.
-- ---------------------------------------------------------------------------

-- cal_events (per command policies from 0004)
drop policy if exists cal_events_insert on public.cal_events;
drop policy if exists cal_events_update on public.cal_events;
drop policy if exists cal_events_delete on public.cal_events;
create policy cal_events_insert on public.cal_events
  for insert to authenticated
  with check (
    household_id = (select cal_private.my_household())
    and owner_id = (select auth.uid())
    and cal_private.household_active(household_id)
  );
create policy cal_events_update on public.cal_events
  for update to authenticated
  using (
    household_id = (select cal_private.my_household())
    and (owner_id = (select auth.uid()) or visibility = 'shared')
    and cal_private.household_active(household_id)
  )
  with check (
    household_id = (select cal_private.my_household())
    and (owner_id = (select auth.uid()) or visibility = 'shared')
    and cal_private.household_active(household_id)
  );
create policy cal_events_delete on public.cal_events
  for delete to authenticated
  using (
    household_id = (select cal_private.my_household())
    and (owner_id = (select auth.uid()) or visibility = 'shared')
    and cal_private.household_active(household_id)
  );

-- cal_people
drop policy if exists cal_people_insert on public.cal_people;
drop policy if exists cal_people_update on public.cal_people;
drop policy if exists cal_people_delete on public.cal_people;
create policy cal_people_insert on public.cal_people
  for insert to authenticated
  with check (
    household_id = (select cal_private.my_household())
    and user_id is null
    and cal_private.household_active(household_id)
  );
create policy cal_people_update on public.cal_people
  for update to authenticated
  using (household_id = (select cal_private.my_household()) and cal_private.household_active(household_id))
  with check (
    household_id = (select cal_private.my_household())
    and (user_id is null or user_id = (select auth.uid()))
    and cal_private.household_active(household_id)
  );
create policy cal_people_delete on public.cal_people
  for delete to authenticated
  using (
    household_id = (select cal_private.my_household())
    and user_id is null
    and cal_private.household_active(household_id)
  );

-- cal_day_notes, cal_month_notes, cal_shift_overrides: split "all" into
-- select (unchanged) plus guarded writes.
drop policy if exists cal_day_notes_all on public.cal_day_notes;
create policy cal_day_notes_select on public.cal_day_notes
  for select to authenticated
  using (household_id = (select cal_private.my_household()));
create policy cal_day_notes_insert on public.cal_day_notes
  for insert to authenticated
  with check (household_id = (select cal_private.my_household()) and cal_private.household_active(household_id));
create policy cal_day_notes_update on public.cal_day_notes
  for update to authenticated
  using (household_id = (select cal_private.my_household()) and cal_private.household_active(household_id))
  with check (household_id = (select cal_private.my_household()) and cal_private.household_active(household_id));
create policy cal_day_notes_delete on public.cal_day_notes
  for delete to authenticated
  using (household_id = (select cal_private.my_household()) and cal_private.household_active(household_id));

drop policy if exists cal_month_notes_all on public.cal_month_notes;
create policy cal_month_notes_select on public.cal_month_notes
  for select to authenticated
  using (household_id = (select cal_private.my_household()));
create policy cal_month_notes_insert on public.cal_month_notes
  for insert to authenticated
  with check (household_id = (select cal_private.my_household()) and cal_private.household_active(household_id));
create policy cal_month_notes_update on public.cal_month_notes
  for update to authenticated
  using (household_id = (select cal_private.my_household()) and cal_private.household_active(household_id))
  with check (household_id = (select cal_private.my_household()) and cal_private.household_active(household_id));
create policy cal_month_notes_delete on public.cal_month_notes
  for delete to authenticated
  using (household_id = (select cal_private.my_household()) and cal_private.household_active(household_id));

drop policy if exists cal_shift_overrides_all on public.cal_shift_overrides;
create policy cal_shift_overrides_select on public.cal_shift_overrides
  for select to authenticated
  using (household_id = (select cal_private.my_household()));
create policy cal_shift_overrides_insert on public.cal_shift_overrides
  for insert to authenticated
  with check (household_id = (select cal_private.my_household()) and cal_private.household_active(household_id));
create policy cal_shift_overrides_update on public.cal_shift_overrides
  for update to authenticated
  using (household_id = (select cal_private.my_household()) and cal_private.household_active(household_id))
  with check (household_id = (select cal_private.my_household()) and cal_private.household_active(household_id));
create policy cal_shift_overrides_delete on public.cal_shift_overrides
  for delete to authenticated
  using (household_id = (select cal_private.my_household()) and cal_private.household_active(household_id));

-- cal_gratitude (per command policies from 0002)
drop policy if exists cal_gratitude_insert on public.cal_gratitude;
drop policy if exists cal_gratitude_update on public.cal_gratitude;
drop policy if exists cal_gratitude_delete on public.cal_gratitude;
create policy cal_gratitude_insert on public.cal_gratitude
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and household_id = (select cal_private.my_household())
    and cal_private.household_active(household_id)
  );
create policy cal_gratitude_update on public.cal_gratitude
  for update to authenticated
  using (user_id = (select auth.uid()) and cal_private.household_active(household_id))
  with check (
    user_id = (select auth.uid())
    and household_id = (select cal_private.my_household())
    and cal_private.household_active(household_id)
  );
create policy cal_gratitude_delete on public.cal_gratitude
  for delete to authenticated
  using (user_id = (select auth.uid()) and cal_private.household_active(household_id));

-- cal_user_settings and cal_push_subscriptions are per user, not household
-- content, and stay writable so a lapsed member can still turn reminders off.
