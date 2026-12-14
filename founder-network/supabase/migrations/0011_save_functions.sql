-- =============================================================================================
-- 0011  The save functions: one database call per use case
--
--   network.submit_update_with_blockers(...)  the monthly update's final Submit    (spec 08 S6)
--   network.post_blocker(...)                 adding a blocker during the month    (spec 01 B-1)
--   network.set_blocker_status(...)           a status tap or a take-down     (spec 01 B-2, B-4)
--
-- Each runs in the caller's transaction and with the CALLER'S rights (security invoker), so
-- every row rule, constraint and trigger of the earlier migrations applies to what it writes.
-- Any error aborts the whole call: nothing is half saved (S6, S8).
--
-- Each is safe to call twice with the same input (S9): a blocker's id is made in the page and
-- an id that is already saved is skipped; a status tap already logged is skipped; a topic that
-- exists is reused. A repeat writes nothing and logs nothing.
--
-- Time is a parameter (p_now). These functions never call now() for a business date, so the
-- prototype's clock and the tests' fixed clock decide what "today" is. The database does not
-- check p_now against its own clock: see "Business dates" in docs/database.md, section 13,
-- before the schema is exposed to anything but our own server.
--
-- THE TWO PAYLOAD SHAPES (jsonb), used by all three functions:
--
--   A new blocker, exactly as the founder left it on the preview card:
--     {
--       "id":              uuid, made in the page,
--       "original_text":   text, what the founder typed            (1 to 2000 characters),
--       "headline":        text                                    (1 to 120),
--       "wording":         text                                    (1 to 2000),
--       "removed_items":   [text, ...]     optional, the "We took out" list,
--       "would_help":      text or null    optional                (up to 200),
--       "topic_id":        text            EITHER the id of a topic on the list,
--       "new_topic":       { "broad_name": text, "specific_name": text, "example": text or null }
--                                          OR a topic to add (never both),
--       "topic_set_by":    "ai" | "rules" | "founder",
--       "topic_certainty": "placed" | "not_sure" | "picked",
--       "anonymity":       "yes" | "partly" | "no" | "not_checked"  (not_checked: the AI
--                                          step gave no answer, ASSUMPTIONS C8),
--       "is_personal":     boolean         optional, false when absent,
--       "sharing_choice":  "with_name" | "without_name" | "volta_only"
--     }
--
--   A status tap on an open blocker of the caller's company:
--     {
--       "blocker_id": uuid,
--       "status":     "still_stuck" | "solved" | "solved_with_help" | "no_longer_priority",
--       "tap_id":     uuid             optional, made in the page: a repeated "Still stuck"
--                                      with the same tap_id is logged once,
--       "outcome":    {                optional, read only for the three final statuses
--         "helped_by_person_id": uuid or null   only with solved_with_help,
--         "what_helped":         text or null   up to 500 characters; only with solved or
--                                               solved_with_help,
--         "share_what_helped":   boolean        false when absent; true needs a line
--       }
--     }
--
-- WHAT THEY RETURN (jsonb, except set_blocker_status, which returns a boolean):
--
--   A saved blocker:
--     { "blocker_id": uuid, "was_inserted": boolean, "topic_id": text, "topic_was_added": boolean }
--
--   submit_update_with_blockers:
--     {
--       "new_blockers":        [a saved blocker, ...],
--       "status_taps_applied": integer,
--       "update_was_recorded": boolean   false when a co-founder's update for the month was
--                                        already in: the blockers and taps are saved, the
--                                        caller's update answers are not (spec 08 S8)
--     }
--
-- Reasons these functions raise themselves: founders_only, network_not_enabled,
-- invalid_payload, topic_not_found, blocker_id_taken, blocker_not_found, blocker_already_closed.
-- Reasons that come up from the rules underneath: blocker_cap_reached, helped_by_not_a_helper,
-- founder_not_found, update_needs_a_founder, and the name of any check or unique constraint
-- that is broken (for example blockers_headline_length, outcomes_shared_needs_a_line,
-- outcomes_what_helped_needs_solved).
-- =============================================================================================

-- ---------------------------------------------------------------------------------------------
-- Shared pieces
-- ---------------------------------------------------------------------------------------------

create function network.require_founder_with_network()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if (select network.my_role()) is distinct from 'founder' then
    raise exception 'founders_only' using errcode = 'P0001';
  end if;

  if not (select network.has_network_access()) then
    raise exception 'network_not_enabled' using errcode = 'P0001';
  end if;
end
$$;

