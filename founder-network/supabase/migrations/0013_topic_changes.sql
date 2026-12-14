-- =============================================================================================
-- 0013  Volta staff keep, rename or merge a topic that was added
--
-- A blocker that fits no topic adds one to the list straight away (ASSUMPTIONS D2). Laura's flag
-- email then lists each new topic with the blocker it came from, and she can keep it, rename
-- it, or merge it into another topic (ASSUMPTIONS D5, D6; Laura 20 Nov, L5).
--
--   network.rename_topic    gives an added topic other names. Its id stays.
--   network.merge_topic     moves everything under an added topic to another topic and takes
--                           the merged topic out of the list.
--
-- Keeping a topic needs nothing: it is already on the list. Each rename and merge is recorded
-- in network.topic_changes (migration 0005): who, when, from, to.
--
-- "The blocker a topic came from" is not stored anywhere. Every founder reads the topic list,
-- so a topic row says nothing about who caused it (D4). Staff work it out: the earliest blocker
-- posted under the topic (docs/database.md, section 8). When two founders are offered the same
-- new name in one morning, the first to submit adds the topic and the second is placed in it,
-- so the earliest blocker under it is the first founder's: the one it came from.
--
-- Both functions are for people with the STAFF role only (not coaches). Both are SECURITY
-- DEFINER, on purpose: no person has update rights on network.topics, network.blockers,
-- network.shared_blockers, network.shared_answers or another founder's network.been_there, and
-- none may write network.topic_changes, so that these two functions are the only way any of
-- them changes for a rename or a merge. Each checks the caller's role first, reads and writes
-- our own tables only, takes the time as a parameter and returns counts, never a row.
--
-- A merge is the ONE sanctioned way a posted blocker's topic changes (B12). How the lock on a
-- blocker lets it through, and nobody else, is explained in migration 0006, "The one way a
-- topic changes on a posted blocker".
--
-- Reasons the two functions give: staff_only, invalid_payload, topic_not_found,
-- starting_topic_is_fixed, topic_not_active, topic_merge_needs_two_topics. A rename to a name
-- another topic has breaks the unique index topics_specific_name_is_unique (D3), and one that
-- is too long breaks topics_broad_name_length or topics_specific_name_length.
-- =============================================================================================

-- ---------------------------------------------------------------------------------------------
-- Rename a topic that was added
-- ---------------------------------------------------------------------------------------------

