-- Loads the Oz Lotto draw 1712 Slikpik (personal/ozlotto-1712/ticket-1.txt)
-- into personal_tickets for the admin account. Requires migration 013.
-- Safe to re-run: skipped if already loaded (same owner + note).
-- (Shared-project installs: apply with the same TABLE_PREFIX on table names.)

with owner as (
  select id from members where role = 'admin' order by created_at limit 1
)
insert into personal_tickets (owner_id, game_type, draw_date, note, games)
select owner.id, 'ozlotto', date '2026-12-08', 'Oz Lotto 1712 Slikpik (15:36:52)', '[{"numbers":[2,12,22,24,31,40,46]},{"numbers":[4,10,12,14,38,40,41]},{"numbers":[3,5,15,16,23,32,46]},{"numbers":[4,13,32,36,37,39,43]},{"numbers":[1,11,13,14,20,21,40]},{"numbers":[2,13,18,33,34,45,47]},{"numbers":[8,10,17,23,32,35,45]},{"numbers":[2,3,5,25,29,32,34]},{"numbers":[4,11,15,16,24,28,29]},{"numbers":[1,2,4,6,16,33,34]},{"numbers":[15,17,23,28,29,38,47]},{"numbers":[7,14,15,21,23,34,38]},{"numbers":[1,12,14,15,16,41,44]},{"numbers":[1,3,4,13,21,31,40]},{"numbers":[2,3,4,13,21,25,29]},{"numbers":[10,21,22,25,26,30,39]},{"numbers":[5,7,8,22,24,25,31]},{"numbers":[1,5,6,11,28,41,42]}]'::jsonb
from owner
where not exists (
  select 1 from personal_tickets p
  where p.owner_id = owner.id and p.game_type = 'ozlotto' and p.note = 'Oz Lotto 1712 Slikpik (15:36:52)'
);
