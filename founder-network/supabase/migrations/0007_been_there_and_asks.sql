-- =============================================================================================
-- 0007  Who has "been there", and the asks sent to them
--
--   network.been_there   a founder has been through a topic, and how we know (F6, spec 03 R1-R4).
--   network.asks         one personal ask in a weekly digest (F7).
--
-- been_there is worked out from what founders do, never filled in on a form (spec 03 R1):
--   * solved   they closed a blocker on the topic as solved      -> written by the database
--                                                                  (migration 0009)
--   * replied  they sent a reply or a call offer on the topic    -> written by the database
--                                                                  (migration 0008)
--   * tapped   they tapped "I've been through this" on a card    -> inserted by the founder
-- A founder can have been through a topic by more than one route, so there is one row per
-- founder, topic and route. Matching orders candidates by their strongest route: solved, then
-- replied, then tapped (ASSUMPTIONS E5).
--
-- A topic that was merged into another holds no been-there row (Laura 20 Nov, L5): the reason
-- given is topic_was_merged.
--
-- asks are written by the weekly digest job only. The helper reads their own asks and answers
-- them. The asker never sees an ask row, only the count kept on their blocker
-- (blockers.asks_sent_count), so nobody can tell who passed (spec 03 R15).
-- =============================================================================================

-- ---------------------------------------------------------------------------------------------
-- network.been_there
-- ---------------------------------------------------------------------------------------------

create table network.been_there (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null,
  topic_id text not null references network.topics (id) on delete restrict,
  source text not null,
  source_blocker_id uuid references network.blockers (id) on delete set null,
  happened_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint been_there_source_is_known check (source in ('solved', 'replied', 'tapped')),
  constraint been_there_one_per_person_topic_and_source unique (person_id, topic_id, source)
);

comment on table network.been_there is
  'A founder has been through a topic, and how we know. Readable and removable by that founder '
  'only (their list in Settings); the matching job reads all of it. The founder inserts "tapped" '
  'rows; "solved" and "replied" rows are written by the database.';
comment on column network.been_there.person_id is 'The founder (network.current_person.person_id).';
comment on column network.been_there.source is
  'How we know: solved (closed a blocker of their own on this topic as solved), replied (sent a '
  'reply or a call offer on one), tapped ("I''ve been through this").';
comment on column network.been_there.source_blocker_id is
  'The blocker the record came from, so an ask can say exactly why this founder was asked (E7, '
  'rule 5). Null for seeded history and once that blocker is deleted.';
comment on column network.been_there.happened_at is
  'When it happened. The ask''s "Why you" line names the month.';

create index been_there_topic_id_idx on network.been_there (topic_id);
create index been_there_source_blocker_id_idx on network.been_there (source_blocker_id);

-- L5. A topic that Volta staff merged into another holds nothing: its been-there rows moved
-- with it (network.merge_topic, migration 0013). This keeps it that way for every writer: a
-- founder's tap, the triggers that write "solved" and "replied" rows, the seed and the jobs.
-- It takes the topic list's lock first, as a merge does, so a tap made in the same moment as a
-- merge waits for it and is then refused, instead of leaving a row behind under the merged
-- topic where matching would never look.
create function network.refuse_been_there_under_a_merged_topic()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform network.lock_topic_list();

  if exists (
    select 1
    from network.topics t
    where t.id = new.topic_id and t.merged_into_topic_id is not null
  ) then
    raise exception 'topic_was_merged' using errcode = 'P0001';
  end if;

  return new;
end
$$;

comment on function network.refuse_been_there_under_a_merged_topic() is
  'Trigger, L5: a been-there row cannot be saved under a topic that was merged into another '
  '(topic_was_merged). Takes the topic list''s lock, so it cannot overlap a merge.';

create trigger been_there_refuse_a_merged_topic
  before insert on network.been_there
  for each row execute function network.refuse_been_there_under_a_merged_topic();

revoke all on function network.refuse_been_there_under_a_merged_topic() from public;

grant select, delete on network.been_there to authenticated;
-- created_at is the database's own bookkeeping, so it is left out of what a person may set.
grant insert (id, person_id, topic_id, source, source_blocker_id, happened_at)
  on network.been_there to authenticated;

alter table network.been_there enable row level security;

create policy been_there_read_by_owner on network.been_there
  for select to authenticated
  using (person_id = (select auth.uid()) and (select network.has_network_access()));

-- "I've been through this": the tap must point at a shared blocker of another company that the
-- founder can read, and record that blocker's own topic. A founder cannot claim "solved" or
-- "replied": those rows come only from what they actually did.
create policy been_there_tapped_by_owner on network.been_there
  for insert to authenticated
  with check (
    person_id = (select auth.uid())
    and source = 'tapped'
    and (select network.my_role()) = 'founder'
    and (select network.has_network_access())
    and exists (
      select 1
      from network.shared_blockers s
      where s.blocker_id = been_there.source_blocker_id
        and s.topic_id = been_there.topic_id
    )
    -- The base table shows a founder only their own company's blockers, so a hit means "ours".
    and not exists (
      select 1 from network.blockers b where b.id = been_there.source_blocker_id
    )
  );

