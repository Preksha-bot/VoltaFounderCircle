-- =============================================================================================
-- 0001  The network schema
--
-- Everything the Founder network adds to the Founder OS's database lives in one schema of its
-- own (spec 08 V4), so the OS's maintainer can see at a glance what is ours and remove it in one
-- go: "drop schema network cascade".
--
-- Access model, used by every later file:
--   * anon            gets nothing at all;
--   * authenticated   (a signed-in person) gets only the verbs a person legitimately needs on
--                     each table, and row-level security decides which rows;
--   * service_role    (our scheduled jobs, and the three email actions that need no login) gets
--                     everything and is not subject to row rules.
-- Grants AND row rules are used together on every table (spec 08 V4).
--
-- On a real Supabase project the schema must also be added to "Exposed schemas" if the Data API
-- is to reach it. The prototype talks to Postgres directly, so nothing more is needed here.
-- =============================================================================================

create schema network;

comment on schema network is
  'The Founder network: every table, view and function added to the Founder OS for it. Nothing '
  'else of ours exists outside this schema.';

revoke all on schema network from public;
grant usage on schema network to authenticated, service_role;

-- service_role gets every table and view created in this schema from here on. Per-table grants
-- for signed-in people are written out, narrowly, beside each table.
alter default privileges in schema network grant all on tables to service_role;

-- A new function is runnable by everyone until that is taken away, and a per-schema default
-- cannot take it away. So every function in this schema is followed by an explicit
-- "revoke all ... from public" and a grant to the roles that need it (spec 08 V6). A test
-- (tests/integration/schema/access-control.test.ts) fails if one is missed.

-- ---------------------------------------------------------------------------------------------
-- Small shared pieces
-- ---------------------------------------------------------------------------------------------

create function network.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- A bookkeeping date, not a business date, so the database's own clock is the right one.
  new.updated_at := now();
  return new;
end
$$;

comment on function network.touch_updated_at() is
  'Trigger: stamps updated_at on a row that is being changed.';

revoke all on function network.touch_updated_at() from public;

-- What every founder may read of WHEN something was shared is a day, never an instant
-- (ASSUMPTIONS G16). That day is the calendar day in Atlantic time, the time the screens show
-- every other date in (spec 01 E-7; ASSUMPTIONS E2), so "Shared today" on another founder's
-- board agrees with "Shared today" on the founder's own card. Kept here so the three writers
-- (a shared blocker, a shared answer, an added topic) name the time zone in one place.
create function network.atlantic_day(p_instant timestamptz)
returns date
language sql
stable
set search_path = ''
as $$
  select (p_instant at time zone 'America/Halifax')::date
$$;

comment on function network.atlantic_day(timestamptz) is
  'G16, E2. The calendar day an instant falls on in Atlantic time (Halifax, with daylight '
  'saving). What shared_blockers.shared_on, shared_answers.shared_on and topics.added_on keep '
  'instead of the instant. Tells the caller nothing: it reads no table.';

revoke all on function network.atlantic_day(timestamptz) from public;
-- Called by the save functions with the caller's rights, and by the two publishing triggers.
grant execute on function network.atlantic_day(timestamptz) to authenticated, service_role;
