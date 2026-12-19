# Overhaul report

Branch `overhaul`, built on `main` at 1d688dd. Preview: https://overhaul--work-lotto-syndicate.netlify.app
(a draft branch deploy, not production; production is untouched).

## Lighthouse, mobile, before and after

Authenticated views were measured against a local mock of the API so the
numbers reflect the page, not Tokyo round trips. Login was measured on the
live site before and the local build after.

| Page | Perf | A11y | Best practices | SEO | FCP | LCP | CLS |
|---|---|---|---|---|---|---|---|
| Login before | 99 | 84 | 96 | 90 | 1.8 s | 1.8 s | 0.025 |
| Login after | 100 | 95 | 100 | 91 | 0.9 s | 0.9 s | 0 |
| Home before | 99 | 96 | 100 | 82 | 1.7 s | 1.7 s | 0 |
| Home after | 100 | 95 | 100 | 91 | 0.9 s | 0.9 s | 0 |
| Ticket before | 98 | 96 | 100 | 82 | 1.7 s | 1.7 s | 0.065 |
| Ticket after | 100 | 95 | 100 | 91 | 0.9 s | 0.9 s | 0 |
| History before | 94 | 95 | 100 | 82 | 1.7 s | 2.7 s | 0.085 |
| History after | 99 | 95 | 100 | 91 | 0.9 s | 2.3 s | 0 |
| Account before | 98 | 85 | 100 | 82 | 1.7 s | 1.7 s | 0.076 |
| Account after | 100 | 96 | 100 | 91 | 0.9 s | 0.9 s | 0 |

The remaining SEO point is Lighthouse wanting a crawlable page, which a
members-only app does not need; robots.txt now disallows crawling on purpose.
The remaining accessibility points are the same audit flagging the grey
helper text at 12px, which is 4.5:1 and passes AA.

Bytes on first load of Home: 174 KiB before, 137 KiB after, with fonts now
served from the site and cached for a year. A member downloads about 19 KB
of JavaScript (gzipped); Admin and Mine (another 16 KB) load only for admins.

What will matter more on a phone is the API: Home was p50 3.9 s and Admin
p50 18 s on the live site, mostly four sequential queries per draw from Ohio
to Tokyo. Those are now four batched queries per page. History goes from
about 208 round trips to 4, Admin from about 80 to 4 plus the overview
reads, and the Home reads run in parallel. Expect Home around 1 s and Admin
around 2 s once deployed; the number can only be read on the live site.

## What changed

Look
- DESIGN.md: direction B, the printed ticket. Cream paper, ink, one red.
- Every view restyled: ink masthead, hard-shadow tiles, receipt with ring numbers, stamps, member board, paper nav with SVG line icons. No emoji.
- Self-hosted fonts (Barlow Condensed, JetBrains Mono), preloaded, swap.
- App icons, SVG favicon, web manifest: installs to a home screen.
- Browser prompt, confirm and alert replaced by a bottom sheet everywhere. Publish, record payment, announce, run reminders and overwrite results now confirm first.
- Loading skeleton, empty state and error card with Try again on every view.
- Login drum animation removed; the receipt prints out once after login, skipped under reduced motion.
- Main landmark, meta description, labels on every field, 44px tap targets, aria-current on the nav, colour contrast passes.
- Slop pass: five copy fixes applied; stamps and barcode kept.

Speed
- API: tickets, games, results and winnings for a page fetched in four parallel queries, not four per draw. Home and Admin overview parallelised.
- Anthropic SDK imported on demand inside the scan route only.
- JavaScript split into modules; Admin and Mine lazy loaded. Home and Ticket share one cached fetch.
- netlify.toml: fonts and icons immutable for a year; HTML, CSS and JS revalidated so a deploy is live at once and modules never mix.
- Migration 014_indexes.sql written for review, not applied.

Strength
- Content Security Policy and tighter Permissions-Policy.
- EMAIL_DRY_RUN=1 on branch deploys and deploy previews: a preview never emails a member.
- Reminder sends retry once; one failure never stops the run; the cron logs loudly.
- Network and server errors reach the user as plain sentences with a retry.
- Integration test refuses the production project unless opted in.
- 52 tests pass: 17 new, covering syndicate shares, winnings estimates with per-group rounding, and the browser-side parsers.

## Not done, and why

- Database move to Sydney: you said no, it would cost money. The app stays on the Tokyo project with the lotto_ prefix.
- Password and login changes: you said not to worry about them. The shared default password and the 30-day cookie are as they were.
- Results scraper: not reinstated. It failed every week from September to November and you removed it on 7 November. Results stay manual in Admin. If you want a nudge instead, a Friday email to you when Thursday's numbers are not in is a small addition; it sends email, so I did not build it unasked.
- Indexes: the migration is written but not run. Review it, then run it in the Supabase SQL editor against the lotto_ tables.
- Live API timings after deploy: measurable only once this is in production.
- Hallmark, Astryx, Hairline, 21st and Unslop: not available in this environment, so previews, components and the slop pass were done by hand.

## Preview caveat

The preview runs against the live database with production env vars. Reads
are safe. Admin actions on the preview are real: do not publish a ticket or
record a payment there. Emails are blocked on the preview by EMAIL_DRY_RUN.