comment on function network.require_founder_with_network() is
  'Refuses the call unless the signed-in person is a founder (founders_only) who has the network '
  '(network_not_enabled). The row rules would refuse too; this gives the two cases a name.';

create function network.is_uuid(p_value text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    p_value ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
    false
  )
$$;

comment on function network.is_uuid(text) is
  'True when the text is written as a uuid. Lets a payload be refused with invalid_payload instead '
  'of a cast error.';

-- D2, D3. Finds the topic a new blocker goes under, adding it to the list when the card
-- carried a new one. Called only from network.save_new_blocker.
--
-- L5: a topic that Volta staff merged into another holds nothing, so a card that names it (a
-- page left open across the merge) or carries its name as a new topic (an offer made before
-- the merge) is saved under the topic it was merged into. The topic list's lock is taken
-- before the topic is read, so a save and a merge of the same topic run one after the other.
create function network.resolve_blocker_topic(
  p_new_blocker jsonb,
  p_now timestamptz,
  out resolved_topic_id text,
  out was_added boolean
)
language plpgsql
set search_path = ''
as $$
declare
  v_new_topic jsonb := nullif(p_new_blocker -> 'new_topic', 'null'::jsonb);
  v_given_topic_id jsonb := nullif(p_new_blocker -> 'topic_id', 'null'::jsonb);
  v_specific_name text;
  v_broad_name text;
  v_base_id text;
  v_suffix integer := 1;
begin
  was_added := false;

  if (v_given_topic_id is null) = (v_new_topic is null) then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  -- One save reads or adds a topic at a time. So two founders who accept the same new name
  -- minutes apart cannot both get past the look-up below (spec 02 A4.14; the unique index on
  -- the name is the backstop), and no blocker lands under a topic that is being merged away.
  perform network.lock_topic_list();

  if v_given_topic_id is not null then
    select coalesce(t.merged_into_topic_id, t.id) into resolved_topic_id
    from network.topics t
    where t.id = p_new_blocker ->> 'topic_id';

    if not found then
      raise exception 'topic_not_found' using errcode = 'P0001';
    end if;
    return;
  end if;

  v_specific_name := network.collapse_spaces(v_new_topic ->> 'specific_name');
  v_broad_name := network.collapse_spaces(v_new_topic ->> 'broad_name');
  if coalesce(v_specific_name, '') = '' or coalesce(v_broad_name, '') = '' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  -- D3: names are compared ignoring capitals and spacing. The first founder to submit adds the
  -- topic; the next is placed in it.
  select coalesce(t.merged_into_topic_id, t.id) into resolved_topic_id
  from network.topics t
  where network.normalise_topic_name(t.specific_name)
    = network.normalise_topic_name(v_specific_name);

  if found then
    return;
  end if;

  v_base_id := network.topic_slug(v_specific_name);
  resolved_topic_id := v_base_id;
  while exists (select 1 from network.topics t where t.id = resolved_topic_id) loop
    v_suffix := v_suffix + 1;
    resolved_topic_id := v_base_id || '-' || v_suffix;
  end loop;

  -- D2: the trigger on network.topics (migration 0005) does the rest for every topic a person
  -- adds, by this route or any other: it trims the names, spells the broad name the way a
  -- current broad topic of that name is spelt, and puts the topic last in the list.
  -- D4: the day only, never the instant of this save.
  insert into network.topics (id, broad_name, specific_name, example, origin, added_on)
  values (
    resolved_topic_id,
    v_broad_name,
    v_specific_name,
    v_new_topic ->> 'example',
    'added',
    network.atlantic_day(p_now)
  );
  was_added := true;
end
$$;

comment on function network.resolve_blocker_topic(jsonb, timestamptz) is
  'Internal to the save functions. Returns the id of the topic a new blocker goes under: the '
  'listed topic it names, or the topic with the same name as its new_topic, or a topic added now. '
  'A topic that was merged into another gives that other topic (L5). Raises invalid_payload, '
  'topic_not_found.';

