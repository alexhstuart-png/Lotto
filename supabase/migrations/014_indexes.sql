-- 014: indexes for the queries the app actually runs.
-- Applied to the live project on 20 Dec 2026 as lotto_014_indexes, with the
-- TABLE_PREFIX on every table (lotto_transactions, ...) and idx_lotto_ names. Additive only: no data is touched, no table is
-- rewritten, and every statement is idempotent. Safe to run on live data.
--
-- Already covered (no change): tickets(draw_id) and results(draw_id) are
-- unique; games(ticket_id, game_index) and winnings(draw_id, game_index) lead
-- on the column we filter by; email_logs(member_id, type, sent_at) serves
-- the reminder dedupe.

-- Member balances: every balance is sum(amount_cents) for a member, read on
-- Home, Account, Admin and the Friday reminders.
create index if not exists idx_transactions_member
  on transactions (member_id);

-- Ticket cost settlement and charge lookups by draw.
create index if not exists idx_transactions_draw
  on transactions (draw_id) where draw_id is not null;

-- Admin kitty ledger and email log, newest first.
create index if not exists idx_kitty_transactions_created
  on kitty_transactions (created_at desc);
create index if not exists idx_email_logs_sent
  on email_logs (sent_at desc);

-- My Tickets: the admin's own tickets, newest first.
create index if not exists idx_personal_tickets_owner
  on personal_tickets (owner_id, created_at desc);
