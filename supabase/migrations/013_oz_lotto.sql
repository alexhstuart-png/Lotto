-- Oz Lotto (Tuesday) on the admin's personal ticket tracker: 7 numbers from
-- 1-47 per game (8-20 for a system entry), results are 7 winning + 3
-- supplementary. Only the allowed game types change.
-- (Shared-project installs: apply with the same TABLE_PREFIX on table names.)

alter table personal_tickets drop constraint if exists personal_tickets_game_type_check;
alter table personal_tickets add constraint personal_tickets_game_type_check
  check (game_type in ('powerball','setforlife','saturday','medley','ozlotto'));
