-- Homebase AI answers: a daily limit, so one person (or many) can't tie up the model server.
-- Run after 001_sync.sql, only if you set up AI answers (see docs/AI-SERVER.md). Safe to run again.
--
-- Only counts are kept: never a question or a reply. People get no access at all; the `assistant`
-- Edge Function calls take_assistant_turn with the project's secret key after checking who is asking.

create table if not exists public.assistant_usage (
  day     date not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  turns   int  not null default 1,
  primary key (day, user_id)
);
alter table public.assistant_usage enable row level security;
revoke all on table public.assistant_usage from anon, authenticated;

-- Counts one message. False when this person has sent 40 today, or everyone together 300 (UTC days).
create or replace function public.take_assistant_turn(asker uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare today date := (now() at time zone 'utc')::date;
begin
  delete from public.assistant_usage where day < today - 7;
  if (select coalesce(sum(turns), 0) from public.assistant_usage where day = today) >= 300 then return false; end if;
  insert into public.assistant_usage as u (day, user_id) values (today, asker)
  on conflict (day, user_id) do update set turns = u.turns + 1 where u.turns < 40;
  return found;
end $$;
revoke all on function public.take_assistant_turn(uuid) from public, anon, authenticated;
grant execute on function public.take_assistant_turn(uuid) to service_role;

-- Gives one back when the model had no reply.
create or replace function public.return_assistant_turn(asker uuid) returns void
language sql security definer set search_path = '' as $$
  update public.assistant_usage set turns = turns - 1
  where day = (now() at time zone 'utc')::date and user_id = asker and turns > 0;
$$;
revoke all on function public.return_assistant_turn(uuid) from public, anon, authenticated;
grant execute on function public.return_assistant_turn(uuid) to service_role;
