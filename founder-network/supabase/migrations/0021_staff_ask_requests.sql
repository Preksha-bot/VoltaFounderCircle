-- =============================================================================================
-- 0021  Volta staff name whom to ask about a blocker
--
-- The product owner's decision of 11 Dec (ASSUMPTIONS E14). On a blocker's own page, a person
-- with the STAFF role (never a coach) can name ONE founder to ask about that blocker in the next
-- weekly email. While a name is waiting on a blocker, the automatic match is off for it: the
-- next weekly run asks the named founder and nobody else about it. Once that ask is saved the
-- name is used up, and from the following run the automatic match takes over again.
--
--   network.staff_ask_requests       the name that is waiting, or was used: one row per blocker.
--   network.asks.picked_by           who picked the helper of an ask: the rule, or staff.
--   network.staff_ask_candidates     who can be named for a blocker (ids only, staff only).
--
-- WHO MAY BE NAMED, and for which blocker, is decided here and nowhere else, so that it holds
-- whatever the app does:
--   * only Volta staff name a founder, in their own name;
--   * only for a blocker that is open and shared with founders, with or without a name (E9);
--   * only a founder the Founder OS knows, who is not of the blocker's company (spec 06 M3)
--     and who has the Founders Circle (I3);
--   * never a founder who was already asked about that blocker (E4: once, ever).
-- A named founder does NOT need a "been through this" record: that is the point of a staff pick.
--
-- WHAT THE WEEKLY RUN MAY DO with a name is decided here too:
--   * an ask marked as staff-picked can only be saved for the founder who is named and waiting,
--     and saving it uses the name up in the same statement;
--   * while a name is waiting on a blocker, no other ask can be saved about that blocker;
--   * a job can never name a founder, change who is named, or bring a used name back.
-- Whether the named founder can be asked THIS week (their switches, their caps, this week's
-- email already sent) is the matching rule's to say, in the app: those are facts of one run.
--
-- A name does not outlive its blocker. It is deleted with the blocker (take-down and the
-- clean-up: migration 0020), and a name still waiting is dropped when the blocker closes.
--
-- Privacy: a founder and a coach read nothing of this table. An asker must never learn who was
-- asked about their blocker (spec 03 R15), so the row rule shows it to the staff role alone. It
-- holds ids, dates and closed-set words: no name, no headline, no text (privacy rule 6).
--
-- Time is a parameter, as everywhere: see docs/database.md, section 13, "Business dates".
--
-- Reasons the database gives: not_permitted (Postgres's own code 42501, as a refused row rule
-- has), staff_ask_needs_an_open_shared_blocker, staff_ask_helper_not_a_founder,
-- staff_ask_helper_is_own_company, staff_ask_helper_has_no_network,
-- staff_ask_helper_already_asked, staff_ask_request_is_locked, staff_ask_already_sent,
-- staff_ask_needs_a_waiting_request, ask_waits_for_the_staff_pick.
-- =============================================================================================

-- ---------------------------------------------------------------------------------------------
-- network.staff_ask_requests
-- ---------------------------------------------------------------------------------------------

create table network.staff_ask_requests (
  id uuid primary key default gen_random_uuid(),
  blocker_id uuid not null references network.blockers (id) on delete cascade,
  helper_id uuid not null,
  requested_by_person_id uuid not null,
  requested_at timestamptz not null,
  state text not null default 'waiting',
  sent_at timestamptz,
  last_not_sent_reason text,
  last_not_sent_at timestamptz,
  created_at timestamptz not null default now(),
  -- E14: one founder at a time. Also serves look-ups by blocker and the foreign key.
  constraint staff_ask_requests_one_per_blocker unique (blocker_id),
  constraint staff_ask_requests_state_is_known check (state in ('waiting', 'sent')),
  constraint staff_ask_requests_sent_at_matches_state
    check ((state = 'sent') = (sent_at is not null)),
  constraint staff_ask_requests_not_sent_reason_is_known
    check (
      last_not_sent_reason is null
      or last_not_sent_reason in (
        'blocker_not_asking', 'not_a_founder', 'same_company', 'not_on_pilot_list',
        'already_asked', 'asks_switched_off', 'had_this_weeks_email', 'monthly_cap_reached',
        'weekly_cap_reached'
      )
    ),
  constraint staff_ask_requests_not_sent_reason_has_its_time
    check ((last_not_sent_reason is null) = (last_not_sent_at is null)),
  -- A name that was used says nothing of the runs that could not send it before.
  constraint staff_ask_requests_sent_keeps_no_reason
    check (state = 'waiting' or last_not_sent_reason is null)
);