create function network.rename_topic(
  p_topic_id text,
  p_broad_name text,
  p_specific_name text,
  p_now timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_topic record;
  v_broad_name text := network.collapse_spaces(p_broad_name);
  v_specific_name text := network.collapse_spaces(p_specific_name);
  v_known_broad_name text;
begin
  if (select network.my_role()) is distinct from 'staff' then
    raise exception 'staff_only' using errcode = 'P0001';
  end if;

  if p_now is null or coalesce(v_broad_name, '') = '' or coalesce(v_specific_name, '') = '' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  perform network.lock_topic_list();

  select t.broad_name, t.specific_name, t.origin, t.is_active, t.is_catch_all into v_topic
  from network.topics t
  where t.id = p_topic_id;

  if not found then
    raise exception 'topic_not_found' using errcode = 'P0001';
  end if;

  -- The starting list is Laura's own (D1) and the AI step's word rules are written against it.
  if v_topic.origin <> 'added' or v_topic.is_catch_all then
    raise exception 'starting_topic_is_fixed' using errcode = 'P0001';
  end if;

  if not v_topic.is_active then
    raise exception 'topic_not_active' using errcode = 'P0001';
  end if;

  -- D2, as for a topic a founder adds: under a current broad topic where the name matches one,
  -- spelt the way it already is.
  select t.broad_name into v_known_broad_name
  from network.topics t
  where t.id <> p_topic_id
    and network.normalise_topic_name(t.broad_name) = network.normalise_topic_name(v_broad_name)
  order by t.sort_order
  limit 1;

  v_broad_name := coalesce(v_known_broad_name, v_broad_name);

  -- A second press, or a rename to what it is already called: nothing to do, nothing to log.
  if v_broad_name = v_topic.broad_name and v_specific_name = v_topic.specific_name then
    return false;
  end if;

  update network.topics
  set broad_name = v_broad_name, specific_name = v_specific_name
  where id = p_topic_id;

  insert into network.topic_changes (
    kind, topic_id, from_broad_name, from_specific_name, to_broad_name, to_specific_name,
    changed_by_person_id, changed_at
  )
  values (
    'renamed', p_topic_id, v_topic.broad_name, v_topic.specific_name, v_broad_name,
    v_specific_name, (select auth.uid()), p_now
  );

  return true;
end
$$;

comment on function network.rename_topic(text, text, text, timestamptz) is
  'L5. Volta staff give an added topic another broad name, another name of its own, or both. The '
  'topic''s id stays, so nothing under it moves. Names are tidied as for a topic a founder adds '
  '(D2). Returns true when something changed, false for a repeat. Raises staff_only, '
  'invalid_payload, topic_not_found, starting_topic_is_fixed (a starting-list topic or "Something '
  'else"), topic_not_active; a name another topic has breaks topics_specific_name_is_unique (D3). '
  'Logged in network.topic_changes. Owner''s rights: see the top of this file.';

-- ---------------------------------------------------------------------------------------------
-- Merge a topic that was added into another topic
-- ---------------------------------------------------------------------------------------------

create function network.merge_topic(p_topic_id text, p_into_topic_id text, p_now timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_topic record;
  v_into record;
  v_change_id uuid := gen_random_uuid();
  v_blockers_moved integer;
  v_shared_answers_moved integer;
  v_been_there_moved integer;
  v_been_there_dropped integer;
  v_dropped_now integer;
begin
  if (select network.my_role()) is distinct from 'staff' then
    raise exception 'staff_only' using errcode = 'P0001';
  end if;

  if p_now is null or p_topic_id is null or p_into_topic_id is null then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  if p_topic_id = p_into_topic_id then
    raise exception 'topic_merge_needs_two_topics' using errcode = 'P0001';
  end if;

  -- Every save of a new blocker takes this lock before it reads its topic (migration 0011), so
  -- no blocker can land under the topic between the move below and the end of this transaction.
  perform network.lock_topic_list();

  select t.broad_name, t.specific_name, t.origin, t.is_active, t.is_catch_all,
         t.merged_into_topic_id
  into v_topic
  from network.topics t
  where t.id = p_topic_id;

  if not found then
    raise exception 'topic_not_found' using errcode = 'P0001';
  end if;

  select t.broad_name, t.specific_name, t.is_active into v_into
  from network.topics t
  where t.id = p_into_topic_id;

  if not found then
    raise exception 'topic_not_found' using errcode = 'P0001';
  end if;

  -- A second press of the same merge: already done, nothing to move, nothing to log.
  if v_topic.merged_into_topic_id = p_into_topic_id then
    return jsonb_build_object(
      'was_merged', false,
      'blockers_moved', 0,
      'shared_answers_moved', 0,
      'been_there_moved', 0,
      'been_there_dropped', 0
    );
  end if;

  if v_topic.origin <> 'added' or v_topic.is_catch_all then
    raise exception 'starting_topic_is_fixed' using errcode = 'P0001';
  end if;

  -- The topic merged into stays on the list, so it must be on it; and a topic that was already
  -- merged somewhere else has nothing left to move.
  if not v_topic.is_active or not v_into.is_active then
    raise exception 'topic_not_active' using errcode = 'P0001';
  end if;

  -- From here until is_in_progress is set back to false, the two lock triggers of migration
  -- 0006 let this pair of topics through.
  insert into network.topic_changes (
    id, kind, topic_id, into_topic_id, from_broad_name, from_specific_name, to_broad_name,
    to_specific_name, changed_by_person_id, changed_at, is_in_progress
  )
  values (
    v_change_id, 'merged', p_topic_id, p_into_topic_id, v_topic.broad_name,
    v_topic.specific_name, v_into.broad_name, v_into.specific_name, (select auth.uid()), p_now,
    true
  );

  update network.blockers set topic_id = p_into_topic_id where topic_id = p_topic_id;
  get diagnostics v_blockers_moved = row_count;

  update network.shared_blockers set topic_id = p_into_topic_id where topic_id = p_topic_id;

  update network.shared_answers set topic_id = p_into_topic_id where topic_id = p_topic_id;
  get diagnostics v_shared_answers_moved = row_count;

  -- been_there has one row per person, topic and source. Where a founder has a row under both
  -- topics for the same source, one is kept: the earlier one, which is when they first went
  -- through it. On a tie the row already under the topic merged into stays.
  delete from network.been_there merged
  using network.been_there kept
  where merged.topic_id = p_topic_id
    and kept.topic_id = p_into_topic_id
    and kept.person_id = merged.person_id
    and kept.source = merged.source
    and kept.happened_at <= merged.happened_at;
  get diagnostics v_been_there_dropped = row_count;

  delete from network.been_there later
  using network.been_there earlier
  where later.topic_id = p_into_topic_id
    and earlier.topic_id = p_topic_id
    and earlier.person_id = later.person_id
    and earlier.source = later.source;
  get diagnostics v_dropped_now = row_count;
  v_been_there_dropped := v_been_there_dropped + v_dropped_now;

  update network.been_there set topic_id = p_into_topic_id where topic_id = p_topic_id;
  get diagnostics v_been_there_moved = row_count;

  -- The merged topic leaves the list and points at where its rows went. Topics merged into it
  -- earlier are moved on too, so a merged topic always points at one that is not merged.
  update network.topics
  set is_active = false, merged_into_topic_id = p_into_topic_id
  where id = p_topic_id or merged_into_topic_id = p_topic_id;

  update network.topic_changes set is_in_progress = false where id = v_change_id;

  return jsonb_build_object(
    'was_merged', true,
    'blockers_moved', v_blockers_moved,
    'shared_answers_moved', v_shared_answers_moved,
    'been_there_moved', v_been_there_moved,
    'been_there_dropped', v_been_there_dropped
  );
end
$$;

comment on function network.merge_topic(text, text, timestamptz) is
  'L5. Volta staff merge an added topic into another active topic: its blockers, their shared '
  'parts, its shared answers and its been-there rows move there (one been-there row is kept '
  'where a founder had one under both), and the merged topic becomes inactive and points at the '
  'other. The one sanctioned way a posted blocker''s topic changes. Returns {"was_merged": '
  'boolean, "blockers_moved": n, "shared_answers_moved": n, "been_there_moved": n, '
  '"been_there_dropped": n}; was_merged is false for a repeat of a merge already made. Raises '
  'staff_only, invalid_payload, topic_merge_needs_two_topics, topic_not_found, '
  'starting_topic_is_fixed, topic_not_active. Logged in network.topic_changes. Owner''s rights: '
  'see the top of this file.';

revoke all on function network.rename_topic(text, text, text, timestamptz) from public;
revoke all on function network.merge_topic(text, text, timestamptz) from public;

-- Signed-in people only, and each function refuses anyone who is not staff. The jobs
-- (service_role) have no reason to rename or merge a topic, so they cannot.
grant execute on function network.rename_topic(text, text, text, timestamptz) to authenticated;
grant execute on function network.merge_topic(text, text, timestamptz) to authenticated;
