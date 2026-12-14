-- =============================================================================================
-- STAND-IN, LOCAL ONLY. Never apply this file to a real Supabase project.
--
-- Three things the prototype needs and a real deployment does not:
--   * an outbox, where the stand-in email sender (connection C5) keeps each email instead of
--     sending it. /prototype/emails shows it;
--   * a clock offset, so /prototype/controls can move time forward to show the weekly digest
--     and the 30-day rules (ASSUMPTIONS J5);
--   * a way for "Reset data" to empty the record of topic renames and merges, which nothing
--     else may delete (ASSUMPTIONS J2). See prototype.clear_topic_changes() at the end.
--
-- All three are reachable by service_role only. Row-level security is on for the two tables
-- with no policy, so a signed-in person can read neither even if a grant were added by mistake.
-- =============================================================================================

create schema prototype;
comment on schema prototype is
  'Prototype-only stand-ins: the email outbox, the clock offset and what "Reset data" needs.';

grant usage on schema prototype to service_role;

-- ---------------------------------------------------------------------------------------------
-- The email outbox
-- ---------------------------------------------------------------------------------------------

create table prototype.outbox (
  id uuid primary key default gen_random_uuid(),
  to_person_id uuid,
  to_address text not null,
  from_address text not null,
  subject text not null,
  text_body text not null,
  html_body text,
  headers jsonb not null default '{}'::jsonb,
  kind text not null,
  created_at timestamptz not null default now()
);

comment on table prototype.outbox is
  'Emails the stand-in sender "sent". Nothing leaves the machine. Readable by service_role only.';
comment on column prototype.outbox.to_person_id is
  'The person the email is for. Null for an address that is not a person in the OS.';
comment on column prototype.outbox.headers is
  'Extra message headers as name-value pairs, for example the one-click unsubscribe headers.';
comment on column prototype.outbox.kind is
  'What sort of email this is, for example digest or flag. Set by the caller.';

create index outbox_created_at_idx on prototype.outbox (created_at desc);
create index outbox_to_person_id_idx on prototype.outbox (to_person_id);

-- ---------------------------------------------------------------------------------------------
-- The clock offset
-- ---------------------------------------------------------------------------------------------

create table prototype.clock (
  id boolean primary key default true,
  offset_seconds bigint not null default 0,
  updated_at timestamptz not null default now(),
  constraint clock_has_one_row check (id),
  constraint clock_only_moves_forward check (offset_seconds >= 0)
);

comment on table prototype.clock is
  'One row: how far the prototype''s clock runs ahead of the real one. Readable by service_role '
  'only.';
comment on column prototype.clock.offset_seconds is
  'Seconds added to the real time to get the prototype''s time.';

-- The single row is part of the stand-in itself, not seed data: the clock reads it.
insert into prototype.clock (id, offset_seconds) values (true, 0);

-- ---------------------------------------------------------------------------------------------
-- Grants and row rules
-- ---------------------------------------------------------------------------------------------

grant all on prototype.outbox, prototype.clock to service_role;

alter table prototype.outbox enable row level security;
alter table prototype.clock enable row level security;

-- ---------------------------------------------------------------------------------------------
-- "Reset data": emptying the record of topic renames and merges
-- ---------------------------------------------------------------------------------------------

-- SECURITY DEFINER, on purpose, and STAND-IN ONLY. "Reset data" on /prototype/controls returns
-- the prototype to its starting point (ASSUMPTIONS J2), which means deleting every topic. But
-- once Volta staff have renamed or merged a topic (Laura 20 Nov, L5), network.topic_changes
-- holds a row that points at it, and our migrations let nobody write that table: not a
-- signed-in person, and not service_role either, because a job that could INSERT there could
-- give itself the permission to change a posted blocker's topic (migration 0005). That rule
-- stays exactly as it is. This function does the one thing the reset needs and nothing a job
-- could misuse: it DELETES every row. It cannot insert or update one, so it cannot open the
-- lock on a blocker's topic, and a merge "in progress" is never visible to it (such a row
-- cannot be committed).
--
-- It lives in the prototype schema, in a file that is never applied to a real project: the
-- real Founder OS has no "Reset data", and there the record of topic changes is never deleted.
--
-- Written in PL/pgSQL, not SQL: the stand-ins are applied before our migrations, so the table
-- does not exist yet when this file runs, and only a PL/pgSQL body is left unchecked until it
-- is called.
create function prototype.clear_topic_changes()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  delete from network.topic_changes;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end
$$;

comment on function prototype.clear_topic_changes() is
  'STAND-IN, prototype only (J2). Deletes every row of network.topic_changes so that "Reset '
  'data" can empty the topic list after a rename or a merge, and returns how many it deleted. '
  'Deletes only: it cannot write the permission a merge works under. service_role only. '
  'Owner''s rights: see the comment above it. Never applied to a real project.';

revoke all on function prototype.clear_topic_changes() from public;
grant execute on function prototype.clear_topic_changes() to service_role;
