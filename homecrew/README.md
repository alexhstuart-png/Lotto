# ShiftIntel HomeCrew

HomeCrew, by ShiftIntel: the home calendar built around your roster. One
calendar per household, a roster per person, plans and notes that sync live
between everyone at home, installable on a phone as an app.

Naming lives in `src/lib/brand.ts` (everyday name HomeCrew, full name
ShiftIntel HomeCrew, byline "by ShiftIntel"). The database keeps its `cal_`
prefix and a couple of browser storage keys keep their original internal
names; see "Legacy internal keys" below.

Built with Vite, React and TypeScript on Supabase (auth, Postgres, realtime
broadcast), deployed to Netlify as a PWA.

## Local setup

Requirements: Node 22 or newer.

```bash
cd homecrew
npm install
cp .env.example .env     # then fill in the values below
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

All are read at build time by Vite and are safe to expose in the browser.

| Variable                        | Where to find it                                    |
| ------------------------------- | --------------------------------------------------- |
| `VITE_APP_URL`                  | The public address of the app, no trailing slash, e.g. `https://homecrew.shiftintel.example`. Drives auth redirects, the manifest `start_url` and `scope`, the canonical link and share links. Leave empty for localhost. |
| `VITE_SUPABASE_URL`             | Supabase > Project Settings > API > Project URL      |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase > Project Settings > API Keys > Publishable |
| `VITE_VAPID_PUBLIC_KEY`         | From `npx web-push generate-vapid-keys` (see below)  |
| `VITE_PRICE_MONTHLY`            | Display price for the Subscribe screen, e.g. `'$4.99'` (quote it so the `$` is kept) |
| `VITE_PRICE_YEARLY`             | Display price for the yearly plan, e.g. `'$39'`      |

Never put the secret (service role) key or any Stripe secret anywhere in this
project. On Netlify, set the same variables under Site configuration >
Environment variables.

## Supabase Auth URL settings

Auth emails (confirmation and password reset) link back to the app at
`VITE_APP_URL`, so Supabase must know that address. HomeCrew is served from
its own subdomain of the ShiftIntel domain (for example
`https://homecrew.shiftintel.example`), never from a path under the main
site. In the Supabase dashboard go to Authentication > URL Configuration and
set:

- **Site URL**: the HomeCrew subdomain, exactly as in `VITE_APP_URL`
- **Redirect URLs**, add each of:
  - `https://homecrew.YOUR-DOMAIN/**`
  - `https://homecrew.YOUR-DOMAIN/reset`
  - `https://YOUR-SITE.netlify.app/**` while the Netlify address is still in use
  - `http://localhost:5173/**` (for local development)
  - any Netlify deploy preview pattern you use, e.g. `https://*--YOUR-SITE.netlify.app/**`

When the address changes, update all three together: `VITE_APP_URL` on
Netlify, the Supabase Site URL and redirect list, and the Stripe `APP_URL`
function secret (see Subscriptions), then redeploy so the manifest picks up
the new `start_url`.

The password reset link lands on `/reset`, where the app shows the "Set a new
password" form. Netlify serves `index.html` for that path through the SPA
redirect in `netlify.toml`.

Under Authentication > Providers > Email, decide whether "Confirm email" is on.
The app handles both: with confirmation on, sign up shows a "check your email"
message and the person signs in afterwards.

## Deploying to Netlify

1. New site from Git, pick this repository.
2. While HomeCrew lives inside the Lotto repo, set **Base directory** to
   `homecrew`. The `netlify.toml` in that folder supplies the build command
   (`npm ci && npm run build`), publish directory (`dist`), the SPA fallback,
   and no-cache headers for the service worker.
3. Add the environment variables above, with `VITE_APP_URL` set to the final
   subdomain.
4. Deploy, then put the address into the Supabase Auth URL settings.

### Custom subdomain on Netlify

1. Site configuration > Domain management > Add a domain: enter
   `homecrew.YOUR-DOMAIN`.
2. At your DNS provider add a CNAME record for `homecrew` pointing at
   `YOUR-SITE.netlify.app` (Netlify shows the exact target). If the main
   ShiftIntel domain is on Netlify DNS, add the record there instead.
