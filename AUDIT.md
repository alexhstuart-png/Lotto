# Overhaul audit (Phase 1, read only)

Date: 19 Dec 2026. Branch: `overhaul`. Nothing in the app, Supabase or Netlify was changed.
The only change outside this file: this session's cloud environment was allowed to reach
`work-lotto-syndicate.netlify.app` so Lighthouse could run against the live site.

## 1. Codebase map

| Layer | What is there |
|---|---|
| Frontend | Vanilla HTML/CSS/JS, no framework, no build step. `public/index.html` (1.2 KB), `public/css/styles.css` (20 KB, 5.2 KB gz), `public/js/app.js` (90 KB, 24.6 KB gz, 1794 lines, one file). Hash router with 8 views: login, set-password, home, ticket, history, account, mine (admin personal tracker), admin. Google Fonts (Anton, Barlow) loaded from fonts.googleapis.com. |
| React? | No. The app is not on React at all, so Astryx does not apply. |
| Backend | One catch-all Netlify Function `netlify/functions/api.mjs` (1069 lines, 29 routes) plus `reminders-cron.mjs`. Node 24 runtime, bundled with esbuild to 1.26 MB (api) and 663 KB (cron). Functions run in **us-east-2 (Ohio)**. |
| Lib | `lib/*.mjs`: auth (HS256 JWT cookie, 30 day), db (supabase-js, `TABLE_PREFIX`), ledger, matching, results-pipeline, email (Resend via fetch), reminders, invites, shares, validate, winnings-estimate, ticket-scan (Claude vision via Netlify AI Gateway), saturday/setforlife/ozlotto (personal tracker games). |
| Database | **Live data is in Supabase project `dviladwskeytkoulfhnb` ("ShiftIntel Staging", Tokyo ap-northeast-1)** under prefix `lotto_` (12 tables, 41 tables of another app alongside). The project named `work-lotto-syndicate` (Sydney, ap-southeast-2) exists but is **empty**. Access is the anon key + `x-app-secret` header gateway (migration 003), not the service role key. `supabase_migrations` history is empty: all 13 migrations were applied by hand. |
| Tables | settings, members, draws, tickets, games, results, transactions, kitty_transactions, winnings, email_logs, audit_logs, personal_tickets (+ `lotto_private.config` holding the gateway secret). |
| RLS | Enabled on all 12 tables. One permissive policy per table, `api_gateway_all` for `anon, authenticated`, `USING / WITH CHECK lotto_private.request_secret_ok()` (security definer, empty search_path, 64 char secret). The anon key alone reads and writes nothing. Residual: default table grants give `anon` and `authenticated` TRUNCATE, REFERENCES and TRIGGER too (not reachable through PostgREST, but worth revoking). `request_secret_ok` is executable by PUBLIC (harmless, returns a boolean). |
| Scheduled jobs | **Only one exists: `reminders-cron`, `0 0 * * 5` (Friday 08:00 Perth).** It ran on schedule on 18 Dec 00:01 UTC and took 4.4 s. **There is no Friday 03:00 results scrape any more.** It existed (`results-cron`, `0 19 * * 4`), failed every single week from 10 Sep to 5 Nov 2026 (nine "auto-retrieve FAILED" admin alert emails in `email_logs`), and was deleted in commit `424ffd1` on 7 Nov. All 16 results in the database are `source = manual`. |
| Email | Resend from `Lotto Lord <lotto@shiftintel.com.au>`. 228 emails logged: 176 ticket_published, 40 reminder, 9 admin_alert, 3 invite; 2 failed (both invites, Aug/Sep). |
| Tests | 35 unit tests, all pass (`npm test`). Covered: matching, validation, ledger charge dedupe + ticket cost true-up, reminders, invites, saturday/sfl/oz matching. Not covered: shares rounding, winnings-estimate, results-pipeline orchestration, payments/adjustments, any API handler, auth. `scripts/integration-test.mjs` runs against whatever `SUPABASE_URL` points at (i.e. production). |
| Data (live) | 11 members (all active, 2 admins), 16 draws (13 winner, 3 results_available), 224 ledger rows (176 weekly_charge, 48 payment), 61 kitty rows, 45 winnings rows, 18 personal tickets. 0 duplicate charges, 0 orphan games. |

## 2. Baseline

### Lighthouse, mobile preset, simulated throttling

Authenticated views were measured against the real `public/` files served locally with a mock
`/api` (same markup, realistic data: 15 members, 16 draws, 10 game ticket). Login was measured live.

