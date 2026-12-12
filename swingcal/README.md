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
  lib/supabase.ts    the one Supabase client, built from .env
  lib/api.ts         every query and RPC in one place
  lib/types.ts       row types
  state/store.ts     one store for the household: load, refetch, optimistic writes, live sync
  state/toast.ts     toast queue
  components/        AuthScreen, Onboarding, MonthView, DaySheet, YearView, Settings, RosterEditor, Sheet, Toasts
  index.css          design tokens (light and dark) and all styling
```

Live sync: after every successful write the client sends a broadcast ping on
the Realtime channel `cal-{household_id}`. Other clients in the household
refetch when they hear it. Clients also refetch when the tab becomes visible
and when the browser comes back online. Writes are optimistic; if one fails the
app shows a toast and refetches.

Data loading: the viewed year plus two months either side is held in memory
and refetched whenever the viewed year changes.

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
