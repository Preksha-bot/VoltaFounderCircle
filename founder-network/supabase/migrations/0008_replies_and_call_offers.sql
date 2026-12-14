-- =============================================================================================
-- 0008  Help between two founders: the reply and the call offer
--
--   network.replies             the FACT of a reply: who, on which blocker, when, the taps.
--   network.reply_texts         the reply's words. Nothing else.
--   network.call_offers         the FACT of a call offer, the booking tap, "Did you talk?".
--   network.call_offer_details  what the offer says: how to book, how to talk, an optional line.
--
-- Who reads what (ASSUMPTIONS G3, G7, G15; Laura 20 Nov, L2: "If you're using this portal, I
-- would say Volta is gonna see it"):
--   * the FACTS are readable by the helper, the founders of the asker's company, coaches and
--     Volta staff (B14, and the staff dashboard);
--   * the WORDS are readable by the helper, the asker, and Volta STAFF. Not the asker's
--     co-founders, not coaches, never another founder. The screen says "Seen by the founder who
--     asked and by Volta's team. Not shown to other founders.", and what is built must match it
--     (spec 08 P14).
--
-- Why the words still sit in tables of their own, now that nothing is encrypted: row rules work
-- on rows, not columns. A co-founder and a coach must keep reading the row that says a reply
-- happened, and must not read what it said. With the text as a column of network.replies they
-- would get both; a column-level grant cannot help, because it is given to a role and every
-- signed-in person has the same one. So the words are a row of their own with a narrower rule.
-- (The feasibility draft's leaning was to fold the text back into replies. That works only if
-- nobody but the helper, the asker and staff reads the row. See docs/database.md, section 13.)
--
-- "The asker" is the founder who posted the blocker (blockers.founder_id), here and in every
-- rule below. The taps on a reply or a call offer, and the helper's contact details, are the
-- asker's alone. A co-founder sees that a reply or an offer happened (B14) and nothing more.
--
-- The words are stored as plain text, protected by the row rules like everything else. Our
-- server does not encrypt them and holds no key for them (L2 replaced the earlier design).
--
-- G1: one reply and one call offer per helper per blocker. A helper may send both.
-- The texts are deleted 30 days after the blocker closes (migration 0012). The facts stay.
--
-- Rules enforced here, whatever the app does, and the reason each refusal gives:
--   *       help is sent in the sender's own name, by a
--           founder who has the network                   Postgres's own 42501 (no reason)
--   * E9    only on a blocker that is shared and open     blocker_not_open_for_help
--   *       never on the helper's own company's blocker   cannot_help_own_company
--   * M4    the helper's contact details are on file      helper_contact_details_missing
--   *       a reply or an offer starts with no taps       reply_must_start_untapped,
--                                                         call_offer_must_start_untapped
--   * P2    words are written only while the blocker is
--           open and they have not been deleted           help_text_closed
--   *       the facts never change                        reply_is_locked, call_offer_is_locked
-- =============================================================================================

-- ---------------------------------------------------------------------------------------------
-- network.replies
-- ---------------------------------------------------------------------------------------------

create table network.replies (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references network.blockers (id) on delete cascade,
  helper_id uuid not null,
  sent_at timestamptz not null,
  helped_at timestamptz,
  talk_more_at timestamptz,
  talk_more_by_person_id uuid,
  text_deleted_at timestamptz,
  created_at timestamptz not null default now(),
  -- G1. Also serves look-ups by blocker.
  constraint replies_one_per_helper_per_blocker unique (blocker_id, helper_id)
);

comment on table network.replies is
  'The fact that a founder replied to a blocker, and the asker''s two taps. Never the words. '
  'Readable by the helper, the founders of the asker''s company, coaches and Volta staff.';
comment on column network.replies.id is
  'May be made in the page, so a repeated press of "Send reply" cannot make a second reply.';
comment on column network.replies.helper_id is
  'The founder who replied (network.current_person.person_id).';
comment on column network.replies.sent_at is
  'When the reply was sent. "How long it took" is this minus the blocker''s posted_at.';
comment on column network.replies.helped_at is
  'When the asker tapped "This helped". Null until then. Set once, by the asker only.';
comment on column network.replies.talk_more_at is
  'When the asker tapped "Talk more". From then the helper''s contact details are shown to the '
  'asker, and the helper is told who asked (G13). Set once, by the asker only.';
comment on column network.replies.talk_more_by_person_id is
  'The signed-in person who tapped "Talk more". Filled by the database, never by the caller. The '
  'helper is told who asked only when this is the asker.';
comment on column network.replies.text_deleted_at is
  'When the reply''s text was deleted, 30 days after the blocker closed. Written by the clean-up '
  'job.';

create index replies_helper_id_idx on network.replies (helper_id);

-- ---------------------------------------------------------------------------------------------
-- network.reply_texts
-- ---------------------------------------------------------------------------------------------

create table network.reply_texts (
  reply_id uuid primary key references network.replies (id) on delete cascade,
  text text not null,
  created_at timestamptz not null default now(),
  -- B8: about five lines. Never empty or only spaces.
  constraint reply_texts_text_length check (char_length(text) between 1 and 600 and text ~ '\S')
);

comment on table network.reply_texts is
  'The words of a reply, as the helper wrote them. Holds nothing else. Readable by the helper, '
  'the asker and Volta staff ONLY (L2): never the asker''s co-founders, never coaches, never '
  'another founder. Deleted 30 days after the blocker closes.';
comment on column network.reply_texts.text is
  'The reply, as plain text (1 to 600 characters). Not encrypted: Volta staff may read it (L2).';

-- ---------------------------------------------------------------------------------------------
-- network.call_offers
-- ---------------------------------------------------------------------------------------------

create table network.call_offers (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references network.blockers (id) on delete cascade,
  helper_id uuid not null,
  sent_at timestamptz not null,
  booking_tapped_at timestamptz,
  booking_tapped_by_person_id uuid,
  did_talk_answer text,
  did_talk_answered_at timestamptz,
  did_talk_asked_count integer not null default 0,
  details_deleted_at timestamptz,
  created_at timestamptz not null default now(),
  -- G1. Also serves look-ups by blocker.
  constraint call_offers_one_per_helper_per_blocker unique (blocker_id, helper_id),
  -- Spec 04 C23: the four answers, in the order they are shown.
  constraint call_offers_did_talk_answer_is_known
    check (did_talk_answer in ('yes_it_helped', 'yes', 'not_yet', 'did_not_happen')),
  constraint call_offers_did_talk_answered_at_matches_answer
    check ((did_talk_answer is null) = (did_talk_answered_at is null)),
  -- G9, G10: the question follows a booking tap, so there is no answer without one.
  constraint call_offers_answer_needs_a_booking_tap
    check (did_talk_answer is null or booking_tapped_at is not null),
  constraint call_offers_did_talk_asked_count_is_not_negative check (did_talk_asked_count >= 0)
);

comment on table network.call_offers is
  'The fact that a founder offered a call on a blocker, that the asker tapped to book, and the '
  'asker''s answer to "Did you talk?". Never what the offer said. Readable by the helper, the '
  'founders of the asker''s company, coaches and Volta staff.';
comment on column network.call_offers.id is
  'May be made in the page, so a repeated press of "Send offer" cannot make a second offer.';
comment on column network.call_offers.helper_id is
  'The founder who offered the call (network.current_person.person_id).';
comment on column network.call_offers.booking_tapped_at is
  'When the asker tapped "Book a time" or one of the typed times. "None of these work" is not a '
  'booking tap (G9). Set once, by the asker only.';
comment on column network.call_offers.booking_tapped_by_person_id is
  'The signed-in person who tapped to book. Filled by the database, never by the caller. The '
  'helper is told who asked only when this is the asker (G13).';
comment on column network.call_offers.did_talk_answer is
  'The asker''s answer to "Did you and ... talk?": yes_it_helped, yes, not_yet or did_not_happen. '
  'Null until answered.';
comment on column network.call_offers.did_talk_asked_count is
  'How many digests have carried the question. It is asked once more after "Not yet", then dropped '
  '(G10). Written by the digest job.';
comment on column network.call_offers.details_deleted_at is
  'When the offer''s details were deleted, on the reply text''s 30-day schedule (G7). Written by '
  'the clean-up job.';

create index call_offers_helper_id_idx on network.call_offers (helper_id);

-- ---------------------------------------------------------------------------------------------
-- network.call_offer_details
-- ---------------------------------------------------------------------------------------------

create function network.every_item_has_text(p_items text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select not exists (
    select 1 from unnest(p_items) as item where item is null or item !~ '\S'
  )
$$;

comment on function network.every_item_has_text(text[]) is
  'True when no item of the list is missing, empty or only spaces. True for an empty list.';

create table network.call_offer_details (
  call_offer_id uuid primary key references network.call_offers (id) on delete cascade,
  booking_url text,
  typed_times text[] not null default '{}',
  video_url text,
  note text,
  created_at timestamptz not null default now(),
  constraint call_offer_details_booking_url_is_a_web_link
    check (booking_url ~ '^https?://' and char_length(booking_url) <= 500),
  constraint call_offer_details_video_url_is_a_web_link
    check (video_url ~ '^https?://' and char_length(video_url) <= 500),
  -- Spec 04 C3, G8: a booking link, or two or three typed times. One time is not a choice.
  constraint call_offer_details_has_a_way_to_book
    check (booking_url is not null or cardinality(typed_times) >= 2),
  constraint call_offer_details_typed_times_are_few_and_short
    check (cardinality(typed_times) <= 3 and char_length(array_to_string(typed_times, '')) <= 180),
  -- Each typed time becomes a button (spec 04 C12), so an empty one would be an empty button.
  constraint call_offer_details_typed_times_are_not_blank
    check (network.every_item_has_text(typed_times)),
  -- B8: the optional line. Null when there is none, never empty or only spaces.
  constraint call_offer_details_note_length
    check (char_length(note) between 1 and 200 and note ~ '\S')
);

comment on table network.call_offer_details is
  'What a call offer says: how to book, how to talk and the optional line. Readable by the '
  'helper, the asker and Volta staff ONLY (G7, L2): never the asker''s co-founders, never coaches, '
  'never another founder. Deleted on the reply text''s 30-day schedule.';
comment on column network.call_offer_details.booking_url is
  'The helper''s booking link, copied from their settings when they have one.';
comment on column network.call_offer_details.typed_times is
  'Two or three times typed by the helper when there is no booking link, shown as typed. No time '
  'zones (G8). None is blank.';
comment on column network.call_offer_details.video_url is
  'The helper''s usual video link, copied from their settings.';
comment on column network.call_offer_details.note is
  'The optional line, as plain text (up to 200 characters). Null when the helper wrote none.';

-- ---------------------------------------------------------------------------------------------
-- Who may help on which blocker
-- ---------------------------------------------------------------------------------------------

-- SECURITY DEFINER, on purpose. The rule needs the blocker's company, status and sharing
-- choice, and a helper can never read another company's row in network.blockers. This trigger
-- crosses that row rule to answer yes or no.
--
-- It runs BEFORE the row rule on the table is applied, and its refusals have names. So it must
-- never answer a question about anyone but the caller, or the names would say whose company a
-- without-name blocker belongs to (privacy rule 2). Hence the first check: a signed-in person
-- gets past it only as themselves, as a founder who has the network, and is otherwise refused
-- with Postgres's own "not permitted", the same for every blocker and every name they try.
-- After it, the three named reasons only ever describe the caller:
--   * blocker_not_open_for_help is one reason for "Volta-only", "closed", "no such blocker"
--     and "the founder who posted it is off the pilot list" (I3: they could not read the
--     reply), so it cannot be used to find out that a Volta-only blocker exists, nor which
--     of the four it was;
--   * cannot_help_own_company is about a blocker the caller can already read;
--   * helper_contact_details_missing is about the caller's own settings.
create function network.check_help_is_allowed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company_id uuid;
  v_founder_id uuid;
  v_status text;
  v_sharing_choice text;
begin
  if (select auth.uid()) is not null and (
    new.helper_id is distinct from (select auth.uid())
    or (select network.my_role()) is distinct from 'founder'
    or not (select network.has_network_access())
  ) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  select b.company_id, b.founder_id, b.status, b.sharing_choice
  into v_company_id, v_founder_id, v_status, v_sharing_choice
  from network.blockers b
  where b.id = new.blocker_id;

  -- I3: a blocker stops asking for help while the founder who posted it is off the pilot
  -- list. The board's row rule hides it (migration 0006); this refuses a reply or a call offer
  -- sent to it all the same, by a helper who still reads it or from a page left open.
  if not found
    or v_status <> 'open'
    or v_sharing_choice = 'volta_only'
    or not network.person_has_network(v_founder_id)
  then
    raise exception 'blocker_not_open_for_help' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from network.company_people p
    where p.person_id = new.helper_id and p.company_id = v_company_id
  ) then
    raise exception 'cannot_help_own_company' using errcode = 'P0001';
  end if;

  -- Spec 04 M4: "How they can reach you" is on file before any help is sent, so "Talk more"
  -- and the booking buttons always have somewhere to point. A settings row made by the
  -- no-login "Stop these emails" action has no address yet (migration 0004).
  if not exists (
    select 1
    from network.network_settings s
    where s.person_id = new.helper_id and s.email is not null
  ) then
    raise exception 'helper_contact_details_missing' using errcode = 'P0001';
  end if;

  return new;
end
$$;

comment on function network.check_help_is_allowed() is
  'Trigger: a signed-in person sends a reply or call offer only as themselves, as a founder who '
  'has the network (else Postgres''s own 42501). It needs a blocker that is shared and open, '
  'posted by a founder who still has the network (blocker_not_open_for_help), from another '
  'company (cannot_help_own_company), and a helper whose settings row holds an email address '
  '(helper_contact_details_missing). Owner''s rights: see the comment above it.';

create trigger replies_check_help_is_allowed
  before insert on network.replies
  for each row execute function network.check_help_is_allowed();

create trigger call_offers_check_help_is_allowed
  before insert on network.call_offers
  for each row execute function network.check_help_is_allowed();

-- The taps and the deletion dates are facts about what the asker and the clean-up did later.
-- A person cannot set them when sending (see the grants below: four columns only). This is the
-- second lock, and it holds for the jobs too. Without it a helper could send a reply that
-- already carried the asker's "Talk more", and be told who posted a without-name blocker.
create function network.check_reply_starts_untapped()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if num_nonnulls(
    new.helped_at, new.talk_more_at, new.talk_more_by_person_id, new.text_deleted_at
  ) > 0 then
    raise exception 'reply_must_start_untapped' using errcode = 'P0001';
  end if;

  return new;
end
$$;

comment on function network.check_reply_starts_untapped() is
  'Trigger: a new reply carries no "This helped", no "Talk more" and no deletion date '
  '(reply_must_start_untapped).';

create trigger replies_check_starts_untapped
  before insert on network.replies
  for each row execute function network.check_reply_starts_untapped();

create function network.check_call_offer_starts_untapped()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if num_nonnulls(
    new.booking_tapped_at, new.booking_tapped_by_person_id, new.did_talk_answer,
    new.did_talk_answered_at, new.details_deleted_at
  ) > 0 or new.did_talk_asked_count <> 0 then
    raise exception 'call_offer_must_start_untapped' using errcode = 'P0001';
  end if;

  return new;
end
$$;

comment on function network.check_call_offer_starts_untapped() is
  'Trigger: a new call offer carries no booking tap, no "Did you talk?" answer or count, and no '
  'deletion date (call_offer_must_start_untapped).';

create trigger call_offers_check_starts_untapped
  before insert on network.call_offers
  for each row execute function network.check_call_offer_starts_untapped();

-- SECURITY DEFINER, on purpose: "replied" rows in been_there are not something a founder may
-- write (they would be claiming help they never gave), and the blocker's topic sits in a row
-- the helper cannot read. Spec 03 R2: a reply or a call offer both count.
--
-- L5: the blocker's topic is read under the topic list's lock, which network.merge_topic holds
-- while it moves a topic's rows. Without it a reply sent in the same moment as a merge could
-- leave its been-there row under the topic that had just been merged away.
create function network.record_helper_has_been_there()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform network.lock_topic_list();

  insert into network.been_there (person_id, topic_id, source, source_blocker_id, happened_at)
  select new.helper_id, b.topic_id, 'replied', b.id, new.sent_at
  from network.blockers b
  where b.id = new.blocker_id
  on conflict on constraint been_there_one_per_person_topic_and_source do nothing;

  return null;
end
$$;

comment on function network.record_helper_has_been_there() is
  'Trigger, F6: a founder who sends a reply or a call offer has been through that blocker''s '
  'topic. Adds the "replied" row unless they already have one for the topic, reading the topic '
  'under the topic list''s lock (L5). Owner''s rights: see the comment above it.';

create trigger replies_record_been_there
  after insert on network.replies
  for each row execute function network.record_helper_has_been_there();

create trigger call_offers_record_been_there
  after insert on network.call_offers
  for each row execute function network.record_helper_has_been_there();

-- ---------------------------------------------------------------------------------------------
-- The words are written while the blocker is open, and never after they were deleted
-- ---------------------------------------------------------------------------------------------

-- Spec 08 P2: the words go 30 days after the blocker closes, and the screen promises it. So
-- they cannot be written, or written back, once the blocker has closed or the clean-up has
-- stamped the deletion. Both functions run with the caller's rights: a helper can read their
-- own reply and the shared part of the blocker it is on, open or closed, which is all the
-- check needs. (Help is only ever sent on a shared blocker, so that shared part exists.)
create function network.check_reply_is_open_for_text()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from network.replies r
    join network.shared_blockers s on s.blocker_id = r.blocker_id
    where r.id = new.reply_id and r.text_deleted_at is null and s.is_open
  ) then
    raise exception 'help_text_closed' using errcode = 'P0001';
  end if;

  return new;