comment on table network.staff_ask_requests is
  'E14. The founder Volta staff named to be asked about a blocker in the next weekly email: one '
  'row per blocker. While its state is waiting, the automatic match is off for that blocker. '
  'Readable by Volta staff only: never by a founder or a coach (an asker must not learn who was '
  'asked: spec 03 R15). Staff name a founder (insert) and clear the name (delete); the weekly '
  'job records why a name could not be sent, and saving the ask marks it sent. It holds no word '
  'of the blocker and no name. Deleted with its blocker.';
comment on column network.staff_ask_requests.helper_id is
  'The founder who is named (network.current_person.person_id). Checked when the row is '
  'inserted: a founder, not of the blocker''s company, who has the network and was not asked '
  'about this blocker before.';
comment on column network.staff_ask_requests.requested_by_person_id is
  'The member of Volta staff who named them. Always the person who inserted the row.';
comment on column network.staff_ask_requests.requested_at is
  'When they were named, from the app''s clock.';
comment on column network.staff_ask_requests.state is
  'waiting until the ask is saved, then sent. Set by the database when the ask is saved; never '
  'goes back.';
comment on column network.staff_ask_requests.sent_at is
  'When the ask was sent (asks.asked_at). Null exactly while the state is waiting.';
comment on column network.staff_ask_requests.last_not_sent_reason is
  'Why the last weekly run could not ask the named founder: blocker_not_asking (the founder who '
  'posted the blocker is off the pilot list: I3), not_a_founder (the Founder OS no longer knows '
  'them as one), same_company, not_on_pilot_list, already_asked, asks_switched_off (their weekly '
  'email or its asks part), had_this_weeks_email, monthly_cap_reached (E2), weekly_cap_reached '
  '(E13). Null when no run has looked at the name yet, and once it is sent.';
comment on column network.staff_ask_requests.last_not_sent_at is
  'When that run was, from the app''s clock.';

-- created_at, state, sent_at and the two "not sent" columns are the database's and the weekly
-- job's to fill, so they are left out of what a person may set. There is no update grant: staff
-- replace a name by clearing it and naming another.
grant select, delete on network.staff_ask_requests to authenticated;
grant insert (blocker_id, helper_id, requested_by_person_id, requested_at)
  on network.staff_ask_requests to authenticated;

alter table network.staff_ask_requests enable row level security;

create policy staff_ask_requests_read_by_staff on network.staff_ask_requests
  for select to authenticated
  using ((select network.my_role()) = 'staff');

create policy staff_ask_requests_named_by_staff on network.staff_ask_requests
  for insert to authenticated
  with check (
    (select network.my_role()) = 'staff'
    and requested_by_person_id = (select auth.uid())
  );

create policy staff_ask_requests_cleared_by_staff on network.staff_ask_requests
  for delete to authenticated
  using ((select network.my_role()) = 'staff');

-- ---------------------------------------------------------------------------------------------
-- Who may be named, checked when a name is saved
-- ---------------------------------------------------------------------------------------------

