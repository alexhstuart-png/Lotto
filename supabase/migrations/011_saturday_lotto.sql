-- Saturday Lotto on the admin's personal ticket tracker (My Tickets tab):
-- 6 numbers from 1-45 per game (7-20 for a system entry), results are
-- 6 winning + 2 supplementary. Games and results stay validated JSON; only
-- the allowed game types change.
-- (Shared-project installs: apply with the same TABLE_PREFIX on table names.)

alter table personal_tickets drop constraint if exists personal_tickets_game_type_check;
alter table personal_tickets add constraint personal_tickets_game_type_check
  check (game_type in ('powerball','setforlife','saturday'));
