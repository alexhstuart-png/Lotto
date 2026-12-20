-- The syndicate can run any supported game, not just Thursday Powerball:
-- Powerball, Set for Life, Saturday Lotto, Millionaire Medley or Oz Lotto.
-- A draw carries its game; lines and results are validated per game.
-- (Shared-project installs: apply with the same TABLE_PREFIX on table names.)

alter table draws add column if not exists game_type text not null default 'powerball';
alter table draws drop constraint if exists draws_game_type_check;
alter table draws add constraint draws_game_type_check
  check (game_type in ('powerball','setforlife','saturday','medley','ozlotto'));

-- Two games can fall on the same night (e.g. Set for Life + Saturday Lotto).
alter table draws drop constraint if exists draws_draw_date_key;
create unique index if not exists draws_date_game_key on draws (draw_date, game_type);

-- Game lines: 6-20 numbers, up to 47 (Oz Lotto); a Powerball only for Powerball.
alter table games drop constraint if exists games_mains_range;
alter table games add constraint games_mains_range
  check (array_length(numbers, 1) between 6 and 20 and 1 <= all(numbers) and 47 >= all(numbers));
alter table games drop constraint if exists games_powerball_or_powerhit;
alter table games add constraint games_powerball_or_powerhit
  check ((powerhit and powerball is null) or (not powerhit and (powerball is null or powerball between 1 and 20)));

-- Results: 6 or 7 winning numbers up to 47, Powerball optional, and extras
-- (supplementary / bonus numbers) for the games that have them.
alter table results alter column powerball drop not null;
alter table results drop constraint if exists results_seven_mains;
alter table results add constraint results_seven_mains
  check (array_length(numbers, 1) between 6 and 7 and 1 <= all(numbers) and 47 >= all(numbers));
alter table results drop constraint if exists results_powerball_check;
alter table results add constraint results_powerball_check check (powerball is null or powerball between 1 and 20);
alter table results add column if not exists extras int[];
