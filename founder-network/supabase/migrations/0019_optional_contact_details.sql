-- =============================================================================================
-- 0019  Sharing an email address or a Slack member ID with an answer is the helper's choice
--
-- The product owner's change of 11 Dec: "Sharing your email and Slack while answering a blocker
-- should not be compulsory. You can fill in your email or Slack ID, both, or even none, while
-- answering a blocker."
--
-- Until now a helper's email address always reached the asker: with "Talk more" on a reply, and
-- at once with a call offer (network.helper_contact, migration 0008). From here on what is
-- shared is chosen PER ANSWER, by what the helper leaves in the two boxes under "How they can
-- reach you" when they press send:
--
--   network.replies.shares_email, shares_slack       what this reply shares
--   network.call_offers.shares_email, shares_slack   what this call offer shares
--   network.helper_contact()                         gives the asker only what was shared
--
-- The helper's Settings keep holding the details themselves (network.network_settings); the two
-- new columns only say which of them this one answer hands to the founder who asked. They are
-- FACTS, not words: they sit beside who, on what and when, are readable by whoever reads the
-- row (the helper, the founders of the asker's company, coaches and Volta staff), and, like
-- every other fact of a reply or a call offer, they are set when it is sent and never change.
--
-- Migration 0008 is not edited: a database that has it applied keeps it, and this file changes
-- what it must:
--   * two columns on each of the two tables. They default to true, so every reply and call
--     offer sent before this change shares what it shared then, and the seed's rows, which do
--     not name the columns, do too;
--   * the insert grants: a helper may now set the two columns when sending;
--   * the two "the facts never change" trigger functions, which now keep the two columns too
--     (reply_is_locked, call_offer_is_locked). No update grant is added, so a signed-in person
--     is refused with Postgres's own 42501 before the trigger is reached; the trigger holds
--     for the jobs. The asker's taps do not touch the columns and work as before;
--   * network.helper_contact(), which returns a detail only when an answer that already opens
--     contact shares it.
--
-- What does NOT change: a helper still needs a settings row with an email address before any
-- help is sent (helper_contact_details_missing, migration 0008). The address is held; whether
-- it is shared is this file's question.
--
-- Two rules of the change are the service's, because the database cannot know them (see
-- docs/database.md, section 10): a call offer with offered times shares at least one of the
-- two, since the asker confirms a time by message (call_times_need_contact), and "Talk more" is
-- not recorded on a reply that shares nothing (reply_has_no_contact). Both depend on whether
-- Volta's Slack workspace ID is set, which is a setting of the app.
-- =============================================================================================

-- ---------------------------------------------------------------------------------------------
-- What an answer shares
-- ---------------------------------------------------------------------------------------------

alter table network.replies
  add column shares_email boolean not null default true,
  add column shares_slack boolean not null default true;

comment on column network.replies.shares_email is
  'Whether this reply shares the helper''s email address with the asker once "Talk more" is '
  'tapped. The helper''s choice when sending (11 Dec): false when they left the email box empty. '
  'True on every reply sent before the choice existed. Set at insert, never changed.';
comment on column network.replies.shares_slack is
  'Whether this reply shares the helper''s Slack member ID with the asker once "Talk more" is '
  'tapped. False when the helper left the Slack box empty or holds no member ID. True on every '
  'reply sent before the choice existed (network.helper_contact still returns null when no '
  'member ID is held). Set at insert, never changed.';

alter table network.call_offers
  add column shares_email boolean not null default true,
  add column shares_slack boolean not null default true;

comment on column network.call_offers.shares_email is
  'Whether this call offer shares the helper''s email address with the asker, from the moment it '
  'is sent. The helper''s choice when sending (11 Dec): false when they left the email box '
  'empty. True on every offer sent before the choice existed. Set at insert, never changed.';
comment on column network.call_offers.shares_slack is
  'Whether this call offer shares the helper''s Slack member ID with the asker, from the moment '
  'it is sent. False when the helper left the Slack box empty or holds no member ID. True on '
  'every offer sent before the choice existed. Set at insert, never changed.';

-- A helper sets the two columns when sending, with the four of migration 0008. Still nothing
-- else: the taps and the deletion dates are facts about what someone else did later.
grant insert (shares_email, shares_slack) on network.replies to authenticated;
grant insert (shares_email, shares_slack) on network.call_offers to authenticated;

-- ---------------------------------------------------------------------------------------------
-- The facts never change: what an answer shares is one of them
-- ---------------------------------------------------------------------------------------------

-- A helper who shared nothing must stay unreachable through that answer, and one who shared
-- their address cannot take it back from an asker who was already shown it. So the two columns
-- are locked with the rest. The update grants of migration 0008 name the asker's tap columns
-- only, which already refuses a signed-in person (42501); this is the second lock, and it holds
-- for the jobs too. Everything else in the two functions is as migration 0008 wrote it.
create or replace function network.keep_reply_facts_and_taps()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.blocker_id, new.helper_id, new.sent_at, new.shares_email, new.shares_slack)
    is distinct from
    (old.id, old.blocker_id, old.helper_id, old.sent_at, old.shares_email, old.shares_slack)
  then
    raise exception 'reply_is_locked' using errcode = 'P0001';
  end if;

  -- Each tap counts once: a second press keeps the first time.
  new.helped_at := coalesce(old.helped_at, new.helped_at);
  new.text_deleted_at := coalesce(old.text_deleted_at, new.text_deleted_at);

  if old.talk_more_at is not null then
    new.talk_more_at := old.talk_more_at;
    new.talk_more_by_person_id := old.talk_more_by_person_id;
  elsif new.talk_more_at is not null then
    new.talk_more_by_person_id := (select auth.uid());
  else
    new.talk_more_by_person_id := null;
  end if;

  return new;