end
$$;

comment on function network.check_reply_is_open_for_text() is
  'Trigger, P2: a reply''s text is saved only while its blocker is open and the text has not been '
  'deleted (help_text_closed).';

create trigger reply_texts_check_reply_is_open
  before insert on network.reply_texts
  for each row execute function network.check_reply_is_open_for_text();

create function network.check_call_offer_is_open_for_details()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from network.call_offers o
    join network.shared_blockers s on s.blocker_id = o.blocker_id
    where o.id = new.call_offer_id and o.details_deleted_at is null and s.is_open
  ) then
    raise exception 'help_text_closed' using errcode = 'P0001';
  end if;

  return new;
end
$$;

comment on function network.check_call_offer_is_open_for_details() is
  'Trigger, P2 and G7: a call offer''s details are saved only while its blocker is open and they '
  'have not been deleted (help_text_closed).';

create trigger call_offer_details_check_call_offer_is_open
  before insert on network.call_offer_details
  for each row execute function network.check_call_offer_is_open_for_details();

-- ---------------------------------------------------------------------------------------------
-- The asker's taps
-- ---------------------------------------------------------------------------------------------

create function network.keep_reply_facts_and_taps()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.blocker_id, new.helper_id, new.sent_at)
    is distinct from (old.id, old.blocker_id, old.helper_id, old.sent_at) then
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
  'Trigger: a reply''s facts never change (reply_is_locked); "This helped" and "Talk more" are '
  'each recorded once, and the database notes who tapped "Talk more".';

