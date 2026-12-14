-- =============================================================================================
-- 0017  "This helped" on a shared answer (Preksha, 30 Nov; ASSUMPTIONS F7)
--
--   network.answer_helpful_marks      one row per founder who marked a shared answer as one
--                                     that helped.
--   network.answer_helpful_counts()   how many founders marked each answer: the one thing about
--                                     the marks that anyone else may know.
--
-- Find help shows a "This helped" button on every answer, with the number of founders who
-- pressed it. WHO MARKED AN ANSWER IS NEVER SHOWN TO ANYONE. A founder reads their own marks only
-- (so the button can show that it is pressed); the count crosses that row rule through one
-- owner's-rights function that returns a number per answer and nothing else. Volta staff and
-- coaches read nobody's marks and get no count: Find help is a founders' screen.
--
-- A founder may mark an answer they can see in Find help, once, and never one that came from
-- their own company: a founder reads network.outcomes for their own company only, so a hit
-- there means "ours" (the same test as the "I've been through this" rule in migration 0007).
-- Pressing again takes the mark back: the founder deletes their own row. The primary key keeps
-- one mark per founder per answer, however many requests arrive together.
--
-- Find help's order is not changed by any of this: newest first (F4). Nothing sorts by the count.
-- =============================================================================================

create table network.answer_helpful_marks (
  outcome_id uuid not null references network.shared_answers (outcome_id) on delete cascade,
  person_id uuid not null,
  marked_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint answer_helpful_marks_one_per_founder_and_answer primary key (outcome_id, person_id)
);

comment on table network.answer_helpful_marks is
  'F7 (Preksha, 30 Nov): "This helped" on a shared answer in Find help, one row per founder per '
  'answer. A founder reads, adds and deletes their own rows only; nobody else reads a row, Volta '
  'staff included. How many founders marked an answer is read through '
  'network.answer_helpful_counts(), which says nothing about who.';
comment on column network.answer_helpful_marks.outcome_id is
  'The answer (network.shared_answers.outcome_id). The mark goes when the answer goes.';
comment on column network.answer_helpful_marks.person_id is
  'The founder who marked it (network.current_person.person_id). Never shown to anyone else.';
comment on column network.answer_helpful_marks.marked_at is
  'When the founder marked it, from the app''s clock. Readable by that founder only.';
comment on column network.answer_helpful_marks.created_at is
  'Bookkeeping: the database''s own clock. Not settable by a signed-in person.';

-- The primary key serves the foreign key and "did I mark this answer"; this one serves the row
-- rules, which filter on the founder.
create index answer_helpful_marks_person_id_idx on network.answer_helpful_marks (person_id);

-- ---------------------------------------------------------------------------------------------
-- The count
-- ---------------------------------------------------------------------------------------------

-- SECURITY DEFINER, on purpose. A founder reads their own marks only, and no row rule can let
-- them count everybody's marks without also letting them read whose they are. This function
-- crosses that rule and returns, per answer, the number of marks and nothing else: no founder,
-- no time. It answers a founder who has the network and nobody else (Volta staff and coaches
-- have no Find help). It reads our own table only.
create function network.answer_helpful_counts()
returns table (outcome_id uuid, helpful_count integer)
language sql
stable
security definer
set search_path = ''
as $$
  select m.outcome_id, count(*)::integer
  from network.answer_helpful_marks m
  where (select network.my_role()) = 'founder'
    and (select network.has_network_access())
  group by m.outcome_id
$$;

comment on function network.answer_helpful_counts() is
  'F7. How many founders marked each shared answer "This helped": one row per answer with at '
  'least one mark, and no other column. Returns rows only to a founder who has the network. '
  'Owner''s rights: see the comment above it.';

revoke all on function network.answer_helpful_counts() from public;
grant execute on function network.answer_helpful_counts() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Grants and row rules
-- ---------------------------------------------------------------------------------------------

grant select, delete on network.answer_helpful_marks to authenticated;
-- created_at is the database's own bookkeeping, so it is left out of what a person may set.
grant insert (outcome_id, person_id, marked_at) on network.answer_helpful_marks to authenticated;

alter table network.answer_helpful_marks enable row level security;

create policy answer_helpful_marks_read_by_owner on network.answer_helpful_marks
  for select to authenticated
  using (person_id = (select auth.uid()) and (select network.has_network_access()));

-- "This helped": a founder with the network, as themselves, on an answer Find help shows them,
-- and not one from their own company.
create policy answer_helpful_marks_given_by_founders on network.answer_helpful_marks
  for insert to authenticated
  with check (
    person_id = (select auth.uid())
    and (select network.my_role()) = 'founder'
    and (select network.has_network_access())
    and exists (
      select 1 from network.shared_answers a where a.outcome_id = answer_helpful_marks.outcome_id
    )
    -- The base table shows a founder only their own company's outcomes, so a hit means "ours".
    and not exists (
      select 1 from network.outcomes o where o.id = answer_helpful_marks.outcome_id
    )
  );

-- Pressing "This helped" again takes the founder's own mark back, under the same conditions.
create policy answer_helpful_marks_taken_back_by_owner on network.answer_helpful_marks
  for delete to authenticated
  using (
    person_id = (select auth.uid())
    and (select network.my_role()) = 'founder'
    and (select network.has_network_access())
    and exists (
      select 1 from network.shared_answers a where a.outcome_id = answer_helpful_marks.outcome_id
    )
    and not exists (
      select 1 from network.outcomes o where o.id = answer_helpful_marks.outcome_id
    )
  );
