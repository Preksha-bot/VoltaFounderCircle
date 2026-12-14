-- =============================================================================================
-- 0005  Topics
--
-- One shared list (spec 02 A3.9, A4.3, A4.6): one row per specific topic, with its broad topic
-- as a column, so the broad topic always follows from the specific one (spec 06 C1). The list
-- starts with Laura's seven broad topics and grows when a blocker fits none of them
-- (ASSUMPTIONS D1, D2). "Something else" is a topic row like any other, marked is_catch_all.
--
-- A topic records where it came from (starting list or added later) and the DAY it was added.
-- It records nothing about which founder or blocker caused it, because every founder can read
-- this table (ASSUMPTIONS D4). That is also why it keeps a day and not an instant, and why a
-- signed-in person cannot read created_at: one Submit writes a topic, a blocker's shared part
-- and perhaps a shared answer at the same instant, and an instant readable on all three would
-- tie the topic to a named founder (privacy rules 1 and 2).
--
-- A founder adds a topic only by posting a blocker that needs it (migration 0006), and what
-- they add is tidied by the database: names trimmed, the broad name spelt the way it already
-- is, the topic placed last (ASSUMPTIONS D2).
--
-- Volta staff can rename an added topic, or merge it into another topic (ASSUMPTIONS D5, D6;
-- Laura 20 Nov, L5). Both go through the two functions of migration 0013 and nothing else: no
-- person has update rights on this table. A merged topic stays as a row, inactive, pointing at
-- the topic it was merged into, so its id keeps working and its name cannot be added again.
-- Each rename and merge is recorded in network.topic_changes, at the end of this file.
--
-- The starting list is seeded by the app's seed script from the dataset, not here.
-- =============================================================================================

-- ---------------------------------------------------------------------------------------------
-- Comparing and naming topics
-- ---------------------------------------------------------------------------------------------

