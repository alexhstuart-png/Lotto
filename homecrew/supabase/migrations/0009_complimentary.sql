-- HomeCrew: complimentary households.
-- A household the owners run themselves never needs a subscription. The
-- status 'complimentary' counts as active for good: no trial banner, never
-- read only, no Stripe involvement. Set it by hand in SQL; the webhook
-- never writes it. Only cal_ objects are touched. Apply after 0008.

alter table public.cal_households
  drop constraint cal_households_subscription_status_check;
alter table public.cal_households
  add constraint cal_households_subscription_status_check
    check (subscription_status is null or subscription_status in
      ('trialing', 'active', 'past_due', 'canceled', 'unpaid', 'incomplete', 'incomplete_expired', 'paused', 'complimentary'));

create or replace function cal_private.household_active(p_household uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select now() < h.trial_ends_at
        or h.subscription_status in ('active', 'trialing', 'complimentary')
        or (h.subscription_status = 'past_due' and now() < h.current_period_end + interval '7 days')
    from public.cal_households h
    where h.id = p_household
  ), false)
$$;
revoke all on function cal_private.household_active(uuid) from public;
grant execute on function cal_private.household_active(uuid) to authenticated;

-- To mark a household: update public.cal_households set subscription_status = 'complimentary' where id = '<household id>';
