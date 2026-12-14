-- =============================================================================================
-- 0023  Four corrections from the code review of 12 Dec 2026
--
-- Each is small and stands alone. Nothing here changes what a founder sees on a correctly used
-- screen; each closes a gap that a request built by hand, or an unusual input, could reach.
--
--   1. network.collapse_spaces()      collapses first and trims second, so a name that starts
--                                     or ends with a tab is tidied fully (D2, D3)
--   2. blockers.removed_items         gets the size rule every other founder-supplied text has
--   3. network.asker_has_network()    answers for an OPEN shared blocker only (privacy rule 2)
--   4. outcomes.id                    is no longer the caller's to choose (spec 08 P10)
--
-- The file is new, not an edit of 0005, 0006 and 0009, because migrations are append-only once
-- merged. A function replaced here keeps its grants and its comment unless one is set below.
-- =============================================================================================

-- ---------------------------------------------------------------------------------------------
-- 1. Tidying a name: collapse, then trim
-- ---------------------------------------------------------------------------------------------

-- Before, the text was trimmed of spaces first and its runs of white space collapsed second.
-- btrim() removes spaces only, so a name with a leading tab became a name with a leading space:
-- "<tab>Sales" was stored as " Sales" and compared as " sales", which is not "sales", and a
-- second "Sales" topic got past topics_specific_name_is_unique. Collapsing first turns the tab
-- into a space, and the trim then removes it.
--
-- src/features/topics/topic-names.ts mirrors this function and changes with it.
create or replace function network.collapse_spaces(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(p_text, '\s+', ' ', 'g'))
$$;

comment on function network.collapse_spaces(text) is
  'Turns every run of white space in the text into one space, then trims it. In that order, so a '
  'tab or a line break at either end goes too.';

-- The unique index stores the function's results. They are worked out again, because for a name
-- with white space at its ends the result has changed.
reindex index network.topics_specific_name_is_unique;

-- ---------------------------------------------------------------------------------------------
-- 2. The "We took out" list has a size
-- ---------------------------------------------------------------------------------------------

-- The list holds KINDS of thing that were taken out ("a customer's name"), never the things
-- themselves. The app accepts at most 20 entries of at most 100 characters
-- (src/features/blockers/schemas.ts); the table accepted any number of any length. The rule
-- bounds the count and the total, which is what a check constraint can express without a helper
-- function: 20 entries of 100 characters are 2,000 characters in all.
--
-- The name ends in _length so the app reports it as it does the other length rules: invalid
-- input, with nothing saved (src/features/blockers/errors.ts).
alter table network.blockers
  add constraint blockers_removed_items_length
  check (
    cardinality(removed_items) <= 20
    and char_length(array_to_string(removed_items, '')) <= 2000
  );

-- ---------------------------------------------------------------------------------------------
-- 3. "Does the founder who posted this still have the network?", for open blockers only
-- ---------------------------------------------------------------------------------------------

-- The function is called by one row rule,
-- shared_blockers_open_read_by_everyone_with_the_network, which already requires
-- the blocker to be open. Called directly, it kept answering for a shared blocker after it
-- closed: a founder who noted a card's id while it was open could watch the answer turn false
-- at the moment its founder left the pilot list, which helps work out who posted a card shared
-- without a name. It now answers false for a closed blocker, as it does for an unknown id.
--
-- Owner's rights, as before, for the reason given above the first definition in 0006.
create or replace function network.asker_has_network(p_blocker_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select network.has_network_access())
    and exists (
      select 1
      from network.blockers b
      where b.id = p_blocker_id
        and b.status = 'open'
        and b.sharing_choice <> 'volta_only'
        and network.person_has_network(b.founder_id)
    )
$$;

comment on function network.asker_has_network(uuid) is
  'I3. True when the blocker is open and shared, and the founder who posted it still has the '
  'Founder network. Used by the row rule that puts open shared blockers on other founders'' '
  'boards. False for a caller without the network, a closed blocker, a Volta-only blocker and an '
  'unknown id. Owner''s rights: see the comment above it in 0006.';

-- ---------------------------------------------------------------------------------------------
-- 4. An outcome's id is made by the database
-- ---------------------------------------------------------------------------------------------

-- The id becomes shared_answers.outcome_id, which every founder with the network can read. A
-- caller who could choose it could choose a time-ordered one, and the answer would then carry
-- the moment it was given: what the shared view leaves out on purpose. No statement of the app
-- sends an id (network.apply_status_tap and network.close_blocker_as_staff leave it to the
-- column's default), so the privilege was unused.
revoke insert (id) on network.outcomes from authenticated;