-- The one place a blocker is written. Shared by the monthly Submit and by adding a blocker
-- during the month, so both save exactly the same way.
create function network.save_new_blocker(
  p_new_blocker jsonb,
  p_update_month text,
  p_now timestamptz
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  c_required_text_fields constant text[] := array[
    'original_text', 'headline', 'wording', 'topic_set_by', 'topic_certainty', 'anonymity',
    'sharing_choice'
  ];
  v_field text;
  v_blocker_id uuid;
  v_removed_items jsonb;
  v_is_personal jsonb;
  v_topic record;
  v_saved_topic_id text;
  v_inserted_count integer;
begin
  if jsonb_typeof(p_new_blocker) is distinct from 'object'
    or not network.is_uuid(p_new_blocker ->> 'id') then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  foreach v_field in array c_required_text_fields loop
    if jsonb_typeof(p_new_blocker -> v_field) is distinct from 'string'
      or btrim(p_new_blocker ->> v_field) = '' then
      raise exception 'invalid_payload' using errcode = 'P0001';
    end if;
  end loop;

  v_removed_items := coalesce(nullif(p_new_blocker -> 'removed_items', 'null'::jsonb), '[]'::jsonb);
  v_is_personal := coalesce(nullif(p_new_blocker -> 'is_personal', 'null'::jsonb), 'false'::jsonb);
  if jsonb_typeof(v_removed_items) <> 'array' or jsonb_typeof(v_is_personal) <> 'boolean' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  v_blocker_id := (p_new_blocker ->> 'id')::uuid;

  -- The company's lock is taken here, before the topic list's (inside resolve_blocker_topic),
  -- and network.apply_status_tap takes it first as well. Every save therefore takes the two
  -- locks in the same order, so two saves at once wait for each other and never deadlock. A
  -- rename or a merge of a topic takes the topic list's lock and then changes rows, which is
  -- why a final status takes the topic list's lock too, BEFORE it changes its blocker (the
  -- trigger on network.outcomes, migration 0009): the order is always the company's lock, the
  -- topic list's lock, then rows.
  perform network.lock_company_blockers((select network.my_company_id()));

  -- S9: a second press sends the same id. The blocker is already saved and locked, so there is
  -- nothing to do, and in particular no topic to add for it.
  select b.topic_id into v_saved_topic_id from network.blockers b where b.id = v_blocker_id;
  if found then
    return jsonb_build_object(
      'blocker_id', v_blocker_id,
      'was_inserted', false,
      'topic_id', v_saved_topic_id,
      'topic_was_added', false
    );
  end if;

  v_topic := network.resolve_blocker_topic(p_new_blocker, p_now);

  insert into network.blockers (
    id, company_id, founder_id, update_month, original_text, headline, wording, removed_items,
    would_help, topic_id, topic_set_by, topic_certainty, anonymity, is_personal, sharing_choice,
    posted_at
  )
  values (
    v_blocker_id,
    (select network.my_company_id()),
    (select auth.uid()),
    p_update_month,
    p_new_blocker ->> 'original_text',
    p_new_blocker ->> 'headline',
    p_new_blocker ->> 'wording',
    array(select jsonb_array_elements_text(v_removed_items)),
    nullif(btrim(p_new_blocker ->> 'would_help'), ''),
    v_topic.resolved_topic_id,
    p_new_blocker ->> 'topic_set_by',
    p_new_blocker ->> 'topic_certainty',
    p_new_blocker ->> 'anonymity',
    v_is_personal::boolean,
    p_new_blocker ->> 'sharing_choice',
    p_now
  )
  on conflict (id) do nothing;

  get diagnostics v_inserted_count = row_count;

  -- The id was skipped although the caller cannot see a blocker with it: it belongs to
  -- another company. Saying "saved" would be untrue, so the save is refused.
  if v_inserted_count = 0
    and not exists (select 1 from network.blockers b where b.id = v_blocker_id) then
    raise exception 'blocker_id_taken' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'blocker_id', v_blocker_id,
    'was_inserted', v_inserted_count = 1,
    'topic_id', v_topic.resolved_topic_id,
    'topic_was_added', v_topic.was_added
  );
end
$$;

comment on function network.save_new_blocker(jsonb, text, timestamptz) is
  'Internal to the save functions. Saves one new blocker for the caller''s company, with its topic '
  '(added to the list if new). The shared part and the sharing-log row are made by the trigger on '
  'network.blockers. Returns {blocker_id, was_inserted, topic_id, topic_was_added}. A repeat with '
  'an id already saved returns was_inserted false and writes nothing.';

