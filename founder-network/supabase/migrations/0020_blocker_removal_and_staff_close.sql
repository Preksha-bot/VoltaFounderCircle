-- =============================================================================================
-- 0020  Taking a blocker down, Volta staff closing one, and how long a closed blocker is kept
--
-- The product owner's decisions of 11 Dec (ASSUMPTIONS B18, B19, I5). A blocker now ends in one
-- of four ways, and each is kept differently:
--
--   How it ended                          Kept in the database
--   Solved, Solved with a founder's help  always
--   No longer a priority                  for 6 months after it closed, then deleted (B19)
--   Taken down                            deleted at once, everywhere (B18)
--   (still open)                          never closed or deleted by a job: only a founder of
--                                         its company or Volta staff end it
--
-- B18 replaces B11: until now the founder's "Take down" asked for one of the three final
-- statuses and closed the blocker. From here on it REMOVES the blocker. The three final
-- statuses stay exactly as they were, and are how a founder closes a blocker.
--
-- I5: people with the STAFF role (never coaches) may take down any blocker at any time, and
-- may close an open one.
--
--   network.blocker_removals          the record that a blocker was removed. No words.
--   network.take_down_blocker         removes one blocker: its founders (open ones), or staff.
--   network.close_blocker_as_staff    staff give an open blocker a final status.
--   network.delete_expired_blockers   the daily clean-up of "No longer a priority" blockers.
--   network.outcomes.closed_by_role   who closed a blocker: founder or staff.
--   network.job_runs                  two more job names.
--
-- HOW A BLOCKER IS REMOVED: its row in network.blockers is deleted, and every table that points
-- at it follows by its own foreign key (on delete cascade): shared_blockers, sharing_log,
-- blocker_status_log, asks, replies and reply_texts, call_offers and call_offer_details,
-- outcomes, and through outcomes shared_answers and its "This helped" marks. Nothing of the
-- blocker stays readable. The one row that stays is a founder's own been_there row that came
-- from it (source_blocker_id is "on delete set null"): that a founder has been through a topic
-- is theirs, not the blocker's. No trigger fires on a delete of any of these tables, so the
-- lock on a posted blocker (B12), which is about changing one, does not stand in the way.
--
-- Not reached by a removal, because they hold no word of the blocker: an id in
-- network.flags_sent (the 30-day flag) and in network.digests_sent.contents. An email that was
-- already sent cannot be taken back.
--
-- Time is a parameter (p_now), as everywhere: see docs/database.md, section 13, "Business
-- dates".
--
-- Reasons the functions give: not_permitted (Postgres's own code 42501, as a refused row rule
-- has), invalid_payload, blocker_not_found, blocker_already_closed.
-- =============================================================================================

-- ---------------------------------------------------------------------------------------------
-- network.blocker_removals
-- ---------------------------------------------------------------------------------------------

create table network.blocker_removals (
  id uuid primary key default gen_random_uuid(),
  -- A plain id with no foreign key: the blocker it names is gone.
  blocker_id uuid not null,
  company_id uuid not null,
  reason text not null,
  removed_by_role text not null,
  removed_by_person_id uuid,
  status_at_removal text not null,
  sharing_choice text not null,
  posted_at timestamptz not null,
  removed_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint blocker_removals_reason_is_known
    check (reason in ('taken_down', 'no_longer_priority_expired')),
  constraint blocker_removals_removed_by_role_is_known
    check (removed_by_role in ('founder', 'staff', 'job')),
  -- A job acts for nobody; a take-down always has a person behind it.
  constraint blocker_removals_person_matches_role
    check ((removed_by_role = 'job') = (removed_by_person_id is null)),
  -- People take blockers down; only the job removes one because its 6 months are over.
  constraint blocker_removals_reason_matches_role
    check ((reason = 'no_longer_priority_expired') = (removed_by_role = 'job')),
  constraint blocker_removals_status_at_removal_is_known
    check (status_at_removal in ('open', 'solved', 'solved_with_help', 'no_longer_priority')),
  -- B19: the clean-up removes "No longer a priority" blockers and no others.
  constraint blocker_removals_expired_was_no_longer_priority
    check (reason <> 'no_longer_priority_expired' or status_at_removal = 'no_longer_priority'),
  -- B18: a founder takes down an open blocker only. Staff may take down any (I5).
  constraint blocker_removals_founder_removes_open_only
    check (removed_by_role <> 'founder' or status_at_removal = 'open'),
  constraint blocker_removals_sharing_choice_is_known
    check (sharing_choice in ('with_name', 'without_name', 'volta_only'))
);