-- SECURITY DEFINER, on purpose. One of its checks reads network.asks ("was this founder already
-- asked about this blocker?"), and an ask is readable by the helper who got it and by nobody
-- else, Volta staff included (migration 0007). Without owner's rights staff could name a founder
-- who can never be asked again (E4), and would learn it a week later, from the run. What it
-- does, and for whom:
--   * it checks the caller FIRST: the staff role, naming in their own name. Anyone else is
--     refused with not_permitted before anything is read, whatever they send: a coach, a
--     founder, the jobs. So it cannot be used to find out that a blocker exists or who was asked;
--   * it reads our own tables and the connection views, changes nothing but the row being
--     inserted, and tells the caller one thing: the reason a name was refused;
--   * it is a trigger function: nobody can call it.
--
-- It takes a share lock on the blocker's row, so a name cannot be saved for a blocker that is
-- being closed or taken down at the same moment: whichever comes second waits for the first,
-- and then sees what the first one left.
create function network.check_staff_ask_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_blocker_company_id uuid;
  v_helper_company_id uuid;
begin
  if (select network.my_role()) is distinct from 'staff'
    or new.requested_by_person_id is distinct from (select auth.uid()) then
    raise exception 'not_permitted' using errcode = '42501';
  end if;

  -- E9: only an open blocker that is shared with founders, with or without a name.
  select b.company_id into v_blocker_company_id
  from network.blockers b
  where b.id = new.blocker_id
    and b.status = 'open'
    and b.sharing_choice <> 'volta_only'
  for share of b;

  if not found then
    raise exception 'staff_ask_needs_an_open_shared_blocker' using errcode = 'P0001';
  end if;

  select p.company_id into v_helper_company_id
  from network.company_people p
  where p.person_id = new.helper_id;

  if not found then
    raise exception 'staff_ask_helper_not_a_founder' using errcode = 'P0001';
  end if;

  -- Spec 06 M3: nobody from the asker's own company.
  if v_helper_company_id = v_blocker_company_id then
    raise exception 'staff_ask_helper_is_own_company' using errcode = 'P0001';
  end if;

  -- I3: only a founder the Founders Circle is switched on for.
  if not network.person_has_network(new.helper_id) then
    raise exception 'staff_ask_helper_has_no_network' using errcode = 'P0001';
  end if;

  -- E4: a founder is asked about a blocker once, whatever they answered.
  if exists (
    select 1
    from network.asks a
    where a.blocker_id = new.blocker_id and a.helper_id = new.helper_id
  ) then
    raise exception 'staff_ask_helper_already_asked' using errcode = 'P0001';
  end if;

  -- A new name always starts waiting, with nothing recorded about a run.
  new.state := 'waiting';
  new.sent_at := null;
  new.last_not_sent_reason := null;
  new.last_not_sent_at := null;

  return new;
end
$$;

comment on function network.check_staff_ask_request() is
  'Trigger, E14: who may be named for a blocker, and by whom. Only Volta staff, in their own '
  'name (not_permitted, code 42501); only for an open blocker shared with founders '
  '(staff_ask_needs_an_open_shared_blocker); only a founder the OS knows '
  '(staff_ask_helper_not_a_founder), who is not of the blocker''s company '
  '(staff_ask_helper_is_own_company), has the network (staff_ask_helper_has_no_network) and was '
  'not asked about this blocker before (staff_ask_helper_already_asked). A new row always starts '
  'waiting. Owner''s rights: see the comment above it.';

create trigger staff_ask_requests_check_request
  before insert on network.staff_ask_requests
  for each row execute function network.check_staff_ask_request();

-- What is checked at insert must not be changed afterwards, by anyone: an update that named
-- another founder or another blocker would pass none of the checks above. The jobs may record
-- why a waiting name could not be sent; the database marks it sent; nothing else changes.
create function network.keep_staff_ask_request_facts()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.blocker_id, new.helper_id, new.requested_by_person_id, new.requested_at)
    is distinct from
    (old.id, old.blocker_id, old.helper_id, old.requested_by_person_id, old.requested_at) then
    raise exception 'staff_ask_request_is_locked' using errcode = 'P0001';
  end if;

  if old.state = 'sent' then
    raise exception 'staff_ask_already_sent' using errcode = 'P0001';
  end if;

  return new;