| Page | Perf | A11y | Best practices | SEO | FCP | LCP | TBT | CLS |
|---|---|---|---|---|---|---|---|---|
| Login (live) | 99 | 84 | 96 | 90 | 1.8 s | 1.8 s | 0 ms | 0.025 |
| Home | 99 | 96 | 100 | 82 | 1.7 s | 1.7 s | 0 ms | 0 |
| Ticket | 98 | 96 | 100 | 82 | 1.7 s | 1.7 s | 0 ms | 0.065 |
| History | 94 | 95 | 100 | 82 | 1.7 s | 2.7 s | 0 ms | 0.085 |
| Account | 98 | 85 | 100 | 82 | 1.7 s | 1.7 s | 0 ms | 0.076 |
| Admin | 94 | 95 | 100 | 82 | 1.7 s | 2.8 s | 20 ms | 0.069 |
| Mine | 98 | 96 | 100 | 82 | 1.7 s | 2.0 s | 0 ms | 0 |

Failing audits: `landmark-one-main` (every page), `label` (account toggle, login inputs),
`errors-in-console` on live login (the app calls `/api/me` while logged out and gets a 401),
`meta-description`, `unused-javascript` 89% of app.js on login (single bundle).
Headers: `cache-control: public, max-age=0, must-revalidate` on **everything** including
`app.js` and `styles.css`, so every visit revalidates each asset. No CSP. Fonts are a
render-blocking third-party chain (CSS request to googleapis, then two woff2 from gstatic, 28 KB).

**The honest read:** the static page is already fast. What members feel is the API.

### Live API latency, last 7 days (Netlify observability, 137 requests)

| Route | Count | p50 | p75 | p99 | Errors |
|---|---|---|---|---|---|
| `/api/home` | 23 | 3.9 s | 4.8 s | 5.8 s | 2 |
| `/api/admin/overview` | 18 | **18.4 s** | 21.0 s | **33.6 s** | 1 |
| `/api/me` | 13 | 3.2 s | 3.3 s | 3.4 s | 0 |
| `/api/login` | 4 | 2.9 s | 3.0 s | 3.3 s | 0 |
| `/api/admin/tickets/scan` | 2 | 9.6 s | | 13.0 s | 0 |
| `api` function overall | 68 | 4.0 s | 13.0 s | 28.3 s | 0 |

Five responses were status 499 (the phone gave up waiting). Root causes, all measurable in code:

1. **N+1 queries.** `drawDetail()` makes 4 sequential queries per draw. `/api/home` does ~13
   round trips, `/api/admin/overview` ~88 (20 draws x 4 + 8), `/api/history` would do up to 210
   at 52 draws. Postgres itself is quick (slowest statement in `pg_stat_statements`: 29 ms,
   typical 0.3 to 4 ms), so the time is network round trips.
2. **Geography.** Phone in Perth -> Netlify function in Ohio -> Postgres in Tokyo. Each round
   trip from Ohio to Tokyo is roughly 150 to 200 ms; multiply by 88.
3. **Cold starts.** ~100 requests a week means almost every request is a cold start of a
   1.26 MB bundle (`@anthropic-ai/sdk` is 14 MB on disk and is imported on every request though
   only the scan route needs it).

### Console errors / mobile at 375 px

Playwright at 375 x 812: no console errors, no failed requests, no horizontal overflow on any
view. Tap targets under 44 px: account notification toggle (50 x 28), all `.btn.small` buttons
on Admin (36 px high) and Mine (37 px high). Document heights: home 1288 px, history 5731 px,
account 3003 px (long lists, no pagination).

### Bundle / assets

app.js 90.2 KB raw (24.6 KB gz), styles.css 20.0 KB (5.2 KB gz), index.html 1.2 KB, fonts
28 KB. Admin + Mine views are roughly 55% of app.js and are shipped to every member.

## 3. Design add-ons

Checked `claude plugin list`, `claude mcp list` and the Anthropic plugin directory.

| Add-on | Status |
|---|---|
| Hallmark | **Not installed and not in the directory.** Not available to this session. |
| Astryx | **Not installed and not in the directory.** Also not applicable: the app has no React. |
| Hairline | **Not installed and not in the directory.** |
| Unslop | Not enabled. The directory has a plugin named "unslop" but it is a **writing** guardrail (German/English prose), not a UI review tool. The closest UI equivalent in the directory is "Agentic Design Kit" with a `distinctiveness-review` (AI-slop review) skill, also not enabled. |
| 21st | Not enabled. Available in the directory (components + MCP). Can be enabled from claude.ai plugin settings if you want it for Phase 2. |

Because none of them is usable here, the "what looks AI made" pass below was done by hand and
the Phase 2 previews will be hand-built HTML unless you enable 21st.

## 4. What looks AI made (manual Unslop-style pass)

- Emoji as the entire icon system: bottom nav (🏠 🎫 🗓️ 👤 👑 🛠️), buttons (📷 📧 ➕), headings and
  status text (🏆 💰 👑 ⚠️ 🎉). Renders differently on iOS and Android and is the single
  biggest "generated" tell.
