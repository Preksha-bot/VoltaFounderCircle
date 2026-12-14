-- =============================================================================================
-- 0006  Blockers, what other founders may see of them, and their logs
--
--   network.blockers            the whole blocker. Private to the founder's company and Volta.
--   network.shared_blockers     the part other founders may see (ASSUMPTIONS A5).
--   network.sharing_log         the sharing choice, made once, and the take-down.
--   network.blocker_status_log  every status tap.
--
-- Why two tables for one blocker: row rules work on rows, not columns. "Other founders see the
-- headline and the without-name wording but never the original text or the author" cannot be a
-- row rule on one table. So the shareable part is a row of its own, which the database itself
-- copies out when a shared blocker is posted. shared_blockers has no founder, no company and no
-- original text, so no query for another founder can return them (privacy rules 1 and 2).
--
-- It also has no INSTANT. One Submit can post a with-name card and a without-name card, add a
-- topic and share a "What helped?" line, all at the same moment. If that moment were readable
-- on each of those rows, another founder could join them on it and put the named founder's name
-- on the unnamed card. So the shared part keeps the DAY it was shared (all that "Shared today"
-- and "newest first" need), and a signed-in person is granted its columns one by one, without
-- created_at and without the hidden system columns (xmin, ctid) that would say the same thing.
--
-- Rules enforced here, whatever the app does, and the reason each refusal gives:
--   * B10   at most 4 open blockers per company          blocker_cap_reached
--   *       a blocker starts open, with no asks sent     blocker_must_start_open
--   * B12   a posted blocker's wording, headline, topic
--           and audience never change, for anyone        blocker_is_locked
--   * L5    the one exception: Volta staff merging a
--           topic into another moves its blockers, and
--           only network.merge_topic can do it           (see "The one way a topic changes")
--   * L5    no blocker is saved under a merged topic     topic_was_merged
--   *       a closed blocker stays closed                blocker_already_closed
--   *       one sharing choice per blocker               the unique constraint on sharing_log
--   * A4.5  a founder adds a topic only together with
--           a blocker that uses it                       topic_added_without_a_blocker
--   * I3    a shared blocker is on other founders'
--           boards only while the founder who posted
--           it has the network                           (network.asker_has_network, row rule)
--
-- Who writes what: a founder inserts into blockers and blocker_status_log ("Still stuck" only).
-- Nobody has write access to shared_blockers or sharing_log: the triggers below keep them.
-- A blocker is closed by inserting its outcome (migration 0009).
-- =============================================================================================

-- ---------------------------------------------------------------------------------------------
-- network.blockers
-- ---------------------------------------------------------------------------------------------

create table network.blockers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  founder_id uuid not null,
  update_month text,
  original_text text not null,
  headline text not null,
  wording text not null,
  removed_items text[] not null default '{}',
  would_help text,
  topic_id text not null references network.topics (id) on delete restrict,
  topic_set_by text not null,
  topic_certainty text not null,
  anonymity text not null,
  is_personal boolean not null default false,
  sharing_choice text not null,
  status text not null default 'open',
  asks_sent_count integer not null default 0,
  posted_at timestamptz not null,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  -- The id is made in the page and is readable by other founders (shared_blockers.blocker_id).
  -- Time-ordered ids (uuid versions 1, 6 and 7) carry the moment they were made, which would
  -- tie the cards of one Submit together again. Random ids (version 4) are what the page makes.
  constraint blockers_id_is_not_time_ordered
    check (substr(id::text, 15, 1) not in ('1', '6', '7')),
  constraint blockers_update_month_format check (update_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  -- B8: the length limits, in characters.
  constraint blockers_original_text_length check (char_length(original_text) between 1 and 2000),
  constraint blockers_headline_length check (char_length(headline) between 1 and 120),
  constraint blockers_wording_length check (char_length(wording) between 1 and 2000),
  constraint blockers_would_help_length check (char_length(would_help) between 1 and 200),
  constraint blockers_topic_set_by_is_known check (topic_set_by in ('ai', 'rules', 'founder')),
  constraint blockers_topic_certainty_is_known
    check (topic_certainty in ('placed', 'not_sure', 'picked')),
  constraint blockers_anonymity_is_known
    check (anonymity in ('yes', 'partly', 'no', 'not_checked')),
  constraint blockers_sharing_choice_is_known
    check (sharing_choice in ('with_name', 'without_name', 'volta_only')),
  constraint blockers_status_is_known
    check (status in ('open', 'solved', 'solved_with_help', 'no_longer_priority')),
  constraint blockers_closed_at_matches_status check ((status = 'open') = (closed_at is null)),
  -- Reply text is deleted 30 days after closed_at, so a close date before the post would
  -- delete it early.
  constraint blockers_closed_at_not_before_posted_at check (closed_at >= posted_at),
  constraint blockers_asks_sent_count_is_not_negative check (asks_sent_count >= 0)
);

