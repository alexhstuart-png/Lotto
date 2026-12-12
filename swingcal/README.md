# SwingCal

The shared family calendar for shift and FIFO families. One calendar per
household, a roster per person, plans and notes that sync live between
partners, installable on a phone as an app.

Built with Vite, React and TypeScript on Supabase (auth, Postgres, realtime
broadcast), deployed to Netlify as a PWA.

## Local setup

Requirements: Node 22 or newer.

```bash
cd swingcal
npm install
cp .env.example .env     # then fill in the two values below
npm run dev              # http://localhost:5173
```

Scripts:

| Command          | What it does                              |
| ---------------- | ----------------------------------------- |
| `npm run dev`    | Dev server with hot reload                |
| `npm run build`  | Type check, then production build to dist |
| `npm run test`   | Vitest unit tests (dates and roster)      |
| `npm run lint`   | oxlint over src                           |
| `npm run preview`| Serve the production build locally        |

## Environment variables

Both are read at build time by Vite and are safe to expose in the browser.

| Variable                        | Where to find it                                    |
| ------------------------------- | --------------------------------------------------- |
| `VITE_SUPABASE_URL`             | Supabase > Project Settings > API > Project URL      |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase > Project Settings > API Keys > Publishable |
| `VITE_VAPID_PUBLIC_KEY`         | From `npx web-push generate-vapid-keys` (see below)  |

Never put the secret (service role) key anywhere in this project. On Netlify,
set the same two variables under Site configuration > Environment variables.

## Supabase Auth URL settings

Auth emails (confirmation and password reset) link back to the app, so
Supabase must know the deployed address. In the Supabase dashboard go to
Authentication > URL Configuration and set:

- **Site URL**: `https://YOUR-SITE.netlify.app` (or your custom domain)
- **Redirect URLs**, add each of:
  - `https://YOUR-SITE.netlify.app/**`
  - `https://YOUR-SITE.netlify.app/reset`
  - `http://localhost:5173/**` (for local development)
  - any Netlify deploy preview pattern you use, e.g. `https://*--YOUR-SITE.netlify.app/**`

The password reset link lands on `/reset`, where the app shows the "Set a new
password" form. Netlify serves `index.html` for that path through the SPA
redirect in `netlify.toml`.

Under Authentication > Providers > Email, decide whether "Confirm email" is on.
The app handles both: with confirmation on, sign up shows a "check your email"
message and the person signs in afterwards.

## Deploying to Netlify

1. New site from Git, pick this repository.
2. While SwingCal lives inside the Lotto repo, set **Base directory** to
   `swingcal`. The `netlify.toml` in that folder supplies the build command
   (`npm ci && npm run build`), publish directory (`dist`), the SPA fallback,
   and no-cache headers for the service worker.
3. Add the two environment variables above.
4. Deploy, then put the Netlify address into the Supabase Auth URL settings.

## Database

Everything SwingCal owns in Postgres starts with `cal_` so it can share a
project with other apps. The full schema, row level security and the two
onboarding RPCs are in `supabase/migrations/0001_init.sql`.

What it sets up:

- `cal_households` (name, invite code), `cal_people` (one row per family
  member, optionally linked to a login, with a roster JSON), `cal_events`
  (plans), `cal_day_notes`, `cal_month_notes`, `cal_shift_overrides`.
- `cal_private.my_household()` returns the household of the signed in user.
  The schema `cal_private` must not be exposed through the API.
- RLS: every row is visible and writable only inside your own household.
  `anon` has no access at all. Households are created only through the RPC.
- `cal_create_household(p_name, p_my_name)` and
  `cal_join_household(p_code, p_my_name)`: one household per login, at most
  six logins per household.

Roster JSON shape stored on `cal_people.roster`:

```json
{ "start": "2026-01-05", "on": 8, "off": 6, "mode": "alt", "split": 4 }
```

`mode` is `days`, `nights`, `alt` (swings alternate day and night, starting
with days) or `split` (the first `split` days of every swing are days, the
rest nights; `split` defaults to half the swing rounded up). The pattern
repeats forwards and backwards from `start`.

### Moving to a fresh Supabase project

1. Create the new project and note its URL and publishable key.
2. Apply the migration. Either paste `supabase/migrations/0001_init.sql` into
   the SQL editor and run it, or with the Supabase CLI:
   ```bash
   supabase link --project-ref NEW_REF
   supabase db push
   ```
