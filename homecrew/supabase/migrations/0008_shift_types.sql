-- HomeCrew: household shift types.
-- A household can rename, recolour and switch off its shift types, and a
-- fifth type "Event" joins Day, Night, Off and Leave. Only cal_ objects are
-- touched. Apply after 0007_event_end_time.sql.

-- Labels, colours and on/off per type. Null means the defaults.
alter table public.cal_households
  add column shift_types jsonb;

-- Members may change it, like the name and type (column level grant).
grant update (shift_types) on public.cal_households to authenticated;

-- Allow the new E (event) shift on stored days.
alter table public.cal_shift_overrides
  drop constraint cal_shift_overrides_shift_check;
alter table public.cal_shift_overrides
  add constraint cal_shift_overrides_shift_check check (shift in ('D', 'N', 'O', 'L', 'E'));
