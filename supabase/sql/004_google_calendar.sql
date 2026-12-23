-- Homebase two-way Google Calendar: one Google key per person, and which calendar Homebase made.
-- Run after 001_sync.sql, only if you set this up (see docs/GOOGLE-CALENDAR.md). Safe to run again.
--
-- The key opens only the calendar Homebase made. People get no access to this table at all, not even
-- to their own row; the `google-calendar` Edge Function reads it after checking who is asking.

create table if not exists public.google_calendar_links (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  -- Null after disconnecting. The calendar id is kept so connecting again finds the same calendar.
  refresh_token text,
  calendar_id   text
);
alter table public.google_calendar_links enable row level security;
revoke all on table public.google_calendar_links from anon, authenticated;
grant select, insert, update, delete on table public.google_calendar_links to service_role;