3. In Project Settings > API, check that `cal_private` is **not** in the list of
   exposed schemas (only `public` needs to be).
4. Set the Auth URL settings described above on the new project.
5. Update `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` locally and on
   Netlify, and redeploy.

Existing households do not move automatically. If you need to carry data
across, export the six `cal_` tables from the old project and import them into
the new one in this order: households, people, events, day notes, month notes,
shift overrides. Logins live in `auth.users` and must be re-created, after
which `cal_people.user_id` can be updated to the new ids.

## How the app is put together

```
src/
  lib/dates.ts       pure date helpers, Monday-start grids, time parsing
  lib/roster.ts      roster maths and override resolution (tested)
  lib/gratitude.ts   local time in a zone, which summary is due, streaks, word counts (tested)
  lib/push.ts        Web Push permission and subscription in the browser
  lib/copy.ts        all audience wording keyed by household type
  lib/visibility.ts  what a viewer may see of a plan (tested)
  lib/countdown.ts   time left wording, shifts to go, next roster change (tested)
  lib/supabase.ts    the one Supabase client, built from .env
  lib/api.ts         every query and RPC in one place
  lib/types.ts       row types
  state/store.ts     one store for the household: load, refetch, optimistic writes, live sync
  state/toast.ts     toast queue
  components/        AuthScreen, Onboarding, MonthView, DaySheet, YearView, Settings, RosterEditor, Sheet, Toasts
  sw.ts              custom service worker: precache, offline shell, push notifications
  index.css          design tokens (light and dark) and all styling
supabase/
  migrations/        0001_init.sql, 0002_gratitude.sql, 0004_household_types.sql, 0005_countdowns.sql
  tests/             visibility_proof.sql (run in the SQL editor, rolls itself back)
  functions/         send-gratitude-reminders Edge Function
```

Live sync: after every successful write the client sends a broadcast ping on
the Realtime channel `cal-{household_id}`. Other clients in the household
refetch when they hear it. Clients also refetch when the tab becomes visible
and when the browser comes back online. Writes are optimistic; if one fails the
app shows a toast and refetches.

Data loading: the viewed year plus two months either side is held in memory
and refetched whenever the viewed year changes.

## Gratitude reminders (Web Push)

Each evening SwingCal asks "What are 2 things you were grateful for today?".
Entries live in `cal_gratitude`, per user settings in `cal_user_settings` and
browser push subscriptions in `cal_push_subscriptions`
(`supabase/migrations/0002_gratitude.sql`). Pushes are sent by the Edge
Function `send-gratitude-reminders`, which pg_cron calls every 5 minutes.

### 1. Apply the migration

Run `supabase/migrations/0002_gratitude.sql` in the SQL editor (or
`supabase db push`). It enables `pg_cron` and `pg_net` and schedules the job
`cal_gratitude_reminders` on `*/5 * * * *`. The job reads the function URL and
a shared secret from Vault, so set those once:

```sql
select vault.create_secret('https://YOUR_REF.supabase.co/functions/v1', 'cal_functions_url');
select vault.create_secret('PASTE_A_LONG_RANDOM_STRING', 'cal_cron_secret');
```

Generate the random string with `openssl rand -hex 32`.

### 2. Generate VAPID keys

```bash
npx web-push generate-vapid-keys
```

Put the public key in `.env` and in Netlify as `VITE_VAPID_PUBLIC_KEY`
(it is safe to expose). The private key goes only into function secrets.

### 3. Set the function secrets and deploy

```bash
supabase login
supabase link --project-ref YOUR_REF
supabase secrets set \
  VAPID_PUBLIC_KEY=... \
  VAPID_PRIVATE_KEY=... \
  VAPID_SUBJECT=mailto:you@yourdomain.com \
  CRON_SECRET=THE_SAME_RANDOM_STRING_AS_IN_VAULT
supabase functions deploy send-gratitude-reminders --no-verify-jwt
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to the function
automatically; the service role key never leaves Supabase.

Test it by hand:

```bash
curl -X POST https://YOUR_REF.supabase.co/functions/v1/send-gratitude-reminders \
  -H "Authorization: Bearer THE_SAME_RANDOM_STRING_AS_IN_VAULT"