create trigger replies_keep_facts_and_taps
  before update on network.replies
  for each row execute function network.keep_reply_facts_and_taps();

create function network.keep_call_offer_facts_and_taps()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.blocker_id, new.helper_id, new.sent_at)
    is distinct from (old.id, old.blocker_id, old.helper_id, old.sent_at) then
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
  'Trigger: a call offer''s facts never change (call_offer_is_locked); the booking tap is recorded '
  'once, and the database notes who tapped. The "Did you talk?" answer may be given again (asked '
  'once more after "Not yet": G10).';

create trigger call_offers_keep_facts_and_taps
  before update on network.call_offers
  for each row execute function network.keep_call_offer_facts_and_taps();

revoke all on function network.every_item_has_text(text[]) from public;
revoke all on function network.check_help_is_allowed() from public;
revoke all on function network.check_reply_starts_untapped() from public;
revoke all on function network.check_call_offer_starts_untapped() from public;
revoke all on function network.record_helper_has_been_there() from public;
revoke all on function network.check_reply_is_open_for_text() from public;
revoke all on function network.check_call_offer_is_open_for_details() from public;
revoke all on function network.keep_reply_facts_and_taps() from public;
revoke all on function network.keep_call_offer_facts_and_taps() from public;

-- Used by a check constraint, which runs with the rights of whoever writes the row.
grant execute on function network.every_item_has_text(text[]) to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Grants and row rules
-- ---------------------------------------------------------------------------------------------