comment on table network.blockers is
  'One row per blocker, exactly as the founder left it on the preview card. Readable by the '
  'founders of its company, coaches and Volta staff. Other founders never read this table: they '
  'read network.shared_blockers.';
comment on column network.blockers.id is
  'Made in the page before the save, so pressing Submit twice cannot make a second copy (spec 08 '
  'S9). A random uuid (version 4), never a time-ordered one.';
comment on column network.blockers.company_id is
  'The company the blocker belongs to (network.company_profiles.company_id). The cap of 4 is '
  'counted per company (B10).';
comment on column network.blockers.founder_id is
  'The founder who posted it (network.current_person.person_id).';
comment on column network.blockers.update_month is
  'The monthly update it was written in, as YYYY-MM. Null for a blocker added during the month.';
comment on column network.blockers.original_text is
  'What the founder typed, kept apart from any rewording (spec 01 G-13). Never shown to another '
  'founder.';
comment on column network.blockers.headline is
  'The one-line headline, as left on the card. Used on cards, lists and in the weekly email.';
comment on column network.blockers.wording is
  'The wording as left on the card: the without-name wording, the founder''s edit of it, or their '
  'own words after "Use my own words".';
comment on column network.blockers.removed_items is
  'The "We took out: ..." list, as kinds of thing ("a customer''s name"), never the removed values '
  'themselves.';
comment on column network.blockers.would_help is
  'The optional "Would help" line (B3). Null when the founder''s text asked for nothing.';
comment on column network.blockers.topic_set_by is
  'Whose choice the saved topic is: ai (the AI step), rules (the word rules) or founder (picked or '
  'changed on the card).';
comment on column network.blockers.topic_certainty is
  'What the tidy step said about the topic, as a word and never a number (spec 06 C7): placed (it '
  'placed the blocker), not_sure (too vague to place: such a blocker gets no asks, E7), picked (it '
  'gave no verdict, for example the AI was unavailable, and the founder picked).';
comment on column network.blockers.anonymity is
  'The tidy step''s answer to "can this be made anonymous?": yes, partly or no; not_checked when '
  'it gave no answer because the AI was unavailable (C8). The recognition warning shows for '
  'partly, no and not_checked (B4).';
comment on column network.blockers.is_personal is
  'The tidy step''s "personal or sensitive" mark, saved so matching can treat such blockers '
  'differently later (E8).';
comment on column network.blockers.sharing_choice is
  'Who sees it: with_name, without_name or volta_only. Chosen once, never changed (B1, B12).';
comment on column network.blockers.status is
  'open, or how it ended: solved, solved_with_help, no_longer_priority. "Still stuck" is a tap in '
  'blocker_status_log that leaves the blocker open.';
comment on column network.blockers.asks_sent_count is
  'How many founders have been asked about it. All the asker ever sees of the asks (spec 03 R15, '
  'R17).';
comment on column network.blockers.posted_at is
  'When the founder finished the card. The date on "Shared today" and the start of the 30-day '
  'flag.';
comment on column network.blockers.closed_at is
  'When it got a final status. Reply text is deleted 30 days after this.';