comment on table network.blocker_removals is
  'B18, B19. One row per blocker that was removed: taken down by a founder of its company or by '
  'Volta staff, or deleted by the daily clean-up 6 months after it closed as "No longer a '
  'priority". It holds no word of the blocker: no text, no headline, no topic and no name '
  '(privacy rule 6). Readable by Volta staff only. Written by network.take_down_blocker and '
  'network.delete_expired_blockers; no signed-in person writes it.';
comment on column network.blocker_removals.blocker_id is
  'The id the blocker had. Not a foreign key: the blocker is gone.';
comment on column network.blocker_removals.company_id is
  'The company the blocker belonged to (network.company_profiles.company_id).';
comment on column network.blocker_removals.reason is
  'taken_down (a person removed it) or no_longer_priority_expired (the clean-up, B19).';
comment on column network.blocker_removals.removed_by_role is
  'founder, staff, or job for the daily clean-up.';
comment on column network.blocker_removals.removed_by_person_id is
  'The person who took it down (network.current_person.person_id). Null for the job.';
comment on column network.blocker_removals.status_at_removal is
  'The blocker''s status when it was removed: open, or how it had ended.';
comment on column network.blocker_removals.sharing_choice is
  'Who could see the blocker: with_name, without_name or volta_only.';
comment on column network.blocker_removals.posted_at is 'When the blocker had been posted.';
comment on column network.blocker_removals.removed_at is
  'When it was removed, from the app''s clock.';

create index blocker_removals_blocker_id_idx on network.blocker_removals (blocker_id);
create index blocker_removals_removed_at_idx on network.blocker_removals (removed_at desc);

grant select on network.blocker_removals to authenticated;

alter table network.blocker_removals enable row level security;

create policy blocker_removals_read_by_staff on network.blocker_removals
  for select to authenticated
  using ((select network.my_role()) = 'staff');

-- ---------------------------------------------------------------------------------------------
-- Who closed a blocker: a founder of its company, or Volta staff (I5)
-- ---------------------------------------------------------------------------------------------

alter table network.outcomes
  add column closed_by_role text not null default 'founder',
  add constraint outcomes_closed_by_role_is_known check (closed_by_role in ('founder', 'staff')),
  -- Staff say how it ended and nothing more: "What helped?" and "Who helped?" are the
  -- founder's to give, and a staff close belongs to no monthly update.
  add constraint outcomes_staff_close_says_nothing_more
    check (
      closed_by_role = 'founder'
      or (
        helped_by_person_id is null
        and what_helped is null
        and not is_shared
        and update_month is null
      )
    );

comment on column network.outcomes.closed_by_role is
  'I5. Who gave the final status: founder (a founder of the blocker''s company, the default) or '
  'staff (network.close_blocker_as_staff). No signed-in person can set it: it is not among the '
  'columns of the insert grant, and the founders'' row rule asks for founder.';
comment on column network.outcomes.closed_by_person_id is
  'The person who gave the final status: a founder of the blocker''s company, or a member of '
  'Volta staff when closed_by_role is staff. A founder who closes a blocker as solved is the one '
  'credited with having been through its topic; when staff close it, the founder who posted it '
  'is.';
comment on table network.outcomes is
  'One row per closed blocker: how it ended, who helped, what helped. Readable by whoever can read '
  'the blocker (its company, coaches, Volta staff). The line reaches other founders only through '
  'network.shared_answers, and only if the founder chose to share it. Inserted by a founder of the '
  'blocker''s company, or for Volta staff by network.close_blocker_as_staff (I5); never changed.';

