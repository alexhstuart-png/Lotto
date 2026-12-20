-- Who the syndicate's emails come from. Every outgoing email (ticket
-- published, reminders, win announcements, invites, free-form announcements)
-- is written in the voice of the host and signed "<name> aka <title>".
-- Defaults to the founder; switch it in Admin > Settings while someone else
-- runs the syndicate, and switch it back when they return.
-- (Shared-project installs: apply with the same TABLE_PREFIX on table names.)

alter table settings add column if not exists host_name  text not null default 'Stu';
alter table settings add column if not exists host_title text not null default 'Lotto Lord';
alter table settings add column if not exists host_emoji text not null default '👑';

-- Free-form announcements to all members (Admin > Message members).
alter table email_logs drop constraint if exists email_logs_type_check;
alter table email_logs add constraint email_logs_type_check
  check (type in ('reminder','ticket_published','results','admin_alert','announce_win','invite','announcement'));