create index blockers_company_id_status_idx on network.blockers (company_id, status);
create index blockers_founder_id_idx on network.blockers (founder_id);
create index blockers_topic_id_idx on network.blockers (topic_id);
create index blockers_open_by_posted_at_idx on network.blockers (posted_at) where status = 'open';
create index blockers_closed_at_idx on network.blockers (closed_at) where closed_at is not null;

-- One lock per company for everything that changes how many open blockers it has: a new
-- blocker (the cap, below) and a final status (migration 0011). Whoever comes second waits for
-- the first transaction to end and then sees what it wrote.
create function network.lock_company_blockers(p_company_id uuid)
returns void
language sql
set search_path = ''
as $$
  select pg_advisory_xact_lock(
    hashtextextended('network.blockers.cap:' || p_company_id::text, 0)
  )
$$;

comment on function network.lock_company_blockers(uuid) is
  'Takes the lock that every save adding or closing a blocker of this company waits on, until the '
  'transaction ends (B10, spec 08 S9).';

-- B10. Two tabs, or two co-founders, must not slip a fifth blocker in, so the count is taken
-- under a lock that every insert for the same company waits on.
create function network.keep_open_blockers_within_cap()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  c_max_open_blockers constant integer := 4;
begin
  -- A person cannot set these three columns at all (see the grants below). This is the second
  -- lock, and it holds for the jobs too: a closed blocker needs an outcome behind it, and the
  -- count of asks belongs to the asks.
  if new.status <> 'open' or new.closed_at is not null or new.asks_sent_count <> 0 then
    raise exception 'blocker_must_start_open' using errcode = 'P0001';
  end if;

  perform network.lock_company_blockers(new.company_id);

  -- A second press of Submit sends the same id again. That row is skipped by the insert's
  -- "on conflict do nothing", so it must not be counted as a fifth blocker here.
  if exists (select 1 from network.blockers b where b.id = new.id) then
    return new;
  end if;

  if (
    select count(*)
    from network.blockers b
    where b.company_id = new.company_id and b.status = 'open'
  ) >= c_max_open_blockers then
    raise exception 'blocker_cap_reached' using errcode = 'P0001';
  end if;

  return new;
end
$$;

comment on function network.keep_open_blockers_within_cap() is
  'Trigger, B10: refuses a new blocker when its company already has 4 open (blocker_cap_reached), '
  'and one that does not start open with no asks sent (blocker_must_start_open).';

create trigger blockers_keep_within_cap
  before insert on network.blockers
  for each row execute function network.keep_open_blockers_within_cap();

-- ---------------------------------------------------------------------------------------------
-- The one way a topic changes on a posted blocker (ASSUMPTIONS D5, D6; Laura 20 Nov, L5)
-- ---------------------------------------------------------------------------------------------

-- Volta staff can merge an added topic into another one, which moves the blockers under it.
-- That is the ONE sanctioned change to a posted blocker, and it is made by
-- network.merge_topic (migration 0013) and by nothing else.
--
-- How the two lock triggers below know the merge function is the one asking: before it moves
-- anything, the function writes its row in network.topic_changes with is_in_progress = true,
-- and sets it to false when it has finished. The triggers let a topic change through only when
-- such a row exists for exactly that pair of topics. Nobody else can make one:
--   * a signed-in person has no write privilege on network.topic_changes, and none on
--     network.blockers or network.shared_blockers either;
--   * service_role's write privileges on network.topic_changes are taken away (0005), so a job
--     cannot write the row;
--   * a row left "in progress" cannot be committed (a check at commit, 0005), and an
--     uncommitted row is invisible to every other transaction. So the permission exists only
--     inside the one transaction that is running the merge.
-- The function runs with owner's rights, which is how it writes that row. The database's
-- owner, working by hand, is refused like everyone else unless they write the same row first
-- (and take it away again before they commit). This guards against our own code, signed-in
-- people and the jobs. Nothing inside a database guards against its owner.
create function network.topic_merge_is_moving(p_from_topic_id text, p_into_topic_id text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from network.topic_changes c
    where c.kind = 'merged'
      and c.is_in_progress
      and c.topic_id = p_from_topic_id
      and c.into_topic_id = p_into_topic_id
  )