end
$$;

comment on function network.keep_staff_ask_request_facts() is
  'Trigger, E14: who was named, for which blocker, by whom and when never change '
  '(staff_ask_request_is_locked), and a name that was sent is never touched again '
  '(staff_ask_already_sent). Staff replace a name by clearing it and naming another.';

create trigger staff_ask_requests_keep_facts
  before update on network.staff_ask_requests
  for each row execute function network.keep_staff_ask_request_facts();

-- "Until the blocker ends": a name still waiting is dropped when its blocker gets a final
-- status. A name that was sent stays, as the record of who was asked, until the blocker itself
-- is deleted. A blocker's status is changed by the trigger on network.outcomes only (migration
-- 0020), which runs with its owner's rights, so this delete does too.
create function network.drop_staff_ask_when_blocker_closes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  delete from network.staff_ask_requests q
  where q.blocker_id = new.id and q.state = 'waiting';

  return null;
end
$$;

comment on function network.drop_staff_ask_when_blocker_closes() is
  'Trigger, E14: when a blocker gets a final status, a name still waiting to be asked about it '
  'is deleted. A name that was sent stays until the blocker is deleted.';

create trigger blockers_drop_staff_ask_on_close
  after update of status on network.blockers
  for each row
  when (old.status = 'open' and new.status <> 'open')
  execute function network.drop_staff_ask_when_blocker_closes();

revoke all on function network.check_staff_ask_request() from public;
revoke all on function network.keep_staff_ask_request_facts() from public;
revoke all on function network.drop_staff_ask_when_blocker_closes() from public;

-- ---------------------------------------------------------------------------------------------
-- Who picked the helper of an ask: the rule, or Volta staff
-- ---------------------------------------------------------------------------------------------

alter table network.asks
  add column picked_by text not null default 'rule',
  add constraint asks_picked_by_is_known check (picked_by in ('rule', 'staff'));

comment on column network.asks.picked_by is
  'E14. rule when the matching rule picked this helper (the default, and every ask before 11 '
  'Dec); staff when Volta staff named them for this blocker. The weekly email''s "Why you" line '
  'is written from it. Set when the ask is saved and never changed.';
comment on table network.asks is
  'One ask put to one founder in one weekly digest. Written by the digest job only. Readable by '
  'the helper who was asked; the asker sees only blockers.asks_sent_count. picked_by says whether '
  'the matching rule or Volta staff picked the helper (E14).';

-- The trigger of migration 0007, re-created for one change: picked_by joins the facts of an ask
-- that never change. Everything else is as it was.
create or replace function network.keep_ask_answered_once()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.blocker_id, new.helper_id, new.week, new.asked_at, new.picked_by)
    is distinct from
    (old.id, old.blocker_id, old.helper_id, old.week, old.asked_at, old.picked_by) then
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
  'Trigger: an ask''s facts never change, who picked the helper included (ask_is_locked); its '
  'answer is given once, a repeat of the same answer is harmless, and only not_this_time may '
  'later become can_help (ask_already_answered).';

revoke all on function network.keep_ask_answered_once() from public;