-- The one place a status tap is written. Shared by the monthly Submit and by a tap or a
-- take-down during the month.
create function network.apply_status_tap(
  p_status_tap jsonb,
  p_update_month text,
  p_now timestamptz
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  c_final_statuses constant text[] := array['solved', 'solved_with_help', 'no_longer_priority'];
  v_status text := p_status_tap ->> 'status';
  v_tap_id jsonb := nullif(p_status_tap -> 'tap_id', 'null'::jsonb);
  v_outcome jsonb := coalesce(nullif(p_status_tap -> 'outcome', 'null'::jsonb), '{}'::jsonb);
  v_helped_by jsonb;
  v_share jsonb;
  v_blocker_id uuid;
  v_current_status text;
  v_logged_count integer;
begin
  if jsonb_typeof(p_status_tap) is distinct from 'object'
    or not network.is_uuid(p_status_tap ->> 'blocker_id')
    or v_status is null
    or not (v_status = 'still_stuck' or v_status = any (c_final_statuses))
    or (v_tap_id is not null and not network.is_uuid(p_status_tap ->> 'tap_id'))
    or jsonb_typeof(v_outcome) <> 'object' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  v_helped_by := nullif(v_outcome -> 'helped_by_person_id', 'null'::jsonb);
  v_share := coalesce(nullif(v_outcome -> 'share_what_helped', 'null'::jsonb), 'false'::jsonb);
  if (v_helped_by is not null and not network.is_uuid(v_outcome ->> 'helped_by_person_id'))
    or jsonb_typeof(v_share) <> 'boolean' then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  v_blocker_id := (p_status_tap ->> 'blocker_id')::uuid;

  -- S9: two presses of the same final status at the same moment must end as one save and one
  -- harmless repeat. The second waits here until the first has finished, and then reads the
  -- status the first one left, instead of both reading "open" and one failing on the outcome's
  -- unique constraint.
  perform network.lock_company_blockers((select network.my_company_id()));

  select b.status into v_current_status
  from network.blockers b
  where b.id = v_blocker_id and b.company_id = (select network.my_company_id());

  if not found then
    raise exception 'blocker_not_found' using errcode = 'P0001';
  end if;

  -- The same final status again is a repeated press: nothing to do.
  if v_current_status = v_status then
    return false;
  end if;

  if v_current_status <> 'open' then
    raise exception 'blocker_already_closed' using errcode = 'P0001';
  end if;

  if v_status = 'still_stuck' then
    -- Skipped when this tap_id, or a "Still stuck" for this blocker in this update, is
    -- already logged.
    insert into network.blocker_status_log (
      id, blocker_id, status, update_month, tapped_by_person_id, tapped_at
    )
    values (
      coalesce((p_status_tap ->> 'tap_id')::uuid, gen_random_uuid()),
      v_blocker_id,
      'still_stuck',
      p_update_month,
      (select auth.uid()),
      p_now
    )
    on conflict do nothing;

    get diagnostics v_logged_count = row_count;
    return v_logged_count = 1;
  end if;

  -- A final status is saved as the blocker's outcome. The trigger on network.outcomes closes
  -- the blocker and writes everything that follows from that (migration 0009).
  insert into network.outcomes (
    blocker_id, final_status, helped_by_person_id, what_helped, is_shared, closed_by_person_id,
    update_month, closed_at
  )
  values (
    v_blocker_id,
    v_status,
    (v_outcome ->> 'helped_by_person_id')::uuid,
    nullif(btrim(v_outcome ->> 'what_helped'), ''),
    v_share::boolean,
    (select auth.uid()),
    p_update_month,
    p_now
  );

  return true;
end
$$;

comment on function network.apply_status_tap(jsonb, text, timestamptz) is
  'Internal to the save functions. Applies one status tap to an open blocker of the caller''s '
  'company: logs "Still stuck", or closes the blocker by inserting its outcome. Returns true when '
  'it changed something, false for a repeat. Raises invalid_payload, blocker_not_found, '
  'blocker_already_closed.';

-- ---------------------------------------------------------------------------------------------
-- The three calls a service makes
-- ---------------------------------------------------------------------------------------------

create function network.submit_update_with_blockers(
  p_update_month text,
  p_update_answers jsonb,
  p_status_taps jsonb,
  p_new_blockers jsonb,
  p_now timestamptz
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_status_taps jsonb := coalesce(p_status_taps, '[]'::jsonb);
  v_new_blockers jsonb := coalesce(p_new_blockers, '[]'::jsonb);
  v_item jsonb;
  v_saved_blockers jsonb := '[]'::jsonb;
  v_taps_applied integer := 0;
  v_update_was_recorded boolean;
begin
  perform network.require_founder_with_network();

  if p_now is null
    or coalesce(p_update_month, '') !~ '^\d{4}-(0[1-9]|1[0-2])$'
    or jsonb_typeof(v_status_taps) <> 'array'
    or jsonb_typeof(v_new_blockers) <> 'array'
    -- Each blocker is named once: one tap per open blocker, one card per new blocker.
    or (
      select count(*) <> count(distinct tap ->> 'blocker_id')
      from jsonb_array_elements(v_status_taps) as tap
    )
    or (
      select count(*) <> count(distinct blocker ->> 'id')
      from jsonb_array_elements(v_new_blockers) as blocker
    ) then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  -- Status taps first: a final status frees a slot that a new blocker in the same update may
  -- need (spec 01 B-5). At most 4 of each, so a loop is the clearest way to write this.
  for v_item in select tap from jsonb_array_elements(v_status_taps) as tap loop
    if network.apply_status_tap(v_item, p_update_month, p_now) then
      v_taps_applied := v_taps_applied + 1;
    end if;
  end loop;

  for v_item in select blocker from jsonb_array_elements(v_new_blockers) as blocker loop
    v_saved_blockers := v_saved_blockers
      || jsonb_build_array(network.save_new_blocker(v_item, p_update_month, p_now));
  end loop;

  -- C3: the OS's own "submitted" write, inside the same transaction as our rows (S6).
  v_update_was_recorded := network.mark_update_submitted(
    p_update_month, p_update_answers, p_now
  );

  return jsonb_build_object(
    'new_blockers', v_saved_blockers,
    'status_taps_applied', v_taps_applied,
    'update_was_recorded', v_update_was_recorded
  );
end
$$;

comment on function network.submit_update_with_blockers(text, jsonb, jsonb, jsonb, timestamptz) is
  'The monthly update''s final Submit, all or nothing (spec 08 S6). In one transaction: applies '
  'each status tap in p_status_taps, saves each new blocker in p_new_blockers with its sharing '
  'choice and any new topic, and marks the update for p_update_month (YYYY-MM) as submitted with '
  'p_update_answers. The two arrays hold the shapes described at the top of this file; either may '
  'be empty. Returns {"new_blockers": [{blocker_id, was_inserted, topic_id, topic_was_added}], '
  '"status_taps_applied": n, "update_was_recorded": boolean}. update_was_recorded is false when a '
  'co-founder''s update for the month was already in: the caller''s blockers and taps are saved, '
  'their update answers are not, and the service must say so (spec 08 S8). Safe to call twice.';

create function network.post_blocker(p_new_blocker jsonb, p_now timestamptz)
returns jsonb
language plpgsql
set search_path = ''
as $$
begin
  perform network.require_founder_with_network();

  if p_now is null then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  return network.save_new_blocker(p_new_blocker, null, p_now);
end
$$;

comment on function network.post_blocker(jsonb, timestamptz) is
  'Adds one blocker during the month, with no monthly update attached (spec 01 B-1). Same save as '
  'the monthly Submit. Returns {blocker_id, was_inserted, topic_id, topic_was_added}. Safe to call '
  'twice.';

create function network.set_blocker_status(p_status_tap jsonb, p_now timestamptz)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  perform network.require_founder_with_network();

  if p_now is null then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  return network.apply_status_tap(p_status_tap, null, p_now);
end
$$;

comment on function network.set_blocker_status(jsonb, timestamptz) is
  'A status tap or a take-down made during the month (spec 01 B-2, B-4). "Still stuck" is logged '
  'and the blocker stays open; a final status closes the blocker, with the optional "who helped" '
  'and "What helped?". Returns true when it changed something, false for a repeat.';

revoke all on function network.require_founder_with_network() from public;
revoke all on function network.is_uuid(text) from public;
revoke all on function network.resolve_blocker_topic(jsonb, timestamptz) from public;
revoke all on function network.save_new_blocker(jsonb, text, timestamptz) from public;
revoke all on function network.apply_status_tap(jsonb, text, timestamptz) from public;
revoke all
  on function network.submit_update_with_blockers(text, jsonb, jsonb, jsonb, timestamptz)
  from public;
revoke all on function network.post_blocker(jsonb, timestamptz) from public;
revoke all on function network.set_blocker_status(jsonb, timestamptz) from public;

-- The functions act for the signed-in founder (auth.uid()), so service_role has no use for
-- them. The internal ones must be executable too, because they run with the caller's rights.
grant execute on function network.require_founder_with_network() to authenticated;
grant execute on function network.is_uuid(text) to authenticated;
grant execute on function network.resolve_blocker_topic(jsonb, timestamptz) to authenticated;
grant execute on function network.save_new_blocker(jsonb, text, timestamptz) to authenticated;
grant execute on function network.apply_status_tap(jsonb, text, timestamptz) to authenticated;
grant execute
  on function network.submit_update_with_blockers(text, jsonb, jsonb, jsonb, timestamptz)
  to authenticated;
grant execute on function network.post_blocker(jsonb, timestamptz) to authenticated;
grant execute on function network.set_blocker_status(jsonb, timestamptz) to authenticated;