$$;

comment on function network.topic_merge_is_moving(text, text) is
  'L5. True only inside the transaction in which network.merge_topic is moving the rows of '
  'p_from_topic_id to p_into_topic_id. The two lock triggers ask it before they let a topic '
  'change. Runs with the caller''s rights: for anyone who is not running the merge it finds no '
  'row.';

-- B12 and privacy rule 3. There is no exception for service_role or the table's owner: the
-- trigger fires for everyone. To reword a blocker a founder takes it down and adds a new one.
-- The topic alone may change, and only as described above.
create function network.keep_blocker_locked()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (
    new.id, new.company_id, new.founder_id, new.update_month, new.original_text, new.headline,
    new.wording, new.removed_items, new.would_help, new.topic_set_by, new.topic_certainty,
    new.anonymity, new.is_personal, new.sharing_choice, new.posted_at
  ) is distinct from (
    old.id, old.company_id, old.founder_id, old.update_month, old.original_text, old.headline,
    old.wording, old.removed_items, old.would_help, old.topic_set_by, old.topic_certainty,
    old.anonymity, old.is_personal, old.sharing_choice, old.posted_at
  ) then
    raise exception 'blocker_is_locked' using errcode = 'P0001';
  end if;

  if new.topic_id is distinct from old.topic_id
    and not network.topic_merge_is_moving(old.topic_id, new.topic_id) then
    raise exception 'blocker_is_locked' using errcode = 'P0001';
  end if;

  if old.status <> 'open'
    and (new.status, new.closed_at) is distinct from (old.status, old.closed_at) then
    raise exception 'blocker_already_closed' using errcode = 'P0001';
  end if;

  return new;
end
$$;

comment on function network.keep_blocker_locked() is
  'Trigger, B12: once posted, only a blocker''s status, closed_at and asks_sent_count may change '
  '(blocker_is_locked), and a closed blocker cannot be reopened or closed again '
  '(blocker_already_closed). L5: its topic changes only while network.merge_topic is moving that '
  'topic''s rows.';

create trigger blockers_keep_locked
  before update on network.blockers
  for each row execute function network.keep_blocker_locked();

-- L5. A merged topic holds nothing. The save functions already put a blocker that names a
-- merged topic under the topic it was merged into (migration 0011); this refuses one inserted
-- straight into the table. It takes the topic list's lock first, as a merge does, so a blocker
-- cannot slip under a topic while that topic is being merged away. Its name sorts after
-- blockers_keep_within_cap, so the company's lock is still taken first.
create function network.refuse_blocker_under_a_merged_topic()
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

comment on function network.refuse_blocker_under_a_merged_topic() is
  'Trigger, L5: a new blocker cannot be saved under a topic that was merged into another '
  '(topic_was_merged).';

create trigger blockers_refuse_a_merged_topic
  before insert on network.blockers
  for each row execute function network.refuse_blocker_under_a_merged_topic();

-- ---------------------------------------------------------------------------------------------
-- network.shared_blockers
-- ---------------------------------------------------------------------------------------------

create table network.shared_blockers (
  blocker_id uuid primary key references network.blockers (id) on delete cascade,
  headline text not null,
  wording text not null,
  would_help text,
  topic_id text not null references network.topics (id) on delete restrict,
  shown_name text,
  shown_company text,
  shared_on date not null,
  is_open boolean not null default true,
  created_at timestamptz not null default now(),
  -- Name and company always go together (spec 01 S-1).
  constraint shared_blockers_name_and_company_go_together
    check ((shown_name is null) = (shown_company is null))
);

comment on table network.shared_blockers is
  'What other founders may see of a blocker shared with or without a name. It exists only for a '
  'shared blocker, and holds no founder id, no company id, no original text and no instant. Open '
  'rows are readable by every founder who has the network; a closed row only by the blocker''s own '
  'company, Volta, and a founder who replied or offered a call on it. Written by the database '
  'only.';