create function network.collapse_spaces(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(btrim(p_text), '\s+', ' ', 'g')
$$;

comment on function network.collapse_spaces(text) is
  'Trims the text and turns every run of spaces inside it into one space.';

create function network.normalise_topic_name(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select lower(network.collapse_spaces(p_name))
$$;

comment on function network.normalise_topic_name(text) is
  'D3. The form in which two topic names are compared: capitals and spacing ignored.';

create function network.topic_slug(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  -- Trimmed twice: once after the swap, and again in case the cut to 60 landed on a hyphen.
  select coalesce(
    nullif(
      btrim(left(btrim(regexp_replace(lower(p_name), '[^a-z0-9]+', '-', 'g'), '-'), 60), '-'),
      ''
    ),
    'topic'
  )
$$;

comment on function network.topic_slug(text) is
  'A readable id made from a topic name: lower-case letters and digits joined by hyphens, for '
  'example "HR, payroll and benefits" gives hr-payroll-and-benefits.';

revoke all on function network.collapse_spaces(text) from public;
revoke all on function network.normalise_topic_name(text) from public;
revoke all on function network.topic_slug(text) from public;

grant execute on function network.collapse_spaces(text) to authenticated, service_role;
grant execute on function network.normalise_topic_name(text) to authenticated, service_role;
grant execute on function network.topic_slug(text) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- The table
-- ---------------------------------------------------------------------------------------------

create table network.topics (
  id text primary key,
  broad_name text not null,
  specific_name text not null,
  example text,
  is_active boolean not null default true,
  is_catch_all boolean not null default false,
  origin text not null,
  sort_order integer not null,
  added_on date not null,
  merged_into_topic_id text references network.topics (id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint topics_id_is_a_slug check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(id) <= 64),
  constraint topics_broad_name_length check (char_length(broad_name) between 1 and 80),
  constraint topics_specific_name_length check (char_length(specific_name) between 1 and 80),
  constraint topics_example_length check (char_length(example) between 1 and 200),
  constraint topics_origin_is_known check (origin in ('starting_list', 'added')),
  -- L5: a merged topic is out of the list, and points at another topic, never at itself.
  constraint topics_merged_topic_is_inactive
    check (merged_into_topic_id is null or (not is_active and merged_into_topic_id <> id))
);

comment on table network.topics is
  'The one shared topic list: a row per specific topic, with its broad topic. Readable by everyone '
  'who has the network. A founder adds a row only by posting a blocker that needs it.';
comment on column network.topics.id is
  'A readable id, for example finding-interviews. It is what the AI step returns and what a "See '
  'all answers on this topic" link carries.';
comment on column network.topics.broad_name is
  'The broad topic this one sits under, for example Sales. Stored on each row: there is no '
  'separate table of broad topics.';
comment on column network.topics.specific_name is
  'The topic''s own name, for example First paying customer. No two topics share one, ignoring '
  'capitals and spacing (D3).';
comment on column network.topics.example is
  'One plain line saying what belongs here. The AI step reads it (spec 06 C17).';
comment on column network.topics.is_active is
  'False hides the topic from the list a founder picks from. A topic Volta staff merged into '
  'another is inactive and holds nothing: see merged_into_topic_id.';
comment on column network.topics.is_catch_all is
  'True for "Something else" only. Blockers under it get no automatic asks (D7).';
comment on column network.topics.origin is
  'starting_list or added. Nothing records who or what caused an added topic (D4).';
comment on column network.topics.sort_order is
  'The fixed order the list is shown and sent to the AI step in (spec 06 C17). Added topics go '
  'last: a person cannot set this, the database does.';
comment on column network.topics.added_on is
  'The day the topic joined the list, in Atlantic time (network.atlantic_day). A day, never an '
  'instant: see the top of this file. The flag email lists each added topic once, by its id in '
  'network.flags_sent (I2).';
comment on column network.topics.merged_into_topic_id is
  'L5: set when Volta staff merged this topic into another one (network.merge_topic). Its '
  'blockers, shared blockers, shared answers and been-there rows moved there, and a blocker that '
  'names this topic or its name afterwards is saved under that one. Always the id of a topic '
  'that is not itself merged: when that topic is merged in turn, this is moved on with it. Says '
  'nothing about who merged it or why (D4): that is in network.topic_changes, for staff.';
comment on column network.topics.created_at is
  'Bookkeeping. Not readable by a signed-in person: it is the instant of the save that added the '
  'topic.';

-- D3: the database refuses a second topic with the same name.
create unique index topics_specific_name_is_unique
  on network.topics (network.normalise_topic_name(specific_name));

create unique index topics_one_catch_all on network.topics (is_catch_all) where is_catch_all;

create index topics_sort_order_idx on network.topics (sort_order);
create index topics_added_on_idx on network.topics (added_on) where origin = 'added';
create index topics_merged_into_topic_id_idx on network.topics (merged_into_topic_id);

-- ---------------------------------------------------------------------------------------------
-- A topic added by a person is tidied by the database
-- ---------------------------------------------------------------------------------------------

create function network.lock_topic_list()
returns void
language sql
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('network.topics.add', 0))
$$;

comment on function network.lock_topic_list() is
  'Takes the lock on the topic list until the transaction ends. Everything that writes a row '
  'carrying a topic takes it BEFORE it reads the topic or changes a blocker: a save of a new '
  'blocker, a final status, a reply or a call offer, an "I''ve been through this" tap; and so do '
  'a rename and a merge. So one topic is added at a time (two founders who accept the same new '
  'name minutes apart cannot both add it: spec 02 A4.14), and nothing can be saved under a topic '
  'while it is being merged away (L5).';

-- D2. Whatever a signed-in person sends, the list every founder and the AI step read stays
-- tidy: no second broad group "SALES  " beside "Sales", no name with stray spaces, no topic
-- pushed to the top. The seed script and the jobs (service_role) place topics themselves.
create function network.tidy_topic_added_by_a_person()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_known_broad_name text;
begin
  if (select auth.uid()) is null then
    return new;
  end if;

  perform network.lock_topic_list();

  new.specific_name := network.collapse_spaces(new.specific_name);
  new.broad_name := network.collapse_spaces(new.broad_name);
  new.example := nullif(network.collapse_spaces(new.example), '');

  -- Under a current broad topic where the name matches one, spelt the way it already is.
  select t.broad_name into v_known_broad_name
  from network.topics t
  where network.normalise_topic_name(t.broad_name) = network.normalise_topic_name(new.broad_name)
  order by t.sort_order
  limit 1;

  new.broad_name := coalesce(v_known_broad_name, new.broad_name);
  new.sort_order := (select coalesce(max(t.sort_order), 0) + 1 from network.topics t);

  return new;
end
$$;

comment on function network.tidy_topic_added_by_a_person() is
  'Trigger, D2: a topic added by a signed-in person has its names trimmed, takes the spelling of '
  'the broad topic it matches, and goes last in the list.';

create trigger topics_tidy_when_added_by_a_person
  before insert on network.topics
  for each row execute function network.tidy_topic_added_by_a_person();

revoke all on function network.lock_topic_list() from public;
revoke all on function network.tidy_topic_added_by_a_person() from public;
grant execute on function network.lock_topic_list() to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Grants and row rules
-- ---------------------------------------------------------------------------------------------

-- Column by column, not the whole table. A signed-in person reads everything except
-- created_at (see the top of this file), and with no table-wide grant the hidden system
-- columns that give away which rows one save wrote (xmin, ctid) are refused too. They may set
-- neither sort_order nor the two switches: the trigger above and the defaults do. Nor may they
-- say a topic was merged: only network.merge_topic does (migration 0013).
grant select (
  id, broad_name, specific_name, example, is_active, is_catch_all, origin, sort_order, added_on,
  merged_into_topic_id
) on network.topics to authenticated;
grant insert (id, broad_name, specific_name, example, origin, added_on)
  on network.topics to authenticated;

alter table network.topics enable row level security;

create policy topics_read_by_everyone_with_the_network on network.topics
  for select to authenticated
  using ((select network.has_network_access()));

-- A founder may add a topic, but only an ordinary added one. Migration 0006 adds the other half
-- of the rule: an added topic must arrive in the same transaction as a blocker that uses it.
create policy topics_added_by_founders on network.topics
  for insert to authenticated
  with check (
    (select network.my_role()) = 'founder'
    and (select network.has_network_access())
    and origin = 'added'
    and is_active
    and not is_catch_all
  );

-- ---------------------------------------------------------------------------------------------
-- network.topic_changes: the record of every rename and merge (L5)
-- ---------------------------------------------------------------------------------------------

-- Written by network.rename_topic and network.merge_topic (migration 0013) and by nothing
-- else. It is created here, before the tables that hold a topic id, because the lock on a
-- posted blocker's topic (migration 0006) reads it.

create table network.topic_changes (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  topic_id text not null references network.topics (id) on delete restrict,
  into_topic_id text references network.topics (id) on delete restrict,
  from_broad_name text not null,
  from_specific_name text not null,
  to_broad_name text not null,
  to_specific_name text not null,
  changed_by_person_id uuid not null,
  changed_at timestamptz not null,
  is_in_progress boolean not null default false,
  created_at timestamptz not null default now(),
  constraint topic_changes_kind_is_known check (kind in ('renamed', 'merged')),
  constraint topic_changes_only_a_merge_names_a_second_topic
    check ((kind = 'merged') = (into_topic_id is not null)),
  constraint topic_changes_merge_names_two_topics check (into_topic_id <> topic_id),
  constraint topic_changes_only_a_merge_is_in_progress check (kind = 'merged' or not is_in_progress)
);

comment on table network.topic_changes is
  'Every rename and merge of a topic by Volta staff: who, when, from, to. Readable by Volta staff '
  'only. Written by network.rename_topic and network.merge_topic and by nothing else: no '
  'signed-in person and no job has write access.';
comment on column network.topic_changes.kind is 'renamed or merged.';
comment on column network.topic_changes.topic_id is
  'The topic that was renamed, or the topic that was merged away.';
comment on column network.topic_changes.into_topic_id is
  'For a merge: the topic everything moved to. Null for a rename.';
comment on column network.topic_changes.from_broad_name is
  'The topic''s broad name before the change.';
comment on column network.topic_changes.from_specific_name is
  'The topic''s own name before the change.';
comment on column network.topic_changes.to_broad_name is
  'For a rename: the new broad name. For a merge: the broad name of the topic merged into, as it '
  'was then.';
comment on column network.topic_changes.to_specific_name is
  'For a rename: the new name. For a merge: the name of the topic merged into, as it was then.';
comment on column network.topic_changes.changed_by_person_id is
  'The staff member who made the change (network.current_person.person_id).';
comment on column network.topic_changes.changed_at is 'When, from the app''s clock.';
comment on column network.topic_changes.is_in_progress is
  'True only inside the transaction of network.merge_topic, while it is moving the rows. It is '
  'what lets the lock on a posted blocker''s topic open for that one move (migration 0006). '
  'Always false in a saved row: a row left in progress cannot be committed.';

create index topic_changes_topic_id_idx on network.topic_changes (topic_id);
create index topic_changes_into_topic_id_idx on network.topic_changes (into_topic_id);
create index topic_changes_changed_at_idx on network.topic_changes (changed_at desc);

-- A merge's permission to move blockers must end with the merge. If a row could be saved "in
-- progress", whoever wrote it could keep changing topics afterwards.
create function network.check_topic_change_is_finished()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from network.topic_changes c where c.id = new.id and c.is_in_progress
  ) then
    raise exception 'topic_merge_left_in_progress' using errcode = 'P0001';
  end if;

  return null;
end
$$;

comment on function network.check_topic_change_is_finished() is
  'Trigger, at commit: no row of network.topic_changes is saved with is_in_progress still true '
  '(topic_merge_left_in_progress).';

create constraint trigger topic_changes_none_left_in_progress
  after insert or update on network.topic_changes
  deferrable initially deferred
  for each row execute function network.check_topic_change_is_finished();

revoke all on function network.check_topic_change_is_finished() from public;

-- service_role gets every privilege on a new table of this schema by default (migration 0001).
-- Here its write privileges are taken away again: a job that could write this table could give
-- itself the permission to change a posted blocker's topic.
revoke insert, update, delete, truncate, references, trigger
  on network.topic_changes from service_role;

grant select on network.topic_changes to authenticated;

alter table network.topic_changes enable row level security;

create policy topic_changes_read_by_staff on network.topic_changes
  for select to authenticated
  using ((select network.my_role()) = 'staff');