3. Wait for the certificate (Domain management > HTTPS, "Verify DNS
   configuration", then "Provision certificate").
4. Set the subdomain as the **primary domain** so the Netlify address
   redirects to it.
5. Set `VITE_APP_URL=https://homecrew.YOUR-DOMAIN` in the Netlify environment
   variables, redeploy, and update the Supabase and Stripe settings above.

## Database

Everything HomeCrew owns in Postgres starts with `cal_` so it can share a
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
  migrations/        0001_init.sql, 0002_gratitude.sql, 0004_household_types.sql, 0005_countdowns.sql,
                     0006_billing.sql, 0007_event_end_time.sql, 0008_shift_types.sql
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

Each evening HomeCrew asks "What are 2 things you were grateful for today?".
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

## Manual shifts (no fixed pattern)

Contractors and casuals pick "No fixed pattern, I'll pick my days" in the
roster editor. That stores `{"mode":"manual"}` in `cal_people.roster` (no
migration, no new table). A manual person counts as rostered everywhere:
month tags, day sheet, year view, who's home, shifts to go and the automatic
days off countdown. Their shifts are the rows in `cal_shift_overrides`, which
the app calls "shifts" for them; the pattern never contributes.

**Fill in shifts** above the month grid opens paint mode (choose whose shifts
first when more than one person has a roster). A bar pinned above the tabs
holds the brush (Day, Night, Leave, Off, Clear), a running count, Undo,
Repeat last week, Clear this month and Done. Tap a day to apply the brush;
tap again with the same brush to clear it. Press and drag to paint a run with
mouse or touch (the grid turns off touch scrolling while painting, the rest of
the page still scrolls). Each day cell is a button, so Enter or Space paints
it from the keyboard. Previous and next month keep paint mode open.

For a manual person Off and Clear both remove the row. For a pattern person
Off stores an Off override and Clear removes the override so the pattern
shows again (`src/lib/paint.ts`, tested).

Changes show instantly and are written in batches: about 600 ms after the last
change, one upsert for the sets and one delete per person for the clears, then
a single broadcast. Batches also go out on Done, on month change and when the
page is hidden. A failed batch toasts, refetches and leaves paint mode open.
Undo reverses the last tap or drag until Done.

After someone picks "No fixed pattern" the app jumps to the current month in
paint mode. A manual person with no shifts in the viewed month gets a
"No shifts added for this month yet" prompt above the grid.

## Plan times

A plan can carry a start and an end time (`cal_events.end_time`,
`supabase/migrations/0007_event_end_time.sql`, applied after 0006):

- Quick add has Starts and Ends time boxes. A time typed in the text fills
  them: "Dinner 6pm", "Training 7.30am-2.30pm", "Swim 9-11am", "Shift 6pm to
  2am" (`parseTimesFromText` in `src/lib/dates.ts`, tested). A box that has
  been edited wins over the text. An end at or before the start means the
  plan runs overnight, so it gets the next day as its end date.
- The edit form has Starts, Ends and Ends on (for trips and leave).
- `src/lib/duration.ts` holds the span helpers: `endTimeInvalid`,
  `describeSpan`, `describeTimes` and `durationLabel` ("8h", "1h 30m",
  "3 days").

Every day sheet row shows its span ("6pm to 8pm") and how long it runs at
the right edge, every agenda row carries a time line
("7:30am to 2:30pm", "6pm" or "All day") above its title, and a
plan over several days draws as one band in its person's colour across the
month grid. The database checks that an end time has a start time and, on a
single day, comes after it. Busy plans of other members include the end time.

## Day sheet

A tap on a day opens the day as a list, one row each: every person's
shift (tag, name, Day or Night or Off, and whether it came from the roster
or was changed by hand), every plan (person dot, title, span and who, with
the length at the right), and the day note. Nothing on the sheet is
editable until a row is tapped: a shift row drops down its chooser, a plan
row turns into the edit form (which also holds Delete and the countdown
switch), and the note row drops down its text box. "Add a plan" at the
bottom opens the quick add form, which closes again after the plan is
saved. Plans another person marked busy only have no chevron and do not
open (`src/components/DaySheet.tsx`).

## Week view

A Week tab sits between Month and Year: the week as a calendar, three
square boxes across (Monday to Wednesday, Thursday to Saturday) and Sunday
on a row of its own. Each
box is a taller version of a month cell: the date and weekday, everyone's
shift tag, every plan as a chip with its time first (two lines allowed),
and the day note, tinted by the first shift and ringed on today. Previous,
next and "This week" move the week; a tap opens the day sheet. The week
loads the year its Monday falls in (`src/components/WeekView.tsx`; the
Monday and label helpers in `src/lib/week.ts` are tested).

## Appearance

The calendar is light on every phone unless Settings says otherwise. The
Appearance card offers Light (default), Dark and "Match phone"; the choice
is kept on the device (`homecrew.theme` in localStorage), set on `<html>`
as `data-theme` before the first paint by a short script in `index.html`,
and the colour tokens in `src/index.css` follow it. `src/lib/theme.ts` holds
the read, save and apply helpers and is tested.

## Shift types

Each household can tailor its shift types (`cal_households.shift_types`
jsonb, `supabase/migrations/0008_shift_types.sql`, applied after 0007;
`src/lib/shiftTypes.ts`, tested). There are five codes stored on
`cal_shift_overrides.shift`: D day, N night, O off, L leave and E event, the
last one for training, courses and one offs. Settings has a "Shift types"
card where each can be renamed (up to 16 characters), given a colour (a
palette or any colour) or switched off. Day, Night and Off cannot be
switched off because repeating rosters produce them.

The stored value holds only what differs from the defaults
(`compactShiftTypes`); null means the defaults. `normaliseShiftTypes` fills
in anything missing or malformed, so an old or hand edited value never
breaks the app. The colours reach the CSS as `--shift-d` to `--shift-e` and
matching `--shift-*-ink` variables set on the app shell (`shiftCssVars`),
and day cells take a wash of the colour with `color-mix`. Tags show the
first letter of the label. A switched off type is no longer offered when
choosing a shift or painting, but days that already hold it still show it.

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

## Subscriptions (Stripe)

One subscription per household, 14 day free trial, 7 day grace after a failed
payment, then read only. Everything is built and tested in Stripe **test mode**
first; the go live checklist is at the end.

### Complimentary households

A household you run yourself never needs to pay. Set
`subscription_status = 'complimentary'` on its `cal_households` row by hand
(`supabase/migrations/0009_complimentary.sql` adds the status to the check
and to `cal_private.household_active()`). It counts as active for good: no
trial banner, never read only, and the Subscription card in Settings says
"Included" with no Subscribe button. Stripe never writes this status, and the
webhook only touches households it knows by customer id, so the row is left
alone.

### How it works

- `supabase/migrations/0006_billing.sql` adds the billing columns to
  `cal_households` (`trial_ends_at`, `stripe_customer_id`,
  `stripe_subscription_id`, `subscription_status`, `current_period_end`,
  `billing_owner`) and `cal_stripe_events` (processed webhook ids). Existing
  households get a fresh 14 day trial. Clients can only update `name` and
  `type` on a household (column privileges), so nobody can extend their own
  trial from the browser.
- `cal_private.household_active(id)` is true during the trial, while the
  subscription is `active` or `trialing`, or while `past_due` within 7 days of
  `current_period_end`. Every insert, update and delete policy on
  `cal_events`, `cal_day_notes`, `cal_month_notes`, `cal_shift_overrides`,
  `cal_people` and `cal_gratitude` requires it. Reads are untouched, so a
  lapsed household still sees everything. Per user settings and push
  subscriptions stay writable so reminders can be turned off.
- `supabase/tests/billing_proof.sql` proves it: run it in the SQL editor after
  the migration. It creates a lapsed household inside a transaction, checks
  reads work and every write is refused (including the billing columns),
  flips it to active as the service role, checks writes work, checks the grace
  boundary, prints `billing proof passed` and rolls back.
- Edge Functions (Deno, `supabase/functions/`):
  - `create-checkout-session`: any member, `{ plan: 'monthly' | 'yearly' }`.
    Creates or reuses the Stripe customer, opens Checkout in subscription
    mode with the household id as `client_reference_id` and in the
    subscription metadata, and refuses if the household already has a
    subscription. Returns the Checkout URL.
  - `create-portal-session`: billing owner only. Returns a Customer Portal URL.
  - `stripe-webhook`: verifies the signature with `STRIPE_WEBHOOK_SECRET`,
    records the event id in `cal_stripe_events` (duplicates are acknowledged
    and skipped), then updates the household with the service role. Handles
    `checkout.session.completed`, `customer.subscription.created`,
    `customer.subscription.updated`, `customer.subscription.deleted` and
    `invoice.payment_failed`. Nothing from the browser is trusted; the
    household is matched by the metadata set at checkout.
- The app mirrors the rule in `src/lib/billing.ts` (`accessState`, tested)
  to show the trial banner ("Free trial, N days left"), the failed payment
  banner, and the read only state where every write control is disabled with
  the reason "Subscribe to keep adding to your calendar". The Subscribe screen
  offers monthly or yearly; after Checkout the app returns to
  `/?billing=success` and polls the household for up to 20 seconds while the
  webhook lands. Settings > Subscription shows status, renewal date, who
  pays, and "Manage subscription" for the billing owner.
- No card data ever touches the app or the database. Checkout and the portal
  are Stripe hosted pages.

### 1. Stripe test mode setup

1. In the Stripe Dashboard switch to **Test mode** (toggle at the top right).
2. Products > Add product: "ShiftIntel HomeCrew". Add two recurring prices,
   monthly and yearly. Copy both price ids (`price_...`).
   Under Settings > Business > Public details set the statement descriptor
   to `SHIFTINTEL HOMECREW` (22 characters max) so card statements make sense.
3. Settings > Billing > Customer portal: turn it on, allow customers to update
   payment methods and cancel. Save.
4. Developers > API keys: copy the **test** secret key (`sk_test_...`).

### 2. Apply the migration and the proof

Run `supabase/migrations/0006_billing.sql` in the SQL editor (after 0005),
then `supabase/tests/billing_proof.sql`. It must end with `billing proof passed`.

### 3. Secrets and deploy

```bash
supabase secrets set \
  STRIPE_SECRET_KEY=sk_test_... \
  STRIPE_PRICE_MONTHLY=price_... \
  STRIPE_PRICE_YEARLY=price_... \
  APP_URL=https://your-site.netlify.app

supabase functions deploy create-checkout-session
supabase functions deploy create-portal-session
supabase functions deploy stripe-webhook --no-verify-jwt
```

`APP_URL` is where Checkout sends people back and the only origin the
functions answer CORS for. It must match `VITE_APP_URL` exactly (the HomeCrew
subdomain). For local testing set it to your dev URL.

### 4. Webhook

In Stripe: Developers > Webhooks > Add endpoint, URL
`https://<project-ref>.supabase.co/functions/v1/stripe-webhook`, events
`checkout.session.completed`, `customer.subscription.created`,
`customer.subscription.updated`, `customer.subscription.deleted`,
`invoice.payment_failed`. Copy the signing secret (`whsec_...`) and:

```bash
supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_...
```

To test locally with the Stripe CLI instead:

```bash
stripe login
stripe listen --forward-to https://<project-ref>.supabase.co/functions/v1/stripe-webhook
# use the whsec_ it prints as STRIPE_WEBHOOK_SECRET while testing
stripe trigger checkout.session.completed
stripe trigger invoice.payment_failed
```

### 5. Test cards

On the Checkout page in test mode, any future expiry and any CVC:

| Card                  | Result                                   |
| --------------------- | ---------------------------------------- |
| `4242 4242 4242 4242` | Succeeds                                 |
| `4000 0000 0000 3220` | 3D Secure challenge, then succeeds       |
| `4000 0000 0000 9995` | Declined (insufficient funds)            |
| `4000 0000 0000 0341` | Attaches, then the first payment fails (puts the subscription in `past_due`) |

Set `VITE_PRICE_MONTHLY` and `VITE_PRICE_YEARLY` in `.env` and on Netlify to
the prices you created, so the Subscribe screen matches Stripe.

Things to try: subscribe from a trial household and watch the banner go away;
in the Dashboard cancel the subscription and watch the app go read only after
a refresh; use the `0341` card to land in `past_due` and see "Payment failed,
update your card"; open the portal as the billing owner and as another member.

### Go live checklist

- [ ] Switch the Dashboard to live mode and recreate the product and both
      prices. Update `STRIPE_PRICE_MONTHLY` / `STRIPE_PRICE_YEARLY`.
- [ ] Replace `STRIPE_SECRET_KEY` with the live `sk_live_...` key.
- [ ] Add a live webhook endpoint with the same five events and set the live
      `STRIPE_WEBHOOK_SECRET`.
- [ ] Set `APP_URL` to the real domain, and `VITE_PRICE_*` to the live prices.
- [ ] Turn on the live Customer Portal with the same settings.
- [ ] Fill in Stripe's business details, statement descriptor and support
      email, and tax settings if you charge GST.
- [ ] Run `billing_proof.sql` once more against production.
- [ ] Keep test mode around for the Stripe CLI; never put a live key in `.env`.

## Legacy internal keys

Two browser storage keys keep the original internal name so that state saved
before the rename still works. They are never shown to anyone and must not
change:

- `swingcal.visibility` in localStorage (`src/lib/visibility.ts`), the last
  visibility choice for new plans.
- `swingcal.gratitude.dismissed.<date>` in sessionStorage
  (`src/components/GratitudeCard.tsx`), the "Not now" dismissal.

The service worker's caches are now named `homecrew-*-v2`; on activation it
deletes any other cache on the origin, so people who installed the app under
the old name pick up the new build cleanly. The Supabase auth storage key and
the realtime channel name never contained the product name.

## Before selling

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