comment on column network.shared_blockers.blocker_id is
  'The blocker this is the shared part of. An opaque, random id: it says nothing about who posted '
  'or when.';
comment on column network.shared_blockers.wording is
  'The wording as posted. For a without-name share this is the only text another founder ever '
  'sees.';
comment on column network.shared_blockers.shown_name is
  'The founder''s name. Filled ONLY for a with_name share; null means "a founder (name not '
  'shared)".';
comment on column network.shared_blockers.shown_company is
  'The company''s name. Filled ONLY for a with_name share, always together with shown_name.';
comment on column network.shared_blockers.shared_on is
  'The day it was shared, in Atlantic time (network.atlantic_day): the date on "Shared today". A '
  'day, never an instant: see the top of this file. The board is ordered by this, newest first '
  '(F1), then by blocker_id, which is random and so gives a stable order that says nothing about '
  'which card was saved first.';
comment on column network.shared_blockers.created_at is
  'Bookkeeping. Not readable by a signed-in person: it is the instant of the save that posted the '
  'blocker.';
comment on column network.shared_blockers.is_open is
  'False once the blocker has a final status or is taken down. A closed blocker leaves the board.';

create index shared_blockers_open_by_shared_on_idx
  on network.shared_blockers (shared_on desc, blocker_id) where is_open;
create index shared_blockers_topic_id_idx on network.shared_blockers (topic_id);

create function network.keep_shared_blocker_locked()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (
    new.blocker_id, new.headline, new.wording, new.would_help, new.shown_name, new.shown_company,
    new.shared_on
  ) is distinct from (
    old.blocker_id, old.headline, old.wording, old.would_help, old.shown_name, old.shown_company,
    old.shared_on
  ) or (new.is_open and not old.is_open) then
    raise exception 'shared_blocker_is_locked' using errcode = 'P0001';
  end if;

  -- L5: the topic follows the blocker's, and only while network.merge_topic is moving it.
  if new.topic_id is distinct from old.topic_id
    and not network.topic_merge_is_moving(old.topic_id, new.topic_id) then
    raise exception 'shared_blocker_is_locked' using errcode = 'P0001';
  end if;

  return new;
end
$$;

comment on function network.keep_shared_blocker_locked() is
  'Trigger, B12: the shared part of a blocker never changes, for anyone. It can only go from open '
  'to closed (shared_blocker_is_locked). L5: its topic changes only while network.merge_topic is '
  'moving that topic''s rows.';

create trigger shared_blockers_keep_locked
  before update on network.shared_blockers
  for each row execute function network.keep_shared_blocker_locked();

-- ---------------------------------------------------------------------------------------------
-- network.sharing_log
-- ---------------------------------------------------------------------------------------------

create table network.sharing_log (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references network.blockers (id) on delete cascade,
  person_id uuid not null,
  event text not null,
  sharing_choice text not null,
  logged_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint sharing_log_event_is_known check (event in ('choice_made', 'taken_down')),
  constraint sharing_log_sharing_choice_is_known
    check (sharing_choice in ('with_name', 'without_name', 'volta_only')),
  -- One sharing choice per blocker, and one take-down. This also serves look-ups by blocker.
  constraint sharing_log_one_row_per_blocker_and_event unique (blocker_id, event)
);

comment on table network.sharing_log is
  'The record that a sharing choice was made (once per blocker) and that the blocker later came '
  'down. Readable by Volta staff only. Written by the database only.';
comment on column network.sharing_log.person_id is
  'The founder who made the choice, or who gave the final status that took the blocker down.';
comment on column network.sharing_log.event is
  'choice_made when the blocker was posted; taken_down when it got a final status, by "Take down" '
  'or at a monthly update.';
comment on column network.sharing_log.sharing_choice is
  'The blocker''s sharing choice, repeated on both rows so the log reads on its own.';
comment on column network.sharing_log.logged_at is 'When it happened.';