-- E14, the two halves of "the named founder and nobody else":
--   * an ask marked staff can only be saved for the founder who is named and waiting on that
--     blocker (staff_ask_needs_a_waiting_request), so no code path can ask someone "for staff"
--     whom staff did not name;
--   * while a name is waiting on a blocker, no other ask can be saved about it
--     (ask_waits_for_the_staff_pick): the automatic match is off.
-- The weekly job leaves both kinds out of its insert before they get here (the matching
-- feature's repository), so neither reason ever fails a run.
create function network.check_ask_against_staff_pick()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_named_helper_id uuid;
begin
  select q.helper_id into v_named_helper_id
  from network.staff_ask_requests q
  where q.blocker_id = new.blocker_id and q.state = 'waiting';

  if new.picked_by = 'staff' then
    if v_named_helper_id is null or v_named_helper_id <> new.helper_id then
      raise exception 'staff_ask_needs_a_waiting_request' using errcode = 'P0001';
    end if;
  elsif v_named_helper_id is not null then
    raise exception 'ask_waits_for_the_staff_pick' using errcode = 'P0001';
  end if;

  return new;
end
$$;

comment on function network.check_ask_against_staff_pick() is
  'Trigger, E14: an ask marked staff needs a waiting name for exactly that blocker and founder '
  '(staff_ask_needs_a_waiting_request); and while a name is waiting on a blocker no other ask '
  'can be saved about it (ask_waits_for_the_staff_pick).';

create trigger asks_check_staff_pick
  before insert on network.asks
  for each row execute function network.check_ask_against_staff_pick();

-- Saving the ask uses the name up, in the same statement: a name can never be left waiting
-- after its ask went out, and never marked sent without one. An after-insert trigger, so an
-- insert that was skipped (the founder was already asked: asks_one_per_blocker_and_helper)
-- marks nothing.
create function network.use_up_staff_ask_request()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  update network.staff_ask_requests q
  set state = 'sent',
      sent_at = new.asked_at,
      last_not_sent_reason = null,
      last_not_sent_at = null
  where q.blocker_id = new.blocker_id
    and q.helper_id = new.helper_id
    and q.state = 'waiting';

  return null;
end
$$;

comment on function network.use_up_staff_ask_request() is
  'Trigger, E14: when a staff-picked ask is saved, the name it came from is marked sent, with '
  'the ask''s own time. From then on the automatic match may ask about the blocker again.';

create trigger asks_use_up_staff_pick
  after insert on network.asks
  for each row
  when (new.picked_by = 'staff')
  execute function network.use_up_staff_ask_request();

revoke all on function network.check_ask_against_staff_pick() from public;
revoke all on function network.use_up_staff_ask_request() from public;

-- ---------------------------------------------------------------------------------------------
-- Who can be named for a blocker
-- ---------------------------------------------------------------------------------------------

-- Runs with the caller's rights: Volta staff read every blocker, the names of the OS and the
-- pilot list already. It returns ids only; the app reads the names through the connection views
-- as it does everywhere. For anyone who is not staff it returns nothing, and so it does for a
-- blocker that cannot have a name (closed, Only Volta, or no such blocker).
--
-- It is the same rule the insert check applies, but for one thing: a founder who was already
-- asked about the blocker is still listed, because staff cannot read who was asked. Naming them
-- is refused when the name is saved (staff_ask_helper_already_asked).
create function network.staff_ask_candidates(p_blocker_id uuid)
returns table (person_id uuid, company_id uuid)
language sql
stable
set search_path = ''
as $$
  select p.person_id, p.company_id
  from network.blockers b
  join network.company_people p
    on p.person_id is not null and p.company_id <> b.company_id
  where b.id = p_blocker_id
    and b.status = 'open'
    and b.sharing_choice <> 'volta_only'
    and (select network.my_role()) = 'staff'
    and network.person_has_network(p.person_id)
$$;

comment on function network.staff_ask_candidates(uuid) is
  'E14. The founders Volta staff can name to be asked about one blocker: every founder who has '
  'the network (I3) and is not of the blocker''s company. Ids only. Empty for anyone who is not '
  'staff, and for a blocker that is closed, Only Volta or unknown. A founder already asked about '
  'the blocker is listed too: that is checked when the name is saved.';

revoke all on function network.staff_ask_candidates(uuid) from public;
-- Called by the matching feature as the signed-in member of staff. The jobs have no use for it.
grant execute on function network.staff_ask_candidates(uuid) to authenticated;
