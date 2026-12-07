-- Millionaire Medley (Lotterywest, Mon/Wed/Fri) on the admin's personal
-- ticket tracker. Same 6-from-45 + 2 supplementaries shape as Saturday Lotto;
-- Division 6 differs (1 or 2 winning + both supplementaries).
-- (Shared-project installs: apply with the same TABLE_PREFIX on table names.)

alter table personal_tickets drop constraint if exists personal_tickets_game_type_check;
alter table personal_tickets add constraint personal_tickets_game_type_check
  check (game_type in ('powerball','setforlife','saturday','medley'));