end
$$;

comment on function network.keep_reply_facts_and_taps() is
  'Trigger: a reply''s facts never change, what it shares included (reply_is_locked); "This '
  'helped" and "Talk more" are each recorded once, and the database notes who tapped "Talk more".';

create or replace function network.keep_call_offer_facts_and_taps()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.blocker_id, new.helper_id, new.sent_at, new.shares_email, new.shares_slack)
    is distinct from
    (old.id, old.blocker_id, old.helper_id, old.sent_at, old.shares_email, old.shares_slack)
  then
    raise exception 'call_offer_is_locked' using errcode = 'P0001';
  end if;

  new.details_deleted_at := coalesce(old.details_deleted_at, new.details_deleted_at);

  if old.booking_tapped_at is not null then
    new.booking_tapped_at := old.booking_tapped_at;
    new.booking_tapped_by_person_id := old.booking_tapped_by_person_id;
  elsif new.booking_tapped_at is not null then
    new.booking_tapped_by_person_id := (select auth.uid());
  else
    new.booking_tapped_by_person_id := null;
  end if;

  return new;
end
$$;

comment on function network.keep_call_offer_facts_and_taps() is
  'Trigger: a call offer''s facts never change, what it shares included (call_offer_is_locked); '
  'the booking tap is recorded once, and the database notes who tapped. The "Did you talk?" '
  'answer may be given again (asked once more after "Not yet": G10).';

-- ---------------------------------------------------------------------------------------------
-- Putting the two founders in touch: only with what the helper shared
-- ---------------------------------------------------------------------------------------------

-- SECURITY DEFINER, on purpose, for the reason migration 0008 gives: a helper's contact details
-- live in their own settings row, which only they can read, and they must reach exactly one
-- other person, the asker of the blocker the helper helped on, once both have opted in (spec 04
-- M20). No row rule can say that without opening the whole settings row.
--
-- WHO gets a row, and WHEN, is unchanged: the asker (the founder who posted p_blocker_id), a
-- founder who has the network, once p_helper_id has an answer on that blocker that opens
-- contact:
--   * a reply on which the asker tapped "Talk more";
--   * a call offer, as soon as it exists.
-- Nobody else, and nobody earlier, gets a row.
--
-- WHAT the row holds is new (11 Dec). Each of the two details is returned only when one of
-- those opening answers shares it (shares_email, shares_slack), and is null otherwise. So:
--   * a helper who shared nothing on every opening answer gives the asker a row of two nulls:
--     neither their address nor their member ID leaves their settings row through here;
--   * a reply that has not had its "Talk more" opens nothing, whatever it shares: its two
--     columns are not looked at until the tap;
--   * a helper with two opening answers on one blocker (a tapped reply and a call offer) is
--     reachable by what either of them shares. Each was shared with this same asker.
-- slack_member_id is also null when the helper holds none, as before. The function reads only
-- our own tables and returns the two contact fields and nothing else.
create or replace function network.helper_contact(p_blocker_id uuid, p_helper_id uuid)
returns table (email text, slack_member_id text)
language sql
stable
security definer
set search_path = ''
as $$
  select
    case when opened.shares_email then s.email end,
    case when opened.shares_slack then s.slack_member_id end
  from network.network_settings s
  cross join (
    select
      count(*) as answer_count,
      coalesce(bool_or(a.shares_email), false) as shares_email,
      coalesce(bool_or(a.shares_slack), false) as shares_slack
    from (
      select r.shares_email, r.shares_slack
      from network.replies r
      where r.blocker_id = p_blocker_id
        and r.helper_id = p_helper_id
        and r.talk_more_at is not null
      union all
      select o.shares_email, o.shares_slack
      from network.call_offers o
      where o.blocker_id = p_blocker_id and o.helper_id = p_helper_id
    ) a
  ) opened
  where s.person_id = p_helper_id
    and (select network.my_role()) = 'founder'
    and (select network.has_network_access())
    and exists (
      select 1
      from network.blockers b
      where b.id = p_blocker_id and b.founder_id = (select auth.uid())
    )
    and opened.answer_count > 0
$$;

comment on function network.helper_contact(uuid, uuid) is
  'G12, as changed on 11 Dec. "How to reach" a helper: their email and their Slack member ID, '
  'each only when the helper shared it. Returns a row only to the asker (the founder who posted '
  'p_blocker_id), and only when p_helper_id has a call offer on it or a reply on which "Talk '
  'more" was tapped. In that row, email is null unless one of those answers has shares_email, '
  'and slack_member_id is null unless one has shares_slack and a member ID is held. Otherwise '
  'no row. Owner''s rights: see the comment above it.';
