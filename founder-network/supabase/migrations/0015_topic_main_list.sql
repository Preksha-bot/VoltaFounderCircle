-- =============================================================================================
-- 0015  Laura's main list: a topic a founder or the AI adds waits for Volta staff
--
-- The product owner's change of 30 Nov to how topics are picked (CONTRACTS section 13):
--   * a blocker has a TOPIC (the broad topic, for example Sales) and a SUBTOPIC (the specific
--     topic, for example First paying customer). The table is unchanged in shape: one row per
--     subtopic, carrying its topic as broad_name (migration 0005);
--   * a founder may type a topic of their own ("Something else") and a subtopic of their own,
--     and the AI step may offer a new subtopic. Each is saved with the blocker, as before
--     (network.resolve_blocker_topic, migration 0011), and is the blocker's heading at once;
--   * what a person adds is NOT on Laura's main list. Founders and the AI step are offered the
--     main list only. A new topic waits in "New topics" on the staff dashboard; a new subtopic
--     under a topic of the main list waits in the "subtopic pile". Volta staff add one to the
--     main list with network.list_topic, or rename or merge it as before (migration 0013).
--
-- One column says which rows are on the main list: is_listed. Every row that exists when this
-- file runs keeps its place on the list (they were all offered to founders until now), and so
-- does every row the seed script or a job writes. A row a signed-in person adds is never listed:
-- the trigger of migration 0005 sets it, and the row rule refuses anything else.
--
-- Nothing here changes who may read the table: every founder with the network reads every row,
-- listed or not, because a blocker under a new subtopic shows that subtopic as its heading.
-- =============================================================================================

alter table network.topics add column is_listed boolean not null default true;

comment on column network.topics.is_listed is
  'True when the topic is on Laura''s main list: offered to founders behind "Change" and sent to '
  'the AI step. False for a topic or subtopic a founder typed or accepted from the AI step, until '
  'Volta staff add it to the list (network.list_topic). A row that is not listed still names its '
  'blockers'' heading. Says nothing about who added it (D4).';

create index topics_waiting_idx on network.topics (added_on) where not is_listed and is_active;

grant select (is_listed) on network.topics to authenticated;

-- ---------------------------------------------------------------------------------------------
-- A topic added by a person waits off the main list
-- ---------------------------------------------------------------------------------------------

-- Migration 0005's trigger function, with one more line: a row a signed-in person adds is not
-- listed. Everything else it did is unchanged.
create or replace function network.tidy_topic_added_by_a_person()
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
  -- 30 Nov: what a person adds waits for Volta staff before it joins the main list.
  new.is_listed := false;

  return new;
end
$$;

comment on function network.tidy_topic_added_by_a_person() is
  'Trigger, D2: a topic added by a signed-in person has its names trimmed, takes the spelling of '
  'the broad topic it matches, goes last in the list, and is not on the main list until Volta '
  'staff add it (30 Nov).';

drop policy topics_added_by_founders on network.topics;

create policy topics_added_by_founders on network.topics
  for insert to authenticated
  with check (
    (select network.my_role()) = 'founder'
    and (select network.has_network_access())
    and origin = 'added'
    and is_active
    and not is_catch_all
    and not is_listed
  );

-- ---------------------------------------------------------------------------------------------
-- Volta staff add a waiting topic to the main list
-- ---------------------------------------------------------------------------------------------

alter table network.topic_changes drop constraint topic_changes_kind_is_known;
alter table network.topic_changes
  add constraint topic_changes_kind_is_known check (kind in ('renamed', 'merged', 'listed'));

comment on column network.topic_changes.kind is
  'renamed, merged, or listed (added to the main list by Volta staff: network.list_topic).';

-- The table's own comment (migration 0005) named two writers; list_topic is the third.
comment on table network.topic_changes is
  'Every change Volta staff make to a topic: an addition to the main list, a rename, a merge. '
  'Who, when, from, to. Readable by Volta staff only. Written by network.list_topic, '
  'network.rename_topic and network.merge_topic and by nothing else: no signed-in person and no '
  'job has write access.';

-- SECURITY DEFINER for the same reason as network.rename_topic (migration 0013): no person has
-- update rights on network.topics or write rights on network.topic_changes, so this function is
-- the only way a row joins the main list. It checks the caller's role first, writes our own
-- tables only, takes the time as a parameter and returns a boolean, never a row.
create function network.list_topic(p_topic_id text, p_now timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_topic record;
begin
  if (select network.my_role()) is distinct from 'staff' then
    raise exception 'staff_only' using errcode = 'P0001';
  end if;

  if p_now is null or p_topic_id is null then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  perform network.lock_topic_list();

  select t.broad_name, t.specific_name, t.is_active, t.is_listed into v_topic
  from network.topics t
  where t.id = p_topic_id;

  if not found then
    raise exception 'topic_not_found' using errcode = 'P0001';
  end if;

  if not v_topic.is_active then
    raise exception 'topic_not_active' using errcode = 'P0001';
  end if;

  -- A second press: it is on the list already, so nothing to do and nothing to log.
  if v_topic.is_listed then
    return false;
  end if;

  update network.topics set is_listed = true where id = p_topic_id;

  insert into network.topic_changes (
    kind, topic_id, from_broad_name, from_specific_name, to_broad_name, to_specific_name,
    changed_by_person_id, changed_at
  )
  values (
    'listed', p_topic_id, v_topic.broad_name, v_topic.specific_name, v_topic.broad_name,
    v_topic.specific_name, (select auth.uid()), p_now
  );

  return true;
end
$$;

comment on function network.list_topic(text, timestamptz) is
  'Volta staff add a topic or subtopic that a founder or the AI step added to the main list, so it '
  'is offered to every founder and to the AI step (30 Nov). Returns true when it joined the list, '
  'false for a repeat. Raises staff_only, invalid_payload, topic_not_found, topic_not_active. '
  'Logged in network.topic_changes as listed.';

revoke all on function network.list_topic(text, timestamptz) from public;
grant execute on function network.list_topic(text, timestamptz) to authenticated;
