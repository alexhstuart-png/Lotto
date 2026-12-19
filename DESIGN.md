# DESIGN.md — Work Lotto Syndicate

Direction: **the printed ticket.** Cream paper, black ink, one red accent for the Powerball
and for anything that needs attention, green only for money in credit. The ticket on screen is
a thermal receipt: monospace numbers, dashed tear lines, a barcode, a torn bottom edge.
Everything else is a quiet newsagent counter around it. Mobile first; most members open this
on a phone at work.

Rules of thumb: ink on paper, not glow on navy. No emoji as icons. No gradients except the
receipt's torn edge. Numbers are always monospace and tabular. One red thing per screen.

## Colour

| Token | Value | Use |
|---|---|---|
| `--paper` | `#f3eee3` | page background |
| `--paper-2` | `#ebe5d6` | inset wells, member tiles, skeletons |
| `--card` | `#fffdf7` | cards, receipt, nav, sheets |
| `--ink` | `#171610` | text, filled "hit" balls, primary buttons, masthead |
| `--ink-2` | `#514d3f` | secondary text, labels |
| `--mute` | `#8a8574` | tertiary text, dotted rules, counts |
| `--rule` | `#dcd5c4` | hairline borders, dashed dividers |
| `--red` | `#d9472c` | Powerball ring, active nav, stamps, errors, "owing" |
| `--red-2` | `#b8341c` | pressed red, owing text on tinted tiles |
| `--red-tint` | `#fbe9e4` | owing tile background, error card background |
| `--red-on-ink` | `#e8604a` | red text on the ink masthead and win banner (5.4:1; plain red is 4.2:1 on ink) |
| `--green` | `#1d8a4d` | credit balances, success text |
| `--green-tint` | `#e4f2e8` | success message background |
| `--gold` | `#c79a2e` | "one draw left" balances only |

Contrast: ink on paper 15.5:1, ink-2 on card 8.6:1, mute on card 4.5:1 (body text never uses
mute below 13px), red on card 4.6:1, green on card 4.9:1, paper on ink 15.5:1.

Dark mode: not in scope. The paper is the identity.

## Type

| Token | Stack | Use |
|---|---|---|
| `--f-display` | `'Barlow Condensed', 'Arial Narrow', Impact, sans-serif` (700, 800) | masthead, headings, tile values, buttons, nav labels, stamps |
| `--f-mono` | `'JetBrains Mono', ui-monospace, Menlo, monospace` (500, 700) | every number on the receipt, money in lists, draw numbers, dates on the receipt |
| `--f-body` | `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif` | body copy, form fields, helper text |

Fonts are self-hosted from `/fonts/*.woff2` (latin subset, `font-display: swap`,
preloaded). Barlow Condensed 700 + 800 (15 KB each), JetBrains Mono variable (31 KB).

Scale (px / line-height):

| Token | Size | Use |
|---|---|---|
| `--t-mast` | 26 / 0.95 | masthead title, 800 |
| `--t-h1` | 28 / 1 | receipt title, 800 |
| `--t-val` | 34 / 1 | tile values, 800; cents at 20 |
| `--t-h2` | 18 / 1.1 | card headings, 800, uppercase |
| `--t-body` | 15 / 1.45 | body |
| `--t-small` | 13 / 1.4 | secondary |
| `--t-label` | 12 / 1 | uppercase labels, 700, tracking 0.12em |
| `--t-micro` | 11 / 1 | counts, receipt meta, mono |

Uppercase only on display text and labels. Body text keeps sentence case. Inputs are 16px
so iOS does not zoom.

## Spacing

4px grid. Tokens: `--s-1: 4px`, `--s-2: 8px`, `--s-3: 12px`, `--s-4: 16px`, `--s-5: 20px`,
`--s-6: 24px`, `--s-8: 32px`. Page gutter 14px. Card padding 14px. Card gap 12px. Receipt
inset 6px from the gutter so it reads as an object sitting on the page. Bottom nav 64px plus
the safe area; page content ends 28px above it.

Tap targets: 44px minimum on anything tappable. Small buttons are 40px tall with 44px hit
area via padding. Toggles are 52 x 32.

## Radius

| Token | Value | Use |
|---|---|---|
| `--r-s` | 4px | stamps, receipt top corners |
| `--r-m` | 10px | member tiles, inputs, small buttons |
| `--r-l` | 14px | cards, tiles, primary buttons |
| `--r-sheet` | 20px 20px 0 0 | bottom sheet |
| pill | 999px | never for buttons; chips only if needed |

Shadows: tiles get a hard 3px ink offset (`3px 3px 0 var(--ink)`), the receipt gets a soft
paper shadow (`0 10px 24px rgba(23,22,16,.12)`). Nothing else has a shadow.

## Motion

Durations: `--d-fast: 120ms` (press, toggle), `--d-base: 200ms` (sheet, toast, fade),
`--d-slow: 420ms` (receipt print-out). Easing `cubic-bezier(.2,.8,.2,1)` for enter,
`ease-in` for exit. Transform and opacity only.

The one flourish: after login the receipt prints out (translateY from -12px with a clip
reveal top to bottom, 420ms). Skeletons shimmer at 1.3s. Buttons press to `scale(.98)`.
Under `prefers-reduced-motion: reduce` every animation and transition is removed; the
receipt simply appears.

## Components

- **Masthead**: full-bleed ink bar, title + red subtitle left, mono edition text right.
- **Tile**: card with ink border and hard shadow; label, value, sub.
- **Card**: `--card` background, hairline `--rule` border, h2 in display 800.
- **Receipt**: the ticket. Header, dashed rule, meta row, one `.rl` per game (`01` index,
  seven `.n` rings, one `.n.pb` red ring, right-aligned count), footer, barcode, torn edge.
  Hits are filled ink; a hit Powerball is filled red. Winning lines show `DIV n` in red.
- **Stamp**: rotated -3deg bordered uppercase text. Red = winner / attention, ink-2 = waiting,
  green = checked no win.
- **Sheet**: bottom sheet `<dialog>` for every confirm, form and prompt. Title, body, up to
  two full-width buttons stacked (primary ink, secondary outline). Replaces `prompt`,
  `confirm` and `alert` everywhere.
- **Toast**: one line, bottom, above the nav, 3s, ink on card (error: red border).
- **States**: every view has a skeleton while loading, an empty card with one sentence and
  a next step, and an error card with the message and a Retry button.
- **Nav**: card background, ink top border, SVG line icons 22px, display labels 11px,
  active is red. Admin and Mine only show for admins.
- **Icons**: inline SVG sprite `#i-*`, 24 box, 1.8 stroke, round caps. No emoji.

## Voice

Short, dry, friendly. The emails already talk like the Lotto Lord; the app can nod to it
("Good luck, legends") without shouting. Say what happened and what to do next. No
exclamation marks in system messages. Money always with two decimals in lists, whole
dollars allowed on the member board.