-- A helper sets who, on what and when, and nothing else: every other column of a reply or a
-- call offer is a fact about what someone else did later (the asker's taps, the clean-up).
-- Granting the whole row would let a helper send a reply that arrives already "helped", or
-- already tapped for "Talk more".
grant select on network.replies to authenticated;
grant insert (id, blocker_id, helper_id, sent_at) on network.replies to authenticated;
grant update (helped_at, talk_more_at) on network.replies to authenticated;

grant select on network.reply_texts to authenticated;
grant insert (reply_id, text) on network.reply_texts to authenticated;

grant select on network.call_offers to authenticated;
grant insert (id, blocker_id, helper_id, sent_at) on network.call_offers to authenticated;
grant update (booking_tapped_at, did_talk_answer, did_talk_answered_at)
  on network.call_offers to authenticated;

grant select on network.call_offer_details to authenticated;
grant insert (call_offer_id, booking_url, typed_times, video_url, note)
  on network.call_offer_details to authenticated;

alter table network.replies enable row level security;
alter table network.reply_texts enable row level security;
alter table network.call_offers enable row level security;
alter table network.call_offer_details enable row level security;

-- The facts. "Whoever can read the blocker" is its company, coaches and Volta staff: the
-- blockers row rule decides, so the sub-select returns a row only for them.
create policy replies_read_by_helper_and_whoever_reads_the_blocker on network.replies
  for select to authenticated
  using (
    (helper_id = (select auth.uid()) and (select network.has_network_access()))
    or exists (select 1 from network.blockers b where b.id = replies.blocker_id)
  );

create policy replies_sent_by_helper on network.replies
  for insert to authenticated
  with check (
    helper_id = (select auth.uid())
    and (select network.my_role()) = 'founder'
    and (select network.has_network_access())
  );

-- "This helped" and "Talk more" belong to the asker: the founder who posted the blocker, the
-- one founder the reply was written for. The column grant above limits them to those two
-- columns. With no separate "with check", the same test is applied to the row as it stands
-- after the tap.
create policy replies_tapped_by_the_asker on network.replies
  for update to authenticated
  using (
    (select network.my_role()) = 'founder'
    and (select network.has_network_access())
    and exists (
      select 1
      from network.blockers b
      where b.id = replies.blocker_id and b.founder_id = (select auth.uid())
    )
  );

create policy call_offers_read_by_helper_and_whoever_reads_the_blocker on network.call_offers
  for select to authenticated
  using (
    (helper_id = (select auth.uid()) and (select network.has_network_access()))
    or exists (select 1 from network.blockers b where b.id = call_offers.blocker_id)
  );

create policy call_offers_sent_by_helper on network.call_offers
  for insert to authenticated
  with check (
    helper_id = (select auth.uid())
    and (select network.my_role()) = 'founder'
    and (select network.has_network_access())
  );

create policy call_offers_tapped_by_the_asker on network.call_offers
  for update to authenticated
  using (
    (select network.my_role()) = 'founder'
    and (select network.has_network_access())
    and exists (
      select 1
      from network.blockers b
      where b.id = call_offers.blocker_id and b.founder_id = (select auth.uid())
    )
  );

-- The words (L2). Three readers and no fourth:
--   * Volta staff, every row. The role is checked outright, so a coach is refused although a
--     coach reads the reply's facts;
--   * the helper;
--   * the asker, matched by person and not by company, so a co-founder is refused too.
create policy reply_texts_read_by_the_two_founders_and_staff on network.reply_texts
  for select to authenticated
  using (
    (select network.my_role()) = 'staff'
    or (
      (select network.my_role()) = 'founder'
      and (select network.has_network_access())
      and exists (
        select 1
        from network.replies r
        where r.id = reply_texts.reply_id
          and (
            r.helper_id = (select auth.uid())
            or exists (
              select 1
              from network.blockers b
              where b.id = r.blocker_id and b.founder_id = (select auth.uid())
            )
          )
      )
    )
  );

create policy reply_texts_written_by_helper on network.reply_texts
  for insert to authenticated
  with check (
    (select network.my_role()) = 'founder'
    and exists (
      select 1
      from network.replies r
      where r.id = reply_texts.reply_id and r.helper_id = (select auth.uid())
    )
  );

create policy call_offer_details_read_by_the_two_founders_and_staff
  on network.call_offer_details
  for select to authenticated
  using (
    (select network.my_role()) = 'staff'
    or (
      (select network.my_role()) = 'founder'
      and (select network.has_network_access())
      and exists (
        select 1
        from network.call_offers o
        where o.id = call_offer_details.call_offer_id
          and (
            o.helper_id = (select auth.uid())
            or exists (
              select 1
              from network.blockers b
              where b.id = o.blocker_id and b.founder_id = (select auth.uid())
            )
          )
      )
    )
  );

create policy call_offer_details_written_by_helper on network.call_offer_details
  for insert to authenticated
  with check (
    (select network.my_role()) = 'founder'
    and exists (
      select 1
      from network.call_offers o
      where o.id = call_offer_details.call_offer_id and o.helper_id = (select auth.uid())
    )
  );

-- B13, G2: a helper can open the blocker they replied to, or offered a call on, after it has
-- left the board: closed, or its founder taken off the pilot list (I3). (Open rows and the
-- company's own rows are covered in 0006.)
create policy shared_blockers_read_by_their_helpers on network.shared_blockers
  for select to authenticated
  using (
    (select network.has_network_access())
    and (
      exists (
        select 1
        from network.replies r
        where r.blocker_id = shared_blockers.blocker_id and r.helper_id = (select auth.uid())
      )
      or exists (
        select 1
        from network.call_offers o
        where o.blocker_id = shared_blockers.blocker_id and o.helper_id = (select auth.uid())
      )
    )
  );

-- ---------------------------------------------------------------------------------------------
-- Putting the two founders in touch
-- ---------------------------------------------------------------------------------------------

-- SECURITY DEFINER, on purpose. A helper's contact details live in their own settings row,
-- which only they can read. They must reach exactly one other person: the asker of the blocker
-- the helper helped on, and only once both have opted in (spec 04 M20):
--   * for a reply, after the asker tapped "Talk more";
--   * for a call offer, as soon as it exists (offering a call is the helper's opt-in, and the
--     booking buttons need the address).
-- No row rule can say that without opening the whole settings row, so this function crosses it
-- and returns the two contact fields and nothing else. It reads only our own tables.
create function network.helper_contact(p_blocker_id uuid, p_helper_id uuid)
returns table (email text, slack_member_id text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.email, s.slack_member_id
  from network.network_settings s
  where s.person_id = p_helper_id
    and (select network.my_role()) = 'founder'
    and (select network.has_network_access())
    and exists (
      select 1
      from network.blockers b
      where b.id = p_blocker_id and b.founder_id = (select auth.uid())
    )
    and (
      exists (
        select 1
        from network.replies r
        where r.blocker_id = p_blocker_id
          and r.helper_id = p_helper_id
          and r.talk_more_at is not null
      )
      or exists (
        select 1
        from network.call_offers o
        where o.blocker_id = p_blocker_id and o.helper_id = p_helper_id
      )
    )
$$;

comment on function network.helper_contact(uuid, uuid) is
  'G12. "How to reach" a helper: their email and, when held, their Slack member ID. Returns a row '
  'only to the asker (the founder who posted p_blocker_id), and only when p_helper_id has a call '
  'offer on it or a reply on which "Talk more" was tapped. Otherwise no row. Owner''s rights: see '
  'the comment above it.';

-- SECURITY DEFINER, on purpose. G13: an asker who posted without a name becomes known to one
-- helper, at "Talk more" or a booking tap. The helper cannot read network.blockers, so this
-- function crosses that row rule and returns two ids and a date, to that helper only. Names
-- are then read by the caller through the OS connection views.
--
-- The tap must be one the database recorded as made by the asker in person
-- (talk_more_by_person_id, booking_tapped_by_person_id: filled by the update trigger from
-- auth.uid(), never by a caller). A tap with nobody behind it reveals nothing, so there is no
-- falling back to the blocker's founder.
create function network.revealed_asker(p_blocker_id uuid)
returns table (person_id uuid, company_id uuid, revealed_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select b.founder_id, b.company_id, taps.tapped_at
  from network.blockers b
  cross join lateral (
    select r.talk_more_at as tapped_at
    from network.replies r
    where r.blocker_id = b.id
      and r.helper_id = (select auth.uid())
      and r.talk_more_at is not null
      and r.talk_more_by_person_id = b.founder_id
    union all
    select o.booking_tapped_at
    from network.call_offers o
    where o.blocker_id = b.id
      and o.helper_id = (select auth.uid())
      and o.booking_tapped_at is not null
      and o.booking_tapped_by_person_id = b.founder_id
    order by tapped_at
    limit 1
  ) taps
  where b.id = p_blocker_id
    and (select network.has_network_access())
$$;

comment on function network.revealed_asker(uuid) is
  'G13. Who asked, for the helper who is calling: the founder who posted p_blocker_id, their '
  'company, and when they tapped "Talk more" or tapped to book. Returns a row only when the caller '
  'has a reply or call offer on that blocker carrying such a tap, recorded by the database as made '
  'by the asker. Otherwise no row. Owner''s rights: see the comment above it.';

revoke all on function network.helper_contact(uuid, uuid) from public;
revoke all on function network.revealed_asker(uuid) from public;

grant execute on function network.helper_contact(uuid, uuid) to authenticated;
grant execute on function network.revealed_asker(uuid) to authenticated;
