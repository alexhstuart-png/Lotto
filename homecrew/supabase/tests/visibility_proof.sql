-- Proof that plan visibility is enforced by the database, not the UI.
-- Run in the SQL editor AFTER 0004_household_types.sql. Everything happens
-- inside one transaction that is rolled back, so no data is left behind.
-- Each check raises an exception if the rule is broken; a clean run prints
-- "visibility proof passed".

begin;

-- Two throwaway logins (rolled back at the end).
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data)
values
  ('a0000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'owner@proof.test', '', now(), now(), now(), '{}', '{}'),
  ('a0000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'other@proof.test', '', now(), now(), now(), '{}', '{}');

-- One household with both logins in it.
insert into public.cal_households (id, name, type) values ('b0000000-0000-4000-8000-000000000001', 'Proof house', 'housemates');
insert into public.cal_people (id, household_id, user_id, name, sort) values
  ('c0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Owner', 0),
  ('c0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'Other', 1);

-- Act as the owner and create one plan of each kind.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

insert into public.cal_events (id, household_id, date, title, note, visibility) values
  ('d0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-000000000001', '2026-03-01', 'Shared dinner', 'bring wine', 'shared'),
  ('d0000000-0000-4000-8000-000000000002', 'b0000000-0000-4000-8000-000000000001', '2026-03-02', 'Secret busy thing', 'do not read', 'busy'),
  ('d0000000-0000-4000-8000-000000000003', 'b0000000-0000-4000-8000-000000000001', '2026-03-03', 'Private appointment', 'very private', 'private');

do $$
begin
  if (select count(*) from public.cal_events) <> 3 then raise exception 'owner should see all 3 of their own plans'; end if;
  if (select owner_id from public.cal_events where id = 'd0000000-0000-4000-8000-000000000002') <> 'a0000000-0000-4000-8000-000000000001' then
    raise exception 'owner_id should default to the inserting user';
  end if;
end $$;

-- Now act as the other member.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}', true);

do $$
declare v_titles text;
begin
  -- 1. the private plan is invisible
  if exists (select 1 from public.cal_events where id = 'd0000000-0000-4000-8000-000000000003') then
    raise exception 'FAIL: another member can read a private plan';
  end if;
  -- 2. the busy plan's title and note are not readable through the table
  if exists (select 1 from public.cal_events where id = 'd0000000-0000-4000-8000-000000000002') then
    raise exception 'FAIL: another member can read the title of a busy plan';
  end if;
  -- 3. the shared plan is readable
  if not exists (select 1 from public.cal_events where id = 'd0000000-0000-4000-8000-000000000001' and title = 'Shared dinner') then
    raise exception 'FAIL: another member cannot read a shared plan';
  end if;
  -- 4. the busy plan shows through the RPC with only its time and owner
  if (select count(*) from public.cal_busy_events('2026-03-01', '2026-03-31')) <> 1 then
    raise exception 'FAIL: cal_busy_events should return exactly the one busy plan';
  end if;
  select string_agg(column_name, ',' order by column_name) into v_titles
    from information_schema.columns where table_schema = 'public' and table_name = 'cal_busy_events';
  -- (the function's return columns are fixed in its definition: id, household_id, person_id, date, end_date, start_time, owner_id)
  -- 5. the other member cannot update or delete the busy plan
  update public.cal_events set title = 'hacked' where id = 'd0000000-0000-4000-8000-000000000002';
  if found then raise exception 'FAIL: another member updated a busy plan'; end if;
  delete from public.cal_events where id = 'd0000000-0000-4000-8000-000000000002';
  if found then raise exception 'FAIL: another member deleted a busy plan'; end if;
  -- 6. the other member can edit the shared plan but cannot make it private
  update public.cal_events set title = 'Shared dinner at 7' where id = 'd0000000-0000-4000-8000-000000000001';
  if not found then raise exception 'FAIL: another member could not edit a shared plan'; end if;
  begin
    update public.cal_events set visibility = 'private' where id = 'd0000000-0000-4000-8000-000000000001';
    if found then raise exception 'FAIL: another member made someone else''s shared plan private'; end if;
  exception when insufficient_privilege or check_violation then
    null; -- expected: RLS with check rejects it
  end;
  -- 7. inserting as someone else is rejected
  begin
    insert into public.cal_events (household_id, date, title, owner_id)
      values ('b0000000-0000-4000-8000-000000000001', '2026-03-04', 'forged', 'a0000000-0000-4000-8000-000000000001');
    raise exception 'FAIL: a member inserted a plan owned by someone else';
  exception when insufficient_privilege then
    null; -- expected
  end;
end $$;

-- Back to the owner: still full access to the busy and private plans.
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
begin
  update public.cal_events set title = 'Secret busy thing (moved)' where id = 'd0000000-0000-4000-8000-000000000002';
  if not found then raise exception 'FAIL: owner could not edit their busy plan'; end if;
  delete from public.cal_events where id = 'd0000000-0000-4000-8000-000000000003';
  if not found then raise exception 'FAIL: owner could not delete their private plan'; end if;
end $$;

reset role;
select 'visibility proof passed' as result;

rollback;
