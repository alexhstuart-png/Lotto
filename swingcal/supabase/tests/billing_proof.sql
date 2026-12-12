-- Proof that a lapsed household is read only and an active one can write.
-- Run in the SQL editor AFTER 0006_billing.sql. Runs inside one transaction
-- and rolls back, so nothing is left behind. A clean run ends with
-- "billing proof passed"; any broken rule raises an exception.

begin;

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values ('a0000000-0000-4000-8000-000000000011', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'lapsed@proof.test', '', now(), now(), now(), '{}', '{}');

-- A household whose trial ended a month ago and that never subscribed.
insert into public.cal_households (id, name, trial_ends_at) values ('b0000000-0000-4000-8000-000000000011', 'Lapsed house', now() - interval '30 days');
insert into public.cal_people (id, household_id, user_id, name) values ('c0000000-0000-4000-8000-000000000011', 'b0000000-0000-4000-8000-000000000011', 'a0000000-0000-4000-8000-000000000011', 'Member');
insert into public.cal_events (id, household_id, date, title, owner_id) values ('d0000000-0000-4000-8000-000000000011', 'b0000000-0000-4000-8000-000000000011', '2026-05-01', 'Old plan', 'a0000000-0000-4000-8000-000000000011');
insert into public.cal_day_notes (household_id, date, note) values ('b0000000-0000-4000-8000-000000000011', '2026-05-01', 'old note');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000011","role":"authenticated"}', true);

do $$
begin
  if not cal_private.household_active('b0000000-0000-4000-8000-000000000011') is false then
    raise exception 'FAIL: lapsed household reports active';
  end if;
  -- reads still work
  if (select count(*) from public.cal_households) <> 1 then raise exception 'FAIL: lapsed member cannot read the household'; end if;
  if (select count(*) from public.cal_events) <> 1 then raise exception 'FAIL: lapsed member cannot read plans'; end if;
  if (select count(*) from public.cal_day_notes) <> 1 then raise exception 'FAIL: lapsed member cannot read notes'; end if;
  -- writes are refused
  begin
    insert into public.cal_events (household_id, date, title) values ('b0000000-0000-4000-8000-000000000011', '2026-06-01', 'New plan');
    raise exception 'FAIL: lapsed member inserted a plan';
  exception when insufficient_privilege then null; end;
  update public.cal_events set title = 'Renamed' where id = 'd0000000-0000-4000-8000-000000000011';
  if found then raise exception 'FAIL: lapsed member updated a plan'; end if;
  delete from public.cal_events where id = 'd0000000-0000-4000-8000-000000000011';
  if found then raise exception 'FAIL: lapsed member deleted a plan'; end if;
  begin
    insert into public.cal_day_notes (household_id, date, note) values ('b0000000-0000-4000-8000-000000000011', '2026-06-02', 'x');
    raise exception 'FAIL: lapsed member inserted a day note';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.cal_people (household_id, name) values ('b0000000-0000-4000-8000-000000000011', 'Kid');
    raise exception 'FAIL: lapsed member added a person';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.cal_shift_overrides (person_id, household_id, date, shift) values ('c0000000-0000-4000-8000-000000000011', 'b0000000-0000-4000-8000-000000000011', '2026-06-01', 'L');
    raise exception 'FAIL: lapsed member set a shift override';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.cal_gratitude (household_id, date, item1, item2) values ('b0000000-0000-4000-8000-000000000011', '2026-06-01', 'a', 'b');
    raise exception 'FAIL: lapsed member wrote gratitude';
  exception when insufficient_privilege then null; end;
  -- billing columns cannot be touched by a client even on an active household
  begin
    update public.cal_households set trial_ends_at = now() + interval '1 year' where id = 'b0000000-0000-4000-8000-000000000011';
    raise exception 'FAIL: a member extended their own trial';
  exception when insufficient_privilege then null; end;
  begin
    update public.cal_households set subscription_status = 'active' where id = 'b0000000-0000-4000-8000-000000000011';
    raise exception 'FAIL: a member set their own subscription status';
  exception when insufficient_privilege then null; end;
  -- renaming is still allowed (column privilege granted, RLS passes)
  update public.cal_households set name = 'Lapsed house renamed' where id = 'b0000000-0000-4000-8000-000000000011';
  if not found then raise exception 'FAIL: member could not rename the calendar'; end if;
end $$;

-- Payment arrives: the webhook (service role) marks the household active.
reset role;
update public.cal_households set subscription_status = 'active', current_period_end = now() + interval '1 month' where id = 'b0000000-0000-4000-8000-000000000011';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
do $$
begin
  if not cal_private.household_active('b0000000-0000-4000-8000-000000000011') then raise exception 'FAIL: subscribed household reports inactive'; end if;
  insert into public.cal_events (household_id, date, title) values ('b0000000-0000-4000-8000-000000000011', '2026-06-01', 'New plan');
  update public.cal_events set title = 'Renamed' where id = 'd0000000-0000-4000-8000-000000000011';
  if not found then raise exception 'FAIL: active member could not update a plan'; end if;
  insert into public.cal_day_notes (household_id, date, note) values ('b0000000-0000-4000-8000-000000000011', '2026-06-02', 'x');
  delete from public.cal_events where id = 'd0000000-0000-4000-8000-000000000011';
  if not found then raise exception 'FAIL: active member could not delete a plan'; end if;
end $$;

-- Grace period: past_due within 7 days of the period end still writes; after that it locks.
reset role;
update public.cal_households set subscription_status = 'past_due', current_period_end = now() - interval '6 days' where id = 'b0000000-0000-4000-8000-000000000011';
do $$ begin
  if not cal_private.household_active('b0000000-0000-4000-8000-000000000011') then raise exception 'FAIL: past_due inside grace should be active'; end if;
end $$;
update public.cal_households set current_period_end = now() - interval '8 days' where id = 'b0000000-0000-4000-8000-000000000011';
do $$ begin
  if cal_private.household_active('b0000000-0000-4000-8000-000000000011') then raise exception 'FAIL: past_due after grace should be locked'; end if;
end $$;

select 'billing proof passed' as result;
rollback;