-- ---------------------------------------------------------------------------------------------
-- Posting: the shared part and the log row are made by the database
-- ---------------------------------------------------------------------------------------------

-- SECURITY DEFINER, on purpose. No person has write access to shared_blockers or sharing_log,
-- so that nobody can post a "shared" row whose words differ from the blocker's, or put someone
-- else's name on one. This trigger is the only writer. It copies from the new blocker row and
-- reads the founder's own name and company through the OS connection views, and it returns
-- nothing to the caller.
create function network.publish_new_blocker()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shown_name text;
  v_shown_company text;
begin
  if new.sharing_choice = 'with_name' then
    select p.full_name into v_shown_name
    from network.company_people p
    where p.person_id = new.founder_id and p.company_id = new.company_id;

    select c.name into v_shown_company
    from network.company_profiles c
    where c.company_id = new.company_id;

    if v_shown_name is null or v_shown_company is null then
      raise exception 'founder_not_found' using errcode = 'P0001';
    end if;
  end if;

  if new.sharing_choice <> 'volta_only' then
    insert into network.shared_blockers (
      blocker_id, headline, wording, would_help, topic_id, shown_name, shown_company, shared_on
    )
    values (
      new.id, new.headline, new.wording, new.would_help, new.topic_id, v_shown_name,
      -- The day only. The instant stays on the private row (blockers.posted_at).
      v_shown_company, network.atlantic_day(new.posted_at)
    );
  end if;

  insert into network.sharing_log (blocker_id, person_id, event, sharing_choice, logged_at)
  values (new.id, new.founder_id, 'choice_made', new.sharing_choice, new.posted_at);

  return null;
end
$$;

comment on function network.publish_new_blocker() is
  'Trigger: when a blocker is posted, copies its shareable part into shared_blockers (unless it is '
  'volta_only), adding the founder''s name and company only for a with_name share, and logs the '
  'sharing choice. Raises founder_not_found. Owner''s rights: see the comment above it.';

create trigger blockers_publish_when_posted
  after insert on network.blockers
  for each row execute function network.publish_new_blocker();

-- ---------------------------------------------------------------------------------------------
-- network.blocker_status_log
-- ---------------------------------------------------------------------------------------------

create table network.blocker_status_log (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references network.blockers (id) on delete cascade,
  status text not null,
  update_month text,
  tapped_by_person_id uuid not null,
  tapped_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint blocker_status_log_status_is_known
    check (status in ('still_stuck', 'solved', 'solved_with_help', 'no_longer_priority')),
  constraint blocker_status_log_update_month_format
    check (update_month ~ '^\d{4}-(0[1-9]|1[0-2])$')
);

comment on table network.blocker_status_log is
  'Every status tap on a blocker, with its date. Readable by whoever can read the blocker. A '
  'founder inserts "Still stuck" taps; the row for a final status is written by the database when '
  'the blocker closes.';
comment on column network.blocker_status_log.id is
  'May be made in the page (the tap''s id), so a repeated press logs once.';
comment on column network.blocker_status_log.status is
  'still_stuck keeps the blocker open. The other three are final.';
comment on column network.blocker_status_log.update_month is
  'The monthly update the tap was given in, as YYYY-MM. Null for a tap made during the month.';
comment on column network.blocker_status_log.tapped_at is
  'When the founder tapped. A blocker with no tap since the last update comes back at the next one '
  '(spec 01 B-8).';

create index blocker_status_log_blocker_id_tapped_at_idx
  on network.blocker_status_log (blocker_id, tapped_at desc);

-- A monthly update asks about each open blocker once, so a repeated Submit logs nothing twice.
create unique index blocker_status_log_one_still_stuck_per_update
  on network.blocker_status_log (blocker_id, update_month)
  where update_month is not null and status = 'still_stuck';

create function network.check_still_stuck_tap()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'still_stuck' and not exists (
    select 1 from network.blockers b where b.id = new.blocker_id and b.status = 'open'
  ) then
    raise exception 'blocker_already_closed' using errcode = 'P0001';
  end if;

  return new;
