-- =============================================================================================
-- 0024  An ask outlives its blocker, so the cap of 2 asks a month still counts it
--
-- The product owner's decision of 12 Dec 2026, from the code review of that day (finding B3).
--
-- A founder is asked for help at most twice in a calendar month (ASSUMPTIONS E2). The weekly run
-- counts that from the rows of network.asks. Until now an ask was deleted with its blocker
-- (on delete cascade, migration 0007), and since migration 0020 a blocker can be deleted: taken
-- down by its founders or by Volta staff, or cleaned up six months after it closed as "No longer
-- a priority". So this could happen: a founder is asked about two blockers in December, one of
-- them is taken down, the count drops to one, and the next weekly run asks the same founder a
-- third time that month.
--
-- From here on the ask stays and only its link to the blocker goes:
--
--   network.asks.blocker_id         may be empty, and is emptied when the blocker is deleted
--   network.keep_ask_answered_once  lets that one change through; every other fact stays locked
--
-- WHAT STAYS, AND WHAT IT SAYS. The row that stays holds: who was asked, the week and moment of
-- the ask, their answer, and whether the rule or Volta staff picked them. It holds no word of
-- the blocker and, with blocker_id empty, nothing that says which blocker it was or who posted
-- it. Taking a blocker down still removes the blocker everywhere (B18): its row, its shared
-- part, its logs, and every reply and call offer with their words.
--
-- WHO CAN READ IT. As before: the founder who was asked (asks_read_by_helper), and the weekly
-- run. The row tells that founder nothing new: they received the ask.
--
-- NOT DECIDED: how long such a row is kept. Today nothing deletes it. The cap needs it only
-- until the calendar month of the ask is over; "who was asked longest ago" (E5) uses it for as
-- long as it exists. An ask about a solved blocker is kept without limit too, because a solved
-- blocker is.
-- =============================================================================================

-- ---------------------------------------------------------------------------------------------
-- 1. The link to the blocker may be empty, and is emptied when the blocker goes
-- ---------------------------------------------------------------------------------------------

alter table network.asks alter column blocker_id drop not null;

alter table network.asks
  drop constraint asks_blocker_id_fkey,
  add constraint asks_blocker_id_fkey
    foreign key (blocker_id) references network.blockers (id) on delete set null;

-- asks_one_per_blocker_and_helper (blocker_id, helper_id) needs no change: Postgres does not
-- compare empty values in a unique constraint, so any number of kept asks may sit beside each
-- other, and a founder is still asked about one blocker once.

comment on column network.asks.blocker_id is
  'The blocker the ask was about. Empty once that blocker was deleted (taken down, or cleaned up '
  'after six months as "No longer a priority"): the ask stays, so the cap of 2 asks a month per '
  'helper still counts it (E2), and nothing on the row says which blocker it was.';
comment on table network.asks is
  'One ask put to one founder in one weekly digest. Written by the digest job only. Readable by '
  'the helper who was asked; the asker sees only blockers.asks_sent_count. picked_by says whether '
  'the matching rule or Volta staff picked the helper (E14). An ask is kept when its blocker is '
  'deleted, with blocker_id empty.';

-- ---------------------------------------------------------------------------------------------
-- 2. The lock on an ask's facts lets the blocker be forgotten, and nothing else
-- ---------------------------------------------------------------------------------------------

-- Emptying blocker_id is an UPDATE made by the foreign key itself, and this trigger fires on
-- it. As it was, it refused every change of blocker_id (ask_is_locked), which would have made
-- every take-down of a blocker with an ask fail. The one change it now lets through is to
-- empty: an ask can lose its blocker and can never be moved to another one. No person can make
-- that change by hand: a signed-in person may update answer and answered_at only (the grant of
-- migration 0007).
create or replace function network.keep_ask_answered_once()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.id, new.helper_id, new.week, new.asked_at, new.picked_by)
    is distinct from
    (old.id, old.helper_id, old.week, old.asked_at, old.picked_by) then
    raise exception 'ask_is_locked' using errcode = 'P0001';
  end if;

  if new.blocker_id is distinct from old.blocker_id and new.blocker_id is not null then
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
  'Trigger: an ask''s facts never change, who picked the helper included (ask_is_locked). The one '
  'exception is its blocker, which may be emptied when the blocker is deleted and can never be '
  'set to another. Its answer is given once, a repeat of the same answer is harmless, and only '
  'not_this_time may later become can_help (ask_already_answered).';

-- ---------------------------------------------------------------------------------------------
-- 3. What a take-down says it removes
-- ---------------------------------------------------------------------------------------------

comment on function network.take_down_blocker(uuid, timestamptz) is
  'B18, I5. Removes one blocker from everywhere: the row in network.blockers and, by their '
  'foreign keys, its shared part, logs, replies and call offers with their words, its outcome '
  'and any shared answer. An ask about it stays without its link to the blocker, so the cap of 2 '
  'asks a month still counts it (migration 0024). Allowed for Volta staff (any blocker, any '
  'status) and for a founder who has the network (an open blocker of their own company). Writes '
  'one row in network.blocker_removals. Returns true when it removed the blocker, false when '
  'there is no such blocker (for a founder: none of their company''s), so a second press is '
  'harmless. Raises not_permitted (code 42501), invalid_payload, blocker_already_closed (a '
  'founder asking for a closed blocker). Owner''s rights: see the comment above it in 0020.';