- The default dark-navy-plus-gold-gradient palette with a radial glow behind the header,
  uppercase letter-spaced labels on everything, pill chips, and gold gradient buttons.
- Browser `prompt()` / `confirm()` / `alert()` dialogs drive core flows: entering prize amounts,
  editing a member, personal results, invite links. On iPhone these look broken.
- Inline `style=""` attributes sprinkled through ~40 template strings instead of classes.
- Plain "Loading…" text, no skeletons; several views have no error or empty state design.
- Explainer sentences under numbers ("Kitty is all syndicate money held: $600.00 members'
  prepaid + ...") that repeat what the tiles already say.
- The tone jumps between formal UI copy ("Email notifications") and "Lotto Lord" banter in
  the emails ("Pay up, I'm not chasing you 🔨"). The banter is the real voice; the UI should
  commit to it or at least stop fighting it.
- Accordion summaries with a text "▸" glyph; `.tag` pills in three sizes; the ticket stub
  punch holes are a nice touch but break where the stub sits over the bottom nav.
- No favicon or app icons (404s in the logs for apple-touch-icon), no web manifest, so "add to
  home screen" gives a blank tile on the phone everyone uses.

## 5. Security and robustness findings (feeding the Strength section)

1. **9 of 11 members are on the default password `lotto2026`, which is hard-coded in
   `api.mjs` and committed to a public-facing repo.** The login response is identical for
   bad email and bad password, but anyone who knows a member's work email and reads the repo
   is in. Highest priority fix, and it touches how members log in, so it needs your call.
2. No rate limiting on `/api/login` (bcrypt cost 10, ~80 ms a guess).
3. Session cookie: 30 days, no renewal, no `__Host-` prefix; no Content-Security-Policy.
4. Non-atomic writes: save ticket (delete all games, then insert), confirm winnings (winnings
   row then kitty row), publish (status, charges, kitty settle, emails). A failure half way
   leaves inconsistent rows. Low frequency, high confusion when it happens.
5. The ledger is sound: no stored balance anywhere, balances are always `sum(amount_cents)`,
   the partial unique index prevents double charges (0 duplicates in live data), the kitty
   true-up is idempotent. `personal_tickets.winnings_cents` is a stored derived figure but it
   is display only and self-heals.
6. The production ledger lives inside another product's **staging** database. A reset, pause
   or deletion of that project takes the syndicate's money records with it.
7. Reminders cron swallows errors into logs only; nobody is told if it fails. Sends are
   sequential inside the function timeout.
8. No results automation at all since 7 Nov; the failure cause was never recorded (the alert
   emails carry no error text, and Netlify log retention is 7 days).
9. Integration tests point at production by default.
10. Missing indexes (irrelevant at 224 rows, cheap insurance): `transactions(member_id)`,
    `transactions(draw_id) where type='weekly_charge'`, `kitty_transactions(draw_id)`,
    `personal_tickets(owner_id, draw_date)`, `audit_logs(created_at)`.

## 6. The plan

Impact and risk are H / M / L. Items are ranked within each section.

### Look

| # | Item | Impact | Risk |
|---|---|---|---|
| L1 | Design tokens in `DESIGN.md` (colour, type, spacing, radius, motion) and a real icon set (inline SVG sprite) replacing every emoji. | H | L |
| L2 | Replace `prompt/confirm/alert` with an in-page bottom sheet component (amount entry, member edit, confirms, invite link copy). | H | M |
| L3 | Loading skeletons, empty states and error states with a retry button on every view. | H | L |
| L4 | Mobile first pass at 375 px: 44 px tap targets, toggle size, sticky section headers on History/Account, pagination or "show more" on long lists, fix the stub punch holes over the nav. | M | L |
| L5 | Favicon, apple-touch-icon, web manifest, theme colour, standalone display: proper "add to home screen". | M | L |
| L6 | Accessibility: `<main>` landmark, labels on inputs and toggles, focus rings, `aria-current` on nav, reduced motion honoured everywhere (already honoured for the reveal). | M | L |
| L7 | Commit to one voice. Short, dry, Lotto Lord flavoured UI copy; remove duplicated explainer text. | M | L |
| L8 | Login reveal: keep as an opt-in flourish, trim the SVG, make it the one "Hairline" style touch. | L | L |
| L9 | Email templates restyled to the same tokens (preview only, nothing sent). | L | L |

### Speed

| # | Item | Impact | Risk |
|---|---|---|---|
| S1 | Kill the N+1: fetch tickets, games, results and winnings for a set of draws in 4 batched `.in()` queries and assemble in memory. Home ~13 -> ~6 round trips, Admin overview ~88 -> ~9, History 64+ -> 5. Expected: overview from 18 s to under 2 s even in Tokyo. | H | L |
| S2 | Run independent queries with `Promise.all` (balance, pot, settings, members). | M | L |
| S3 | **Move the data home: migrate the `lotto_` tables to the empty Sydney project `work-lotto-syndicate` and set the Netlify function region to Sydney.** Perth -> Sydney -> Sydney instead of Perth -> Ohio -> Tokyo. Needs your approval, a copy script, a verification diff and a cutover window; also fixes finding 6 above. | H | M |
| S4 | Cold start diet: import `@anthropic-ai/sdk` lazily inside the scan route only (or replace it with one `fetch`), keep the cron bundle free of it. | M | L |
| S5 | Cache headers in `netlify.toml`: hashed asset filenames (tiny build step or a version query) with `max-age=31536000, immutable` for `/css` and `/js`, `no-cache` for `index.html`. | M | L |
| S6 | Self-host the two fonts as woff2 with `font-display: swap` and preload; removes the third-party render-blocking chain. | M | L |
| S7 | Split `app.js`: core (login, home, ticket, history, account) + lazy `admin.js` and `mine.js` loaded on demand with `import()`. Members download ~45% less JS. | M | L |
| S8 | Client cache: keep the last `/api/home` in `sessionStorage`, paint instantly, revalidate in the background; dedupe the Ticket view's second `/api/home` call. | M | L |
| S9 | Indexes from finding 10 as a migration file for your review. | L | L |

### Strength

| # | Item | Impact | Risk |
|---|---|---|---|
| T1 | Default password: stop issuing a shared default; new members get an invite link only, existing members on `lotto2026` get a forced password set on next login (or a one-off reset email). **Proposal only until you approve; it changes how members log in.** | H | M |
| T2 | Login rate limiting: Netlify function `rateLimit` config on `/api/login` plus a per-email failure counter with backoff in `members`; bcrypt cost 12. | H | L |
| T3 | Atomic writes: move save-ticket, publish (status + charges + kitty settle) and confirm-winnings into Postgres functions called via RPC, so each is one transaction. Migration file for review. | H | M |
| T4 | Results fetch, reinstated properly: scheduled Friday 03:00 Perth (`0 19 * * 4`), 3 attempts with backoff, draw date/number sanity check, admin alert email **with the actual error text**, draw marked `results_pending_failed`, and Admin shows a clear "enter manually" banner. First step is diagnosing why The Lott API failed 9 weeks running (likely User-Agent or endpoint change); Lotterywest's own results feed is the fallback source. Needs network access to both hosts from this environment to test. | H | M |
| T5 | Reminders job: structured run summary written to `audit_logs`, admin alert if the run throws or sends 0 of N eligible, sends in parallel batches of 5 with a per-send timeout. | M | L |
| T6 | Tests: shares rounding, winnings-estimate, results-pipeline with a fake DB adapter, payments/adjustments/winnings ledger maths, PowerHit and System matching edge cases, and an API handler harness (login, admin guard, publish idempotency). Target: every money path covered. | H | L |
| T7 | RLS hardening migration: revoke TRUNCATE/REFERENCES/TRIGGER from `anon` and `authenticated` on `lotto_*`, revoke PUBLIC execute on `request_secret_ok`, add a test that the anon key alone gets zero rows. | M | L |
| T8 | Headers: CSP (self + fonts if still external), `__Host-` session cookie, 14 day session with sliding renewal, `Cross-Origin-Opener-Policy`. | M | L |
| T9 | Error handling in the client: `api()` with timeout, offline detection, friendly messages, retry; every view wrapped. | M | L |
| T10 | Integration tests require an explicit `ALLOW_PROD=1` or run against a Supabase branch; record applied migrations in `supabase_migrations`. | M | L |
| T11 | Never emailing from previews: a `EMAIL_DRY_RUN` env var honoured by `sendEmail` so deploy previews log instead of send. | M | L |

### Decisions I need from you before Phase 2 and 3

1. **Database move (S3):** yes or no to migrating into the Sydney `work-lotto-syndicate`
   project and switching the Netlify function region. If yes, I will write the copy +
   verify scripts and a cutover checklist and stop for your approval before running anything.
2. **Passwords (T1):** which path for the 9 members on the default password: forced reset on
   next login, or a reset email to each (that is an email send, so it needs your go-ahead).
3. **Results source (T4):** The Lott data API (what was used) or Lotterywest. Testing either
   needs those hosts allowed in this environment.
4. **Add-ons:** Hallmark, Astryx and Hairline are not available here. Enable 21st in claude.ai
   if you want it; otherwise I build the two Phase 2 previews and components by hand.
5. **Reveal animation:** keep, trim, or drop.