-- The second lock on closed_by_role. The insert grant (migration 0009) names the columns a
-- person may set and this one is not among them; the row rule says so too.
alter policy outcomes_given_by_own_founders on network.outcomes
  with check (
    closed_by_person_id = (select auth.uid())
    and closed_by_role = 'founder'
    and (select network.my_role()) = 'founder'
    and (select network.has_network_access())
    and exists (
      select 1
      from network.blockers b
      where b.id = outcomes.blocker_id and b.company_id = (select network.my_company_id())
    )
  );

-- The trigger of migration 0009, re-created for one change: when Volta staff close a blocker as
-- solved, the "been through this topic" row goes to the founder who POSTED the blocker, never
-- to the member of staff, who is no founder and must not turn up in matching. Everything else is
-- as it was. sharing_log.person_id and blocker_status_log.tapped_by_person_id carry no rule
-- about who the person is, so a staff close logs the member of staff in both.
--
-- SECURITY DEFINER, on purpose, as before: no person has write access to blockers.status,
-- shared_blockers, sharing_log, shared_answers or "solved" rows in been_there, so that none of
-- them can be written without an outcome behind it. It touches our own tables only and returns
-- nothing to the caller. It takes the topic list's lock BEFORE it changes the blocker (L5;
-- docs/database.md, section 9, "Concurrency").
create or replace function network.close_blocker_for_outcome()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_topic_id text;
  v_sharing_choice text;
  v_founder_id uuid;
begin
  perform network.lock_topic_list();

  update network.blockers
  set status = new.final_status, closed_at = new.closed_at
  where id = new.blocker_id and status = 'open'
  returning topic_id, sharing_choice, founder_id into v_topic_id, v_sharing_choice, v_founder_id;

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
  -- I5: closed by staff, the founder who posted it is the one who has been through it.
  if new.final_status in ('solved', 'solved_with_help') then
    insert into network.been_there (person_id, topic_id, source, source_blocker_id, happened_at)
    values (
      case when new.closed_by_role = 'staff' then v_founder_id else new.closed_by_person_id end,
      v_topic_id,
      'solved',
      new.blocker_id,
      new.closed_at
    )
    on conflict on constraint been_there_one_per_person_topic_and_source do nothing;
  end if;

  return null;
end
$$;

comment on function network.close_blocker_for_outcome() is
  'Trigger: an outcome closes its blocker. Sets the final status and closed_at, takes the shared '
  'part off the board, logs the close and the status, publishes the "What helped?" line if '
  'shared, and adds the "solved" been-there row: for the founder who closed it, or, when Volta '
  'staff closed it (I5), for the founder who posted it. Takes the topic list''s lock first (L5). '
  'Raises blocker_already_closed. Owner''s rights: see the comment above it.';

revoke all on function network.close_blocker_for_outcome() from public;

-- What the two logs now say. A final status takes a blocker off the board; "Take down" (B18)
-- deletes the blocker, these rows with it, and is recorded in network.blocker_removals.
comment on column network.sharing_log.person_id is
  'The founder who made the choice, or the person who gave the final status: a founder of the '
  'blocker''s company, or a member of Volta staff (I5).';
comment on column network.sharing_log.event is
  'choice_made when the blocker was posted; taken_down when it got a final status and so left '
  'the board. A blocker removed by "Take down" (B18) has no row here any more: its removal is in '
  'network.blocker_removals.';
comment on table network.sharing_log is
  'The record that a sharing choice was made (once per blocker) and that the blocker later left '
  'the board with a final status. Readable by Volta staff only. Written by the database only. '
  'Deleted with its blocker.';
comment on column network.blocker_status_log.tapped_by_person_id is
  'Who tapped: a founder of the blocker''s company, or for a final status given by Volta staff '
  '(I5) the member of staff.';
comment on column network.shared_blockers.is_open is
  'False once the blocker has a final status. A closed blocker leaves the board. A blocker that '
  'is taken down (B18) has no row at all.';