```

It answers with `{"sent":n,"users":n,"removed":n}`.

### What the job does

Every 5 minutes, for every user with reminders on, in that user's own time
zone (saved from their device automatically):

- **Daily**: once the clock passes their reminder time, if they have no entry
  for today and have not been notified today, send "What are 2 things you were
  grateful for today?". Tapping it opens the app on today's entry.
- **Monthly**: on the 1st at the reminder time, if the previous month has
  entries, also send "Your month in gratitude is ready."
- Subscriptions that the push service reports as gone (404 or 410) are
  deleted. `last_notified_date` stops repeat sends within the same day.

If a notification is missed, the app shows a dismissible card at the top of
the calendar after the reminder time until the two things are written.

### iPhone

Web Push on iOS needs iOS 16.4 or newer and the app added to the Home Screen.
The Settings screen explains this when reminders are turned on in Safari.

## Household types and private plans

`cal_households.type` is `couple`, `family` or `housemates`
(`supabase/migrations/0004_household_types.sql`). It is chosen when a calendar
is started and can be changed in Settings. All audience wording lives in
`src/lib/copy.ts`, keyed by type; components never hardcode "partner",
"family" or "housemates".

Plans carry `visibility` (`shared`, `busy`, `private`) and `owner_id`:

- **shared**: everyone in the household sees and can edit it.
- **busy**: others see only "Busy", the date, time and whose it is. The title
  and note never leave the database: the `cal_events` select policy excludes
  other members' busy rows, and `cal_busy_events(from, to)` returns them with
  only id, household, person, dates, time and owner.
- **private**: only the owner can see it.

Plans created before this change have `owner_id` null and are treated as
shared and editable by anyone in the household. A busy or private plan always
has an owner, and ownership can never be moved to another user (trigger).

`supabase/tests/visibility_proof.sql` proves the rules in the database: run it
in the SQL editor after the migration. It creates two throwaway logins inside
a transaction, checks that the second member cannot read a private plan or
the title of a busy plan, cannot edit or delete them, and can edit but not
hide a shared one, then rolls everything back and prints
"visibility proof passed".

The **who's home** strip above the month grid shows the next 14 days for
every rostered person. It is on by default for housemates and off for couples
and families; each user can toggle it in Settings (`cal_user_settings.show_whos_home`).

## Countdowns

Any plan can be counted down to (`cal_events.countdown`,
`supabase/migrations/0005_countdowns.sql`). The toggle sits on the plan row,
the edit form and quick add. Past plans cannot be turned on; a countdown whose
date has passed simply drops off the strip and the flag is left alone.

The strip above the month grid shows upcoming countdowns soonest first:
title, person colour, time left ("Tomorrow", "9 days", "3 weeks 2 days",
"4 months 1 week"), the exact day count, and "N shifts to go" when the viewer
has a roster (day and night shifts between tomorrow and the day before, with
overrides, leave excluded). A multi day plan counts to its start and then says
"On now, day 2 of 5". Countdowns obey the plan's visibility, so a private
plan's countdown is only ever shown to its owner and a busy plan's reads
"Busy".

With a roster and `cal_user_settings.show_roster_countdown` on (default), the
first card is automatic: "Days off in N days" while on a swing, "Back to work
in N days" while off. Leave counts as off. The toggle is in Settings.

Countdown plans are fetched separately from the yearly window with no upper
date limit and merged into the store, so a countdown can be years away.
All counting uses local calendar dates, never timestamps
(`src/lib/countdown.ts`, tested).

## Before selling

- **Stripe subscriptions per household.** Add `cal_subscriptions` (household_id,
  stripe_customer_id, status, current_period_end), a Stripe Checkout and Customer
  Portal flow, and a webhook (Netlify function or Supabase Edge Function) that
  keeps the status current. Gate writes in RLS on an active status, keep reads
  open so a lapsed family can still see their calendar.
- **Custom SMTP for auth emails.** Supabase's built in sender is rate limited and
  lands in spam. Connect Resend, Postmark or similar under Authentication > SMTP
  and brand the confirmation and reset templates.
- **Privacy policy and terms.** Link them from the sign up screen and the
  Settings page, and add a delete account path (removing the login and the
  person's row, or the whole household when they are the last login).
- **Custom domain.** Point it at Netlify, enable HTTPS, then update the Supabase
  Site URL and Redirect URLs and the `start_url` in the PWA manifest if it ever
  changes from `/`.
- Also worth doing: Supabase Auth rate limits and captcha on sign up, a status
  or support email, and basic analytics on sign ups and active households.