end
$$;

comment on function network.check_still_stuck_tap() is
  'Trigger: "Still stuck" can only be said of an open blocker (blocker_already_closed).';

create trigger blocker_status_log_check_still_stuck
  before insert on network.blocker_status_log
  for each row execute function network.check_still_stuck_tap();

-- ---------------------------------------------------------------------------------------------
-- A founder adds a topic only together with a blocker that uses it (spec 02 A4.5, A4.9)
-- ---------------------------------------------------------------------------------------------

-- Checked when the transaction commits, so the topic and its blocker can be inserted in either
-- order inside one save. It applies to signed-in people; the seed script and jobs
-- (service_role) may add topics on their own.
create function network.check_added_topic_has_a_blocker()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not exists (
    select 1 from network.blockers b where b.topic_id = new.id
  ) then
    raise exception 'topic_added_without_a_blocker' using errcode = 'P0001';
  end if;

  return null;
end
$$;

comment on function network.check_added_topic_has_a_blocker() is
  'Trigger, at commit: a topic added by a signed-in person must have a blocker of theirs under it '
  'by the end of the same transaction (topic_added_without_a_blocker).';

create constraint trigger topics_added_with_a_blocker
  after insert on network.topics
  deferrable initially deferred
  for each row execute function network.check_added_topic_has_a_blocker();

revoke all on function network.lock_company_blockers(uuid) from public;
revoke all on function network.keep_open_blockers_within_cap() from public;
revoke all on function network.topic_merge_is_moving(text, text) from public;
revoke all on function network.keep_blocker_locked() from public;
revoke all on function network.refuse_blocker_under_a_merged_topic() from public;
revoke all on function network.keep_shared_blocker_locked() from public;
revoke all on function network.publish_new_blocker() from public;
revoke all on function network.check_still_stuck_tap() from public;
revoke all on function network.check_added_topic_has_a_blocker() from public;

-- ---------------------------------------------------------------------------------------------
-- Is a shared blocker still asking for help (I3)
-- ---------------------------------------------------------------------------------------------

-- SECURITY DEFINER, on purpose. The network is switched on founder by founder (I3), and a
-- founder who is taken off the pilot list can no longer open their blocker, read a reply to it
-- or take it down. So their shared blockers must leave every other founder's board and help
-- page for as long as they are off, the way the weekly job already stops asking about them and
-- the directory stops listing them. The row rule on shared_blockers needs the answer, but
-- shared_blockers has no founder on purpose, a founder cannot read another company's row in
-- network.blockers, and network.person_has_network answers a founder about themselves only.
-- This function crosses those two row rules to answer yes or no, and nothing else:
--   * it returns no column of the blocker, and never who posted it;
--   * it answers false to a caller without the network, and for a Volta-only blocker, an
--     unknown id and a founder off the list alike, so it cannot be used to find out that a
--     Volta-only blocker exists;
--   * for a blocker the caller can already see on the board it says only what the board shows.
-- It does not read network.pilot_list itself: network.person_has_network stays the one reader.
create function network.asker_has_network(p_blocker_id uuid)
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
        and b.sharing_choice <> 'volta_only'
        and network.person_has_network(b.founder_id)
    )
$$;

comment on function network.asker_has_network(uuid) is
  'I3. True when the blocker is shared and the founder who posted it still has the Founder '
  'network. Used by the row rule that puts open shared blockers on other founders'' boards. '
  'False for a caller without the network, a Volta-only blocker and an unknown id. Owner''s '
  'rights: see the comment above it.';

revoke all on function network.asker_has_network(uuid) from public;

-- ---------------------------------------------------------------------------------------------
-- Grants and row rules
-- ---------------------------------------------------------------------------------------------

-- Called from the cap trigger and from the save functions, with the caller's rights.
grant execute on function network.lock_company_blockers(uuid) to authenticated, service_role;
-- Called from the two lock triggers, with the rights of whoever is updating the row.
grant execute on function network.topic_merge_is_moving(text, text) to authenticated, service_role;
-- Called from the row rule on shared_blockers, so by signed-in people only. The jobs are not
-- subject to row rules and ask network.person_has_network(founder) themselves.
grant execute on function network.asker_has_network(uuid) to authenticated;