comment on column network.blockers.closed_at is
  'When it got a final status. Reply text is deleted 30 days after this, and a blocker closed as '
  '"No longer a priority" is deleted 6 months after it (B19).';
comment on function network.set_blocker_status(jsonb, timestamptz) is
  'A status tap made during the month by a founder of the blocker''s company (spec 01 B-2). '
  '"Still stuck" is logged and the blocker stays open; a final status closes the blocker, with '
  'the optional "who helped" and "What helped?". Returns true when it changed something, false '
  'for a repeat. Taking a blocker down is network.take_down_blocker (B18).';

-- ---------------------------------------------------------------------------------------------
-- Take a blocker down (B18, I5)
-- ---------------------------------------------------------------------------------------------

-- SECURITY DEFINER, on purpose. No person has delete rights on network.blockers or on any table
-- that hangs from it, and none may write network.blocker_removals, so that this function is the
-- only way a person removes a blocker and no removal goes unrecorded. Staff could not use the
-- founders' rights anyway: they belong to no company. What it does, and for whom:
--   * it checks the caller first: the staff role (any blocker, in any status), or a founder
--     who has the network (an OPEN blocker of their own company). Anyone else is refused with
--     not_permitted, whatever id they send: a coach, a founder off the pilot list, the jobs;
--   * for a founder, a blocker of another company is treated exactly like an id that does not
--     exist (false), so the function cannot be used to find out that a blocker exists;
--   * it deletes rows of our own tables only, takes the time as a parameter and returns a
--     boolean, never a row.
--
-- Locks, in the order every save keeps (docs/database.md, section 9, "Concurrency"): the
-- company's lock (a take-down of an open blocker frees one of the company's 4 slots: B10), then
-- the topic list's lock, then rows. The topic list's lock is taken because the delete reaches
-- rows a merge of the blocker's topic also changes (the blocker, its shared part, a shared
-- answer, been-there rows): holding it, a take-down and a merge run one after the other and
-- cannot be left waiting for each other's rows. The company's id is read once before the locks,
-- to know which lock to take, and the blocker is read again under them.
create function network.take_down_blocker(p_blocker_id uuid, p_now timestamptz)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := (select network.my_role());
  v_is_staff boolean := false;
  v_company_id uuid;
  v_blocker record;
begin
  if v_role = 'staff' then
    v_is_staff := true;
  elsif v_role = 'founder' and (select network.has_network_access()) then
    v_is_staff := false;
  else
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  if p_blocker_id is null or p_now is null then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  select b.company_id into v_company_id
  from network.blockers b
  where b.id = p_blocker_id
    and (v_is_staff or b.company_id = (select network.my_company_id()));

  -- No such blocker, or for a founder not their company's: a second press, or nothing to do.
  if not found then
    return false;
  end if;

  perform network.lock_company_blockers(v_company_id);
  perform network.lock_topic_list();

  select b.status, b.sharing_choice, b.posted_at into v_blocker
  from network.blockers b
  where b.id = p_blocker_id and b.company_id = v_company_id;

  -- Removed by someone else while this call waited for the locks.
  if not found then
    return false;
  end if;

  -- A founder closes a blocker with a final status and takes down an open one. A closed
  -- blocker is kept as B19 says, and only Volta staff may remove it (I5).
  if not v_is_staff and v_blocker.status <> 'open' then
    raise exception 'blocker_already_closed' using errcode = 'P0001';
  end if;

  insert into network.blocker_removals (
    blocker_id, company_id, reason, removed_by_role, removed_by_person_id, status_at_removal,
    sharing_choice, posted_at, removed_at
  )
  values (
    p_blocker_id, v_company_id, 'taken_down', v_role, (select auth.uid()), v_blocker.status,
    v_blocker.sharing_choice, v_blocker.posted_at, p_now
  );

  -- Every table that points at the blocker follows by its foreign key (see the top of this
  -- file).
  delete from network.blockers b where b.id = p_blocker_id;

  return true;
end
$$;

