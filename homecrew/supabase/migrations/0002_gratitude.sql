-- SwingCal gratitude feature: daily entries, per user settings and Web Push
-- subscriptions. Only cal_ objects are touched. Apply after 0001_init.sql.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.cal_gratitude (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  household_id uuid not null references public.cal_households(id) on delete cascade,
  date         date not null,
  item1        text not null check (char_length(item1) >= 1 and char_length(item1) <= 280),
  item2        text not null check (char_length(item2) >= 1 and char_length(item2) <= 280),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (user_id, date)
);
create index cal_gratitude_household_date_idx on public.cal_gratitude (household_id, date);

create table public.cal_user_settings (
  user_id                 uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  reminders_on            boolean not null default true,
  reminder_time           text not null default '20:00' check (reminder_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  timezone                text not null default 'Australia/Perth' check (char_length(timezone) between 1 and 64),
  share_gratitude         boolean not null default false,
  last_notified_date      date,
  last_month_summary_seen text check (last_month_summary_seen is null or last_month_summary_seen ~ '^[0-9]{4}-[0-9]{2}$'),
  last_year_memory_seen   integer check (last_year_memory_seen is null or last_year_memory_seen between 2000 and 2200),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create table public.cal_push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint   text not null unique check (char_length(endpoint) between 1 and 2048),
  p256dh     text not null check (char_length(p256dh) between 1 and 512),
  auth       text not null check (char_length(auth) between 1 and 512),
  created_at timestamptz not null default now()
);
create index cal_push_subscriptions_user_idx on public.cal_push_subscriptions (user_id);

-- keep updated_at honest
create or replace function cal_private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger cal_gratitude_touch before update on public.cal_gratitude
  for each row execute function cal_private.touch_updated_at();
create trigger cal_user_settings_touch before update on public.cal_user_settings
  for each row execute function cal_private.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Helper: does this user share their gratitude with their household?
-- Security definer so the check works without exposing other users' settings.
-- ---------------------------------------------------------------------------
create or replace function cal_private.shares_gratitude(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select share_gratitude from public.cal_user_settings where user_id = p_user), false)
$$;
revoke all on function cal_private.shares_gratitude(uuid) from public;
grant execute on function cal_private.shares_gratitude(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.cal_gratitude          enable row level security;
alter table public.cal_user_settings      enable row level security;
alter table public.cal_push_subscriptions enable row level security;

revoke all on public.cal_gratitude, public.cal_user_settings, public.cal_push_subscriptions from anon;
grant select, insert, update, delete on
  public.cal_gratitude, public.cal_user_settings, public.cal_push_subscriptions
  to authenticated;

-- gratitude: my own rows in full, plus read only rows of household members who share
create policy cal_gratitude_select on public.cal_gratitude
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (
      household_id = (select cal_private.my_household())
      and cal_private.shares_gratitude(user_id)
    )
  );
create policy cal_gratitude_insert on public.cal_gratitude
  for insert to authenticated
  with check (user_id = (select auth.uid()) and household_id = (select cal_private.my_household()));
create policy cal_gratitude_update on public.cal_gratitude
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and household_id = (select cal_private.my_household()));
create policy cal_gratitude_delete on public.cal_gratitude
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- settings and push subscriptions: own rows only
create policy cal_user_settings_all on public.cal_user_settings
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy cal_push_subscriptions_all on public.cal_push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Reminder scheduling: pg_cron calls the send-gratitude-reminders Edge
-- Function every 5 minutes through pg_net. The function URL and the shared
-- secret are read from Vault so nothing sensitive sits in this file:
--
--   select vault.create_secret('https://YOUR_REF.supabase.co/functions/v1', 'cal_functions_url');
--   select vault.create_secret('a-long-random-string', 'cal_cron_secret');
--
-- Run those two lines once per project (see README) before the job first fires.
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'cal_gratitude_reminders',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'cal_functions_url') || '/send-gratitude-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cal_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
  $$
);
