-- Loads the two Millionaire Medley 3-day Slikpik tickets (draws 4791-4793) as
-- one personal ticket per draw for the admin account. Requires migration 012.
-- Safe to re-run: entries already loaded (same owner + note) are skipped.
-- (Shared-project installs: apply with the same TABLE_PREFIX on table names.)

with owner as (
  select id from members where role = 'admin' order by created_at limit 1
),
tickets(note, draw_date, games) as (values
  ('Medley 4791 Mon Slikpik #1', date '2026-12-07', '[{"numbers":[6,7,24,32,34,38]},{"numbers":[8,24,30,31,32,42]},{"numbers":[1,5,6,22,32,34]},{"numbers":[1,4,18,25,29,35]},{"numbers":[7,11,14,19,26,43]},{"numbers":[16,17,28,31,32,33]},{"numbers":[2,10,23,27,31,40]},{"numbers":[15,18,21,28,34,40]},{"numbers":[4,10,12,13,44,45]},{"numbers":[1,8,12,20,25,37]},{"numbers":[1,20,26,27,28,42]},{"numbers":[3,4,27,33,39,40]},{"numbers":[3,10,25,26,33,43]},{"numbers":[1,17,26,38,39,42]},{"numbers":[13,14,16,32,37,43]},{"numbers":[11,15,22,29,40,43]},{"numbers":[9,13,22,24,33,45]},{"numbers":[2,17,24,31,32,37]}]'::jsonb),
  ('Medley 4792 Wed Slikpik #1', date '2026-12-09', '[{"numbers":[6,7,24,32,34,38]},{"numbers":[8,24,30,31,32,42]},{"numbers":[1,5,6,22,32,34]},{"numbers":[1,4,18,25,29,35]},{"numbers":[7,11,14,19,26,43]},{"numbers":[16,17,28,31,32,33]},{"numbers":[2,10,23,27,31,40]},{"numbers":[15,18,21,28,34,40]},{"numbers":[4,10,12,13,44,45]},{"numbers":[1,8,12,20,25,37]},{"numbers":[1,20,26,27,28,42]},{"numbers":[3,4,27,33,39,40]},{"numbers":[3,10,25,26,33,43]},{"numbers":[1,17,26,38,39,42]},{"numbers":[13,14,16,32,37,43]},{"numbers":[11,15,22,29,40,43]},{"numbers":[9,13,22,24,33,45]},{"numbers":[2,17,24,31,32,37]}]'::jsonb),
  ('Medley 4793 Fri Slikpik #1', date '2026-12-11', '[{"numbers":[6,7,24,32,34,38]},{"numbers":[8,24,30,31,32,42]},{"numbers":[1,5,6,22,32,34]},{"numbers":[1,4,18,25,29,35]},{"numbers":[7,11,14,19,26,43]},{"numbers":[16,17,28,31,32,33]},{"numbers":[2,10,23,27,31,40]},{"numbers":[15,18,21,28,34,40]},{"numbers":[4,10,12,13,44,45]},{"numbers":[1,8,12,20,25,37]},{"numbers":[1,20,26,27,28,42]},{"numbers":[3,4,27,33,39,40]},{"numbers":[3,10,25,26,33,43]},{"numbers":[1,17,26,38,39,42]},{"numbers":[13,14,16,32,37,43]},{"numbers":[11,15,22,29,40,43]},{"numbers":[9,13,22,24,33,45]},{"numbers":[2,17,24,31,32,37]}]'::jsonb),
  ('Medley 4791 Mon Slikpik #2', date '2026-12-07', '[{"numbers":[2,3,7,21,41,43]},{"numbers":[3,4,18,24,30,40]},{"numbers":[12,24,30,38,42,44]},{"numbers":[2,4,10,20,22,36]},{"numbers":[8,19,21,22,41,42]},{"numbers":[5,19,23,33,41,44]},{"numbers":[15,16,27,39,40,41]},{"numbers":[3,9,11,15,19,39]},{"numbers":[3,7,14,22,26,43]},{"numbers":[2,16,22,26,28,41]},{"numbers":[3,10,22,29,36,37]},{"numbers":[6,7,8,22,28,34]},{"numbers":[8,20,31,36,38,44]},{"numbers":[12,13,16,39,42,44]},{"numbers":[5,14,20,25,30,38]},{"numbers":[17,24,26,29,30,42]},{"numbers":[2,6,15,32,36,37]},{"numbers":[3,6,34,37,38,39]}]'::jsonb),
  ('Medley 4792 Wed Slikpik #2', date '2026-12-09', '[{"numbers":[2,3,7,21,41,43]},{"numbers":[3,4,18,24,30,40]},{"numbers":[12,24,30,38,42,44]},{"numbers":[2,4,10,20,22,36]},{"numbers":[8,19,21,22,41,42]},{"numbers":[5,19,23,33,41,44]},{"numbers":[15,16,27,39,40,41]},{"numbers":[3,9,11,15,19,39]},{"numbers":[3,7,14,22,26,43]},{"numbers":[2,16,22,26,28,41]},{"numbers":[3,10,22,29,36,37]},{"numbers":[6,7,8,22,28,34]},{"numbers":[8,20,31,36,38,44]},{"numbers":[12,13,16,39,42,44]},{"numbers":[5,14,20,25,30,38]},{"numbers":[17,24,26,29,30,42]},{"numbers":[2,6,15,32,36,37]},{"numbers":[3,6,34,37,38,39]}]'::jsonb),
  ('Medley 4793 Fri Slikpik #2', date '2026-12-11', '[{"numbers":[2,3,7,21,41,43]},{"numbers":[3,4,18,24,30,40]},{"numbers":[12,24,30,38,42,44]},{"numbers":[2,4,10,20,22,36]},{"numbers":[8,19,21,22,41,42]},{"numbers":[5,19,23,33,41,44]},{"numbers":[15,16,27,39,40,41]},{"numbers":[3,9,11,15,19,39]},{"numbers":[3,7,14,22,26,43]},{"numbers":[2,16,22,26,28,41]},{"numbers":[3,10,22,29,36,37]},{"numbers":[6,7,8,22,28,34]},{"numbers":[8,20,31,36,38,44]},{"numbers":[12,13,16,39,42,44]},{"numbers":[5,14,20,25,30,38]},{"numbers":[17,24,26,29,30,42]},{"numbers":[2,6,15,32,36,37]},{"numbers":[3,6,34,37,38,39]}]'::jsonb)
)
insert into personal_tickets (owner_id, game_type, draw_date, note, games)
select owner.id, 'medley', t.draw_date, t.note, t.games
from tickets t cross join owner
where not exists (
  select 1 from personal_tickets p
  where p.owner_id = owner.id and p.game_type = 'medley' and p.note = t.note
);