comment on function network.take_down_blocker(uuid, timestamptz) is
  'B18, I5. Removes one blocker from everywhere: the row in network.blockers and, by their '
  'foreign keys, its shared part, logs, asks, replies and call offers with their words, its '
  'outcome and any shared answer. Allowed for Volta staff (any blocker, any status) and for a '
  'founder who has the network (an open blocker of their own company). Writes one row in '
  'network.blocker_removals. Returns true when it removed the blocker, false when there is no '
  'such blocker (for a founder: none of their company''s), so a second press is harmless. Raises '
  'not_permitted (code 42501), invalid_payload, blocker_already_closed (a founder asking for a '
  'closed blocker). Owner''s rights: see the comment above it.';

revoke all on function network.take_down_blocker(uuid, timestamptz) from public;
-- Called by the blockers feature as the signed-in person. The jobs have no use for it: it acts
-- for the person in auth.uid().
grant execute on function network.take_down_blocker(uuid, timestamptz) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Volta staff close an open blocker (I5)
-- ---------------------------------------------------------------------------------------------

-- SECURITY DEFINER, on purpose. A blocker is closed in ONE way: by inserting its outcome, which
-- the trigger above turns into everything that follows. Only a founder of the blocker's company
-- may insert an outcome (the row rule of migration 0009), and no person may set closed_by_role.
-- Widening that row rule to staff would let a member of staff insert any outcome directly, a
-- "What helped?" line in a founder's name included. So this function is the one way staff close
-- a blocker. It checks the staff role first (a coach and a founder are refused with
-- not_permitted), writes one outcome that says how the blocker ended and nothing more, takes
-- the time as a parameter and returns a boolean.
--
-- It behaves as network.set_blocker_status does for a founder: an unknown id is
-- blocker_not_found, the same final status again is a harmless repeat (false), another final
-- status is blocker_already_closed. Locks: the company's lock first, as every status tap takes
-- it; the trigger on the outcome then takes the topic list's lock before it changes the blocker.
create function network.close_blocker_as_staff(
  p_blocker_id uuid,
  p_final_status text,
  p_now timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_final_statuses constant text[] := array['solved', 'solved_with_help', 'no_longer_priority'];
  v_company_id uuid;
  v_current_status text;
begin
  if (select network.my_role()) is distinct from 'staff' then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  if p_blocker_id is null
    or p_now is null
    or p_final_status is null
    or not (p_final_status = any (c_final_statuses)) then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  select b.company_id into v_company_id
  from network.blockers b
  where b.id = p_blocker_id;

  if not found then
    raise exception 'blocker_not_found' using errcode = 'P0001';
  end if;

  -- S9: a founder's tap and this close at the same moment end as one close and one refusal or
  -- repeat. Whoever comes second waits here, then reads the status the first one left.
  perform network.lock_company_blockers(v_company_id);

  select b.status into v_current_status
  from network.blockers b
  where b.id = p_blocker_id;

  -- Taken down while this call waited for the lock.
  if not found then
    raise exception 'blocker_not_found' using errcode = 'P0001';
  end if;

  -- The same final status again is a repeated press: nothing to do.
  if v_current_status = p_final_status then
    return false;
  end if;

  if v_current_status <> 'open' then
    raise exception 'blocker_already_closed' using errcode = 'P0001';
  end if;

  -- No "What helped?" line, nobody named as helper, no monthly update: those are the founder's.
  insert into network.outcomes (
    blocker_id, final_status, closed_by_person_id, closed_by_role, closed_at
  )
  values (p_blocker_id, p_final_status, (select auth.uid()), 'staff', p_now);

  return true;
end
$$;

comment on function network.close_blocker_as_staff(uuid, text, timestamptz) is
  'I5. Volta staff give an open blocker a final status (solved, solved_with_help or '
  'no_longer_priority) by inserting its outcome, with closed_by_role staff, no "What helped?" '
  'line and nobody named as helper. The trigger on network.outcomes does the rest; a "solved" '
  'been-there row goes to the founder who posted the blocker. Returns true when it closed the '
  'blocker, false for a repeat of the same status. Raises not_permitted (code 42501: the caller '
  'does not have the staff role), invalid_payload, blocker_not_found, blocker_already_closed. '
  'Owner''s rights: see the comment above it.';

revoke all on function network.close_blocker_as_staff(uuid, text, timestamptz) from public;
-- Called by the blockers feature as the signed-in member of staff. Not for the jobs: no job
-- closes a blocker.
grant execute on function network.close_blocker_as_staff(uuid, text, timestamptz)
  to authenticated;

-- ---------------------------------------------------------------------------------------------
-- The daily clean-up of "No longer a priority" blockers (B19)
-- ---------------------------------------------------------------------------------------------

-- Runs with the caller's rights and is executable by the jobs only (service_role), which may
-- delete a blocker and write the record. The 6 months are the app's to count
-- (CLOSED_BLOCKER_KEPT_MONTHS in src/lib/limits.ts): the caller passes the instant before which
-- a blocker must have closed.
--
-- What it can never touch is written into the one statement that deletes: an open blocker has
-- no closed_at and a status of open; a solved one has another status. Neither matches, whatever
-- dates are passed. A cut-off later than p_now is refused, so a wrong argument cannot delete a
-- blocker that closed "in the future".
--
-- It takes the topic list's lock before it deletes, as a take-down does and for the same
-- reason. It takes no company's lock: a closed blocker is not counted towards the cap of 4.
create function network.delete_expired_blockers(p_closed_before timestamptz, p_now timestamptz)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_deleted_count integer;
begin
  if p_closed_before is null or p_now is null or p_closed_before > p_now then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  perform network.lock_topic_list();

  with expired as (
    delete from network.blockers b
    where b.status = 'no_longer_priority'
      and b.closed_at < p_closed_before
    returning b.id, b.company_id, b.status, b.sharing_choice, b.posted_at
  )
  insert into network.blocker_removals (
    blocker_id, company_id, reason, removed_by_role, removed_by_person_id, status_at_removal,
    sharing_choice, posted_at, removed_at
  )
  select
    e.id, e.company_id, 'no_longer_priority_expired', 'job', null, e.status, e.sharing_choice,
    e.posted_at, p_now
  from expired e;

  get diagnostics v_deleted_count = row_count;
  return v_deleted_count;
end
$$;

comment on function network.delete_expired_blockers(timestamptz, timestamptz) is
  'B19. The daily clean-up of closed blockers. Deletes every blocker whose status is '
  'no_longer_priority and that closed before p_closed_before (6 months before now, counted by '
  'the app), with everything that hangs from it, and writes one row in network.blocker_removals '
  'for each. Never an open blocker, a solved one or one solved with a founder''s help. Returns '
  'how many it deleted. Safe to run any number of times. Raises invalid_payload (a missing '
  'argument, or a cut-off after p_now). For the clean-up job only (service_role).';

revoke all on function network.delete_expired_blockers(timestamptz, timestamptz) from public;
grant execute on function network.delete_expired_blockers(timestamptz, timestamptz)
  to service_role;

-- ---------------------------------------------------------------------------------------------
-- Two more scheduled jobs
-- ---------------------------------------------------------------------------------------------

-- blocker_cleanup runs network.delete_expired_blockers. staff_weekly_summary is the weekly
-- summary for Volta staff, which is built next: its word is added here so that the constraint
-- does not have to change again.
alter table network.job_runs
  drop constraint job_runs_job_name_is_known,
  add constraint job_runs_job_name_is_known
    check (
      job_name in (
        'weekly_digest', 'reply_text_cleanup', 'flag_check', 'blocker_cleanup',
        'staff_weekly_summary'
      )
    );

comment on column network.job_runs.job_name is
  'weekly_digest (matching and the email), reply_text_cleanup (deletes help texts 30 days after '
  'close), flag_check, blocker_cleanup (deletes "No longer a priority" blockers 6 months after '
  'close, B19) or staff_weekly_summary (the weekly summary for Volta staff).';