-- Spec 03 R4: the founder can change their list in Settings. Removing is the only change.
create policy been_there_removed_by_owner on network.been_there
  for delete to authenticated
  using (person_id = (select auth.uid()) and (select network.has_network_access()));

-- ---------------------------------------------------------------------------------------------
-- network.asks
-- ---------------------------------------------------------------------------------------------

create table network.asks (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references network.blockers (id) on delete cascade,
  helper_id uuid not null,
  week text not null,
  asked_at timestamptz not null,
  answer text not null default 'none',
  answered_at timestamptz,
  created_at timestamptz not null default now(),
  constraint asks_week_format check (week ~ '^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$'),
  constraint asks_answer_is_known check (answer in ('none', 'can_help', 'not_this_time')),
  constraint asks_answered_at_matches_answer check ((answer = 'none') = (answered_at is null)),
  -- A helper is asked about a blocker once (ASSUMPTIONS E4). Also serves look-ups by blocker.
  constraint asks_one_per_blocker_and_helper unique (blocker_id, helper_id)
);

comment on table network.asks is
  'One ask put to one founder in one weekly digest. Written by the digest job only. Readable by '
  'the helper who was asked; the asker sees only blockers.asks_sent_count.';
comment on column network.asks.helper_id is
  'The founder who was asked (network.current_person.person_id).';
comment on column network.asks.week is
  'The ISO week of the digest the ask went out in, in UTC, for example 2026-W47 (E3).';
comment on column network.asks.asked_at is
  'When the ask was sent. The cap of 2 asks a month per helper is counted on this (E2).';
comment on column network.asks.answer is
  'none until the helper answers; then can_help or not_this_time. Nobody but the helper is told '
  '(spec 03 R15).';
comment on column network.asks.answered_at is
  'When the helper answered. For can_help this is "when they said I can help".';

create index asks_helper_id_asked_at_idx on network.asks (helper_id, asked_at desc);
create index asks_week_idx on network.asks (week);

-- Privacy rule 1: an ask carries the blocker's headline into another founder's email, so it may
-- only ever be made for a blocker that is shared and still open (ASSUMPTIONS E9).
create function network.check_ask_is_for_an_open_shared_blocker()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from network.blockers b
    where b.id = new.blocker_id
      and b.status = 'open'
      and b.sharing_choice <> 'volta_only'
  ) then
    raise exception 'ask_needs_an_open_shared_blocker' using errcode = 'P0001';
  end if;

  return new;
end
$$;

comment on function network.check_ask_is_for_an_open_shared_blocker() is
  'Trigger, E9: an ask can only be made for a blocker that is shared and open '
  '(ask_needs_an_open_shared_blocker).';

create trigger asks_check_blocker
  before insert on network.asks
  for each row execute function network.check_ask_is_for_an_open_shared_blocker();

create function network.count_ask_on_blocker()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update network.blockers
  set asks_sent_count = asks_sent_count + 1
  where id = new.blocker_id;

  return null;
end
$$;

comment on function network.count_ask_on_blocker() is
  'Trigger: keeps blockers.asks_sent_count, the only thing the asker sees of the asks.';

create trigger asks_count_on_blocker
  after insert on network.asks
  for each row execute function network.count_ask_on_blocker();

-- An ask is answered once. Saying the same thing again changes nothing (the Confirm page can be
-- pressed twice: ASSUMPTIONS H4). The one change allowed afterwards is from "Not this time" to
-- "I can help": that tap needs sign-in, and H4 says an answer given from the email can be
-- changed after signing in. "I can help" is never taken back.
create function network.keep_ask_answered_once()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.blocker_id, new.helper_id, new.week, new.asked_at)
    is distinct from (old.id, old.blocker_id, old.helper_id, old.week, old.asked_at) then
    raise exception 'ask_is_locked' using errcode = 'P0001';
  end if;

  if new.answer = old.answer then
    new.answered_at := old.answered_at;
    return new;
  end if;

  if old.answer = 'can_help' or new.answer = 'none' then
    raise exception 'ask_already_answered' using errcode = 'P0001';
  end if;

  return new;
end
$$;

comment on function network.keep_ask_answered_once() is
  'Trigger: an ask''s facts never change (ask_is_locked); its answer is given once, a repeat of '
  'the same answer is harmless, and only not_this_time may later become can_help '
  '(ask_already_answered).';

create trigger asks_keep_answered_once
  before update on network.asks
  for each row execute function network.keep_ask_answered_once();

revoke all on function network.check_ask_is_for_an_open_shared_blocker() from public;
revoke all on function network.count_ask_on_blocker() from public;
revoke all on function network.keep_ask_answered_once() from public;

grant select on network.asks to authenticated;
grant update (answer, answered_at) on network.asks to authenticated;

alter table network.asks enable row level security;

create policy asks_read_by_helper on network.asks
  for select to authenticated
  using (helper_id = (select auth.uid()) and (select network.has_network_access()));

create policy asks_answered_by_helper on network.asks
  for update to authenticated
  using (helper_id = (select auth.uid()) and (select network.has_network_access()))
  with check (helper_id = (select auth.uid()));
