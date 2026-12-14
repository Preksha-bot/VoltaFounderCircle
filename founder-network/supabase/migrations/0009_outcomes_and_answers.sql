-- =============================================================================================
-- 0009  How a blocker ended, and the answers founders chose to share
--
--   network.outcomes        one row per closed blocker: the final status, who helped, the
--                           "What helped?" line and whether the founder shared it.
--   network.shared_answers  the "What helped?" lines founders chose to share: the only source of
--                           searchable answers in version 1 (spec 01 K-1). Find help reads this.
--
-- INSERTING AN OUTCOME IS HOW A BLOCKER IS CLOSED. No person has update rights on
-- network.blockers. A founder inserts the outcome; the trigger below then, in the same
-- transaction: gives the blocker its final status (which frees one of the company's 4 slots),
-- takes its shared part off the board, logs the take-down and the status tap, publishes the
-- answer if it was shared, and (for the two "solved" statuses) records that the founder has
-- been through the topic. So a closed blocker always has exactly one outcome, and none of
-- those derived rows can be forged or forgotten, whichever code path closes it.
--
-- shared_answers follows the same reasoning as shared_blockers (ASSUMPTIONS A5): it holds the
-- line and its topic and nothing about who wrote it. Its key is the outcome's own id, which is
-- random and is not the blocker's id, so an answer cannot be traced back to a blocker on the
-- board. And like shared_blockers it keeps the DAY it was shared, never the instant, and a
-- signed-in person is granted its columns one by one without created_at: the instant of one
-- Submit, readable on an answer and on a with-name card, would say who wrote the answer
-- (migration 0006 explains this in full).
-- =============================================================================================

-- ---------------------------------------------------------------------------------------------
-- network.outcomes
-- ---------------------------------------------------------------------------------------------

create table network.outcomes (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references network.blockers (id) on delete cascade,
  final_status text not null,
  helped_by_person_id uuid,
  what_helped text,
  is_shared boolean not null default false,
  closed_by_person_id uuid not null,
  update_month text,
  closed_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint outcomes_one_per_blocker unique (blocker_id),
  constraint outcomes_final_status_is_known
    check (final_status in ('solved', 'solved_with_help', 'no_longer_priority')),
  -- F11: "who helped" is asked only for "Solved with a founder's help".
  constraint outcomes_helped_by_needs_solved_with_help
    check (helped_by_person_id is null or final_status = 'solved_with_help'),
  -- Spec 01 B-9, K-1: the line is offered for the two "solved" statuses only. Find help shows
  -- shared lines as what founders who SOLVED a blocker said, so "No longer a priority" has none.
  constraint outcomes_what_helped_needs_solved
    check (what_helped is null or final_status in ('solved', 'solved_with_help')),
  -- B8: 500 characters.
  constraint outcomes_what_helped_length check (char_length(what_helped) between 1 and 500),
  constraint outcomes_shared_needs_a_line check (not is_shared or what_helped is not null),
  constraint outcomes_update_month_format check (update_month ~ '^\d{4}-(0[1-9]|1[0-2])$')
);

comment on table network.outcomes is
  'One row per closed blocker: how it ended, who helped, what helped. Readable by whoever can read '
  'the blocker (its company, coaches, Volta staff). The line reaches other founders only through '
  'network.shared_answers, and only if the founder chose to share it. Inserted by a founder of the '
  'blocker''s company; never changed.';
comment on column network.outcomes.final_status is
  'solved, solved_with_help or no_longer_priority.';
comment on column network.outcomes.helped_by_person_id is
  'Optional: the founder who helped, picked from those who replied or offered a call on this '
  'blocker.';
comment on column network.outcomes.what_helped is
  'The optional "What helped?" line. Only with solved or solved_with_help (B-9).';
comment on column network.outcomes.is_shared is
  'Whether the founder chose, at that moment, to share the line with other founders.';
comment on column network.outcomes.closed_by_person_id is
  'The founder who gave the final status. They are the one credited with having been through the '
  'topic.';
comment on column network.outcomes.update_month is
  'The monthly update the status was given in, as YYYY-MM. Null for a take-down or a tap during '
  'the month.';
comment on column network.outcomes.closed_at is
  'When the blocker closed. Copied onto blockers.closed_at.';

create index outcomes_helped_by_person_id_idx on network.outcomes (helped_by_person_id)
  where helped_by_person_id is not null;

-- ---------------------------------------------------------------------------------------------
-- network.shared_answers
-- ---------------------------------------------------------------------------------------------

create table network.shared_answers (
  outcome_id uuid primary key references network.outcomes (id) on delete cascade,
  topic_id text not null references network.topics (id) on delete restrict,
  what_helped text not null,
  shared_on date not null,
  search tsvector generated always as (to_tsvector('english', what_helped)) stored,
  created_at timestamptz not null default now()
);

comment on table network.shared_answers is
  'The "What helped?" lines founders chose to share, with their topic. Holds no founder, company '
  'or blocker id, and no instant. Readable by every founder who has the network. Written by the '
  'database only.';
comment on column network.shared_answers.outcome_id is
  'The outcome the line comes from. Only that founder''s company and Volta can read the outcome '
  'itself, which is how a company''s own answers are left out of its cards (F4).';
comment on column network.shared_answers.shared_on is
  'The day it was shared, in Atlantic time (network.atlantic_day). A day, never an instant: see '
  'the top of this file. Answers are shown newest first (F4), then by outcome_id, which is '
  'random.';
comment on column network.shared_answers.created_at is
  'Bookkeeping. Not readable by a signed-in person: it is the instant of the save that shared the '
  'line.';
comment on column network.shared_answers.search is
  'The line prepared for word search. Find help matches it with websearch_to_tsquery(''english'', '
  '...).';

create index shared_answers_topic_id_shared_on_idx
  on network.shared_answers (topic_id, shared_on desc, outcome_id);
create index shared_answers_search_idx on network.shared_answers using gin (search);

-- ---------------------------------------------------------------------------------------------
-- Closing a blocker
-- ---------------------------------------------------------------------------------------------

create function network.check_outcome_helper()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.helped_by_person_id is not null
    and not exists (
      select 1
      from network.replies r
      where r.blocker_id = new.blocker_id and r.helper_id = new.helped_by_person_id
    )
    and not exists (
      select 1
      from network.call_offers o
      where o.blocker_id = new.blocker_id and o.helper_id = new.helped_by_person_id
    ) then
    raise exception 'helped_by_not_a_helper' using errcode = 'P0001';
  end if;

  return new;
end
$$;

comment on function network.check_outcome_helper() is
  'Trigger, F11: "who helped" must be a founder who replied or offered a call on this blocker '
  '(helped_by_not_a_helper).';

create trigger outcomes_check_helper
  before insert on network.outcomes
  for each row execute function network.check_outcome_helper();

-- SECURITY DEFINER, on purpose. No person has write access to blockers.status, shared_blockers,
-- sharing_log, shared_answers or "solved" rows in been_there, so that none of them can be
-- written without an outcome behind it. This trigger is their only writer when a blocker
-- closes. It touches our own tables only and returns nothing to the caller.
--
-- L5: it takes the topic list's lock BEFORE it changes the blocker, and reads the blocker's
-- topic after that. A merge of that topic (network.merge_topic) holds the same lock while it
-- moves the rows, so the answer and the been-there row written here always carry the topic the
-- blocker ends up under, never one that was merged away a moment earlier. Lock before row, in
-- that order, is also what keeps a monthly Submit that closes one blocker and adds another from
-- deadlocking with a merge (docs/database.md, section 9, "Concurrency").
create function network.close_blocker_for_outcome()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_topic_id text;
  v_sharing_choice text;
begin
  perform network.lock_topic_list();

  update network.blockers
  set status = new.final_status, closed_at = new.closed_at
  where id = new.blocker_id and status = 'open'
  returning topic_id, sharing_choice into v_topic_id, v_sharing_choice;

  if not found then
    raise exception 'blocker_already_closed' using errcode = 'P0001';
  end if;

  update network.shared_blockers
  set is_open = false
  where blocker_id = new.blocker_id;

  insert into network.sharing_log (blocker_id, person_id, event, sharing_choice, logged_at)
  values (new.blocker_id, new.closed_by_person_id, 'taken_down', v_sharing_choice, new.closed_at);

  insert into network.blocker_status_log (
    blocker_id, status, update_month, tapped_by_person_id, tapped_at
  )
  values (
    new.blocker_id, new.final_status, new.update_month, new.closed_by_person_id, new.closed_at
  );

  if new.is_shared then
    -- The day only. The instant stays on the private row (outcomes.closed_at).
    insert into network.shared_answers (outcome_id, topic_id, what_helped, shared_on)
    values (new.id, v_topic_id, new.what_helped, network.atlantic_day(new.closed_at));
  end if;

  -- Spec 03 R2: solving a blocker means the founder has been through its topic.
  -- Not in the drafts: "Solved with a founder's help" is counted the same as "Solved". Both
  -- offer "What helped?" (spec 01 B-9), so both leave the founder with something to pass on.
  if new.final_status in ('solved', 'solved_with_help') then
    insert into network.been_there (person_id, topic_id, source, source_blocker_id, happened_at)
    values (new.closed_by_person_id, v_topic_id, 'solved', new.blocker_id, new.closed_at)
    on conflict on constraint been_there_one_per_person_topic_and_source do nothing;
  end if;

  return null;
end
$$;

comment on function network.close_blocker_for_outcome() is
  'Trigger: an outcome closes its blocker. Sets the final status and closed_at, takes the shared '
  'part off the board, logs the take-down and the status, publishes the "What helped?" line if '
  'shared, and adds the "solved" been-there row. Takes the topic list''s lock first (L5). Raises '
  'blocker_already_closed. Owner''s rights: see the comment above it.';

create trigger outcomes_close_their_blocker
  after insert on network.outcomes
  for each row execute function network.close_blocker_for_outcome();

revoke all on function network.check_outcome_helper() from public;
revoke all on function network.close_blocker_for_outcome() from public;

-- ---------------------------------------------------------------------------------------------
-- Grants and row rules
-- ---------------------------------------------------------------------------------------------

grant select on network.outcomes to authenticated;
-- created_at is the database's own bookkeeping, so it is left out of what a person may set.
grant insert (
  id, blocker_id, final_status, helped_by_person_id, what_helped, is_shared, closed_by_person_id,
  update_month, closed_at
) on network.outcomes to authenticated;

-- Column by column, without created_at: see the top of this file. With no table-wide grant the
-- hidden system columns (xmin, ctid) are refused too.
grant select (outcome_id, topic_id, what_helped, shared_on, search)
  on network.shared_answers to authenticated;

alter table network.outcomes enable row level security;
alter table network.shared_answers enable row level security;

create policy outcomes_read_by_whoever_reads_the_blocker on network.outcomes
  for select to authenticated
  using (exists (select 1 from network.blockers b where b.id = outcomes.blocker_id));

create policy outcomes_given_by_own_founders on network.outcomes
  for insert to authenticated
  with check (
    closed_by_person_id = (select auth.uid())
    and (select network.my_role()) = 'founder'
    and (select network.has_network_access())
    and exists (
      select 1
      from network.blockers b
      where b.id = outcomes.blocker_id and b.company_id = (select network.my_company_id())
    )
  );

create policy shared_answers_read_by_everyone_with_the_network on network.shared_answers
  for select to authenticated
  using ((select network.has_network_access()));
