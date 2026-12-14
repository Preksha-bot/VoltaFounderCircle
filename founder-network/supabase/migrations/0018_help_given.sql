-- =============================================================================================
-- 0018  "Help you've given": which blockers name the caller as the founder who helped
--
-- Preksha, 30 Nov (ASSUMPTIONS G19): beside "Past blockers", a founder can open the list of the
-- replies and call offers THEY sent to other founders, each with a short outcome line. The
-- outcome is "It helped" when the founder who asked tapped "This helped" on the reply, answered
-- "Yes, it helped" about the call, or named this helper under "Who helped?" when they gave the
-- blocker its final status (network.outcomes.helped_by_person_id, F11).
--
-- Everything else the list shows is already readable by the helper under the row rules of
-- migrations 0006 and 0008, and is read as the helper, through those rules:
--   * their own rows of network.replies and network.call_offers (helper_id = auth.uid());
--   * the words of those rows, in network.reply_texts and network.call_offer_details (L2);
--   * the shared part of each blocker, open or closed (shared_blockers_read_by_their_helpers),
--     which holds a name and company only for a blocker shared with a name (privacy rule 2).
--
-- The one fact they cannot read is the outcome's "Who helped?": network.outcomes is readable by
-- the blocker's company, coaches and Volta staff only, and that must stay so. A row rule that let
-- the named helper read their outcome row would hand them the WHOLE row (row rules work on rows,
-- not columns): the founder's "What helped?" line even when it was kept, and closed_by_person_id,
-- which says who posted a blocker shared without a name. So the function below crosses that one
-- row rule and returns blocker ids, nothing else.
-- =============================================================================================

-- SECURITY DEFINER, on purpose: see the top of this file. What it may return, and to whom:
--   * only blocker ids, never a column of the outcome or of the blocker;
--   * only blockers whose outcome names the CALLER as the founder who helped: a person learns
--     nothing about anyone else's help, and nothing they were not already told by being named;
--   * only to a signed-in founder who has the network (I3); staff, coaches, the jobs and a
--     founder off the pilot list get no row;
--   * only blockers that have a shared part. "Who helped?" can name only a founder who replied
--     or offered a call (network.check_outcome_helper), and help is only ever sent on a shared
--     blocker, so this changes nothing today; it is written out so that no later change can make
--     the function say anything about an Only Volta blocker.
create function network.blockers_naming_me_as_helper()
returns table (blocker_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select o.blocker_id
  from network.outcomes o
  where o.helped_by_person_id = (select auth.uid())
    and (select network.my_role()) = 'founder'
    and (select network.has_network_access())
    and exists (select 1 from network.shared_blockers s where s.blocker_id = o.blocker_id)
$$;

comment on function network.blockers_naming_me_as_helper() is
  'G19. The ids of the shared blockers whose final status names the caller under "Who helped?" '
  '(network.outcomes.helped_by_person_id). For the "Help you''ve given" list, which says "It '
  'helped" for them. Returns ids only, and only to a founder who has the network; no row for '
  'anyone else. Owner''s rights: see the comment above it.';

revoke all on function network.blockers_naming_me_as_helper() from public;

-- Called by the help feature as the signed-in person. The jobs have no use for it.
grant execute on function network.blockers_naming_me_as_helper() to authenticated;