-- A founder sets what they wrote on the card and nothing else. status, closed_at and
-- asks_sent_count are facts the database keeps (an outcome closes a blocker, an ask is
-- counted), and created_at is its own bookkeeping: none of the four can be set by a person.
grant select on network.blockers to authenticated;
grant insert (
  id, company_id, founder_id, update_month, original_text, headline, wording, removed_items,
  would_help, topic_id, topic_set_by, topic_certainty, anonymity, is_personal, sharing_choice,
  posted_at
) on network.blockers to authenticated;

-- Column by column, without created_at: see the top of this file. With no table-wide grant the
-- hidden system columns (xmin, ctid) are refused too.
grant select (
  blocker_id, headline, wording, would_help, topic_id, shown_name, shown_company, shared_on,
  is_open
) on network.shared_blockers to authenticated;

grant select on network.sharing_log to authenticated;
grant select on network.blocker_status_log to authenticated;
grant insert (id, blocker_id, status, update_month, tapped_by_person_id, tapped_at)
  on network.blocker_status_log to authenticated;

alter table network.blockers enable row level security;
alter table network.shared_blockers enable row level security;
alter table network.sharing_log enable row level security;
alter table network.blocker_status_log enable row level security;

-- B14: every founder of the company; coaches and Volta staff see all.
create policy blockers_read_by_company_and_volta on network.blockers
  for select to authenticated
  using (
    (select network.is_staff_or_coach())
    or (
      company_id = (select network.my_company_id())
      and (select network.has_network_access())
    )
  );

create policy blockers_posted_by_own_founders on network.blockers
  for insert to authenticated
  with check (
    company_id = (select network.my_company_id())
    and founder_id = (select auth.uid())
    and (select network.my_role()) = 'founder'
    and (select network.has_network_access())
  );

-- The board. An open shared blocker is read by everyone with the network, for as long as the
-- founder who posted it has the network too (I3): taken off the pilot list, they can neither
-- read a reply nor take the blocker down, so it stops asking for help until they are back on.
-- The board, its count, "I've been through this" and the help page all read through this rule,
-- so they agree with the weekly job, which asks nobody about such a blocker. A second policy in
-- migration 0008 lets a helper keep reading the shared part of a blocker they replied to, after
-- it closes and while its founder is off the list.
create policy shared_blockers_open_read_by_everyone_with_the_network on network.shared_blockers
  for select to authenticated
  using (
    is_open
    and (select network.has_network_access())
    and network.asker_has_network(blocker_id)
  );

-- Whoever can read the blocker itself (its company, coaches, staff) can read its shared part,
-- open or closed. The blockers row rule decides: the sub-select returns a row only for them.
create policy shared_blockers_read_by_whoever_reads_the_blocker on network.shared_blockers
  for select to authenticated
  using (exists (select 1 from network.blockers b where b.id = shared_blockers.blocker_id));

create policy sharing_log_read_by_staff on network.sharing_log
  for select to authenticated
  using ((select network.my_role()) = 'staff');

create policy blocker_status_log_read_by_whoever_reads_the_blocker on network.blocker_status_log
  for select to authenticated
  using (exists (select 1 from network.blockers b where b.id = blocker_status_log.blocker_id));

-- Only "Still stuck" is tapped straight into the log. A final status goes in as an outcome
-- (migration 0009), which writes its own log row.
create policy blocker_status_log_still_stuck_tapped_by_own_founders on network.blocker_status_log
  for insert to authenticated
  with check (
    status = 'still_stuck'
    and tapped_by_person_id = (select auth.uid())
    and (select network.my_role()) = 'founder'
    and (select network.has_network_access())
    and exists (
      select 1
      from network.blockers b
      where b.id = blocker_status_log.blocker_id
        and b.company_id = (select network.my_company_id())
    )
  );
