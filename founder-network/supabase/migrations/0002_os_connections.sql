-- =============================================================================================
-- 0002  Connections to the Founder OS
--
-- THE ONLY FILE OF OURS THAT NAMES AN os.* OBJECT (spec 08 V2, V7, V11).
--
-- Everything else in the network schema, row rules included, reads the Founder OS through the
-- views and functions below and never through its tables. Their names, columns and meanings are
-- the contract. At hand-over the OS's maintainer rewrites the INSIDE of each one over the real
-- tables, in one migration, and nothing else changes.
--
--   C1  network.current_person          who is signed in
--   C2  network.company_profiles        company name and what it does
--   C2  network.company_people          the people of each company, by name
--   C7  network.staff_people            Volta staff, by name (who a flag email goes to)
--   C11 network.directory_consents      founders who said yes on Volta's consent form
--   C1  network.my_company_id()         the caller's company
--   C1  network.my_role()               the caller's role
--   C7  network.is_staff_or_coach()     may the caller open the staff dashboard
--   C3  network.mark_update_submitted() the OS's own "this update is submitted" write
--
-- The views are created with security_invoker (spec 08 V5, needs Postgres 15 or later), so the
-- OS's own row rules decide what the caller sees and no new access is given. The functions run
-- with the caller's rights for the same reason.
--
-- Assumed until Matt confirms (spec 08 O12): a signed-in person can already read company names
-- and descriptions and people's names. If that turns out to be "no", company_profiles and
-- company_people become narrow owner's-rights functions that he writes.
-- =============================================================================================

-- ---------------------------------------------------------------------------------------------
-- C1  Who is signed in
-- ---------------------------------------------------------------------------------------------

create view network.current_person
with (security_invoker = true) as
  select
    p.id as person_id,
    p.full_name,
    c.email,
    p.company_id,
    p.role
  from os.people p
  join os.my_contact c on c.person_id = p.id
  where p.id = (select auth.uid());

comment on view network.current_person is
  'C1. One row, for the signed-in person only: id, name, email, company and role. No row when '
  'nobody is signed in.';
comment on column network.current_person.company_id is
  'The founder''s company. Null for Volta staff and coaches.';
comment on column network.current_person.role is 'One of: founder, coach, staff.';

-- ---------------------------------------------------------------------------------------------
-- C2  Companies and their people
-- ---------------------------------------------------------------------------------------------

create view network.company_profiles
with (security_invoker = true) as
  select
    c.id as company_id,
    c.name,
    c.description
  from os.companies c;

comment on view network.company_profiles is
  'C2. Each company''s name and what it does. Used for a with-name share, the directory, and the '
  'tidy step''s guardrails.';
comment on column network.company_profiles.description is 'What the company does, in one line.';

create view network.company_people
with (security_invoker = true) as
  select
    p.id as person_id,
    p.company_id,
    p.full_name
  from os.people p
  where p.company_id is not null
  union all
  select
    null::uuid as person_id,
    t.company_id,
    t.full_name
  from os.team_members t;

comment on view network.company_people is
  'C2. The people of each company, by name: its founders, and its team members who have no login. '
  'Used for the names the tidy step removes, for a with-name share and for the directory. Never '
  'carries an email address.';
comment on column network.company_people.person_id is
  'The person''s sign-in id. Null for a team member who has no login.';

-- ---------------------------------------------------------------------------------------------
-- C7  Volta staff
-- ---------------------------------------------------------------------------------------------

create view network.staff_people
with (security_invoker = true) as
  select
    p.id as person_id,
    p.full_name
  from os.people p
  where p.role = 'staff';

comment on view network.staff_people is
  'C7. Volta staff, by name. The flag email goes to these people (ASSUMPTIONS I2). Never carries '
  'an email address: the email connection resolves it from the id.';

-- ---------------------------------------------------------------------------------------------
-- C11  Volta's consent list for the directory (Laura 20 Nov, L4)
-- ---------------------------------------------------------------------------------------------

-- Every new founder gets Volta's consent form about sharing their details; the front desk keeps
-- the list of who said yes. Where that list lives is not known yet: it may be outside the OS,
-- in which case it is loaded once into a table of the OS's and this view reads that table.
create view network.directory_consents
with (security_invoker = true) as
  select c.person_id
  from os.directory_consents c
  where c.said_yes;

comment on view network.directory_consents is
  'C11. One row per founder who said yes on Volta''s consent form. The Founder directory starts '
  'from it: a founder on it is shown until they switch themselves off, one not on it is hidden '
  'until they switch themselves on (ASSUMPTIONS F6). A signed-in person sees their own row at '
  'most; Volta staff see every row; network.listed_founder_ids() reads it with owner''s rights.';
comment on column network.directory_consents.person_id is
  'The founder''s sign-in id (network.current_person.person_id).';

grant select on network.current_person to authenticated;
grant select on network.company_profiles to authenticated;
grant select on network.company_people to authenticated;
grant select on network.staff_people to authenticated;
grant select on network.directory_consents to authenticated;

-- ---------------------------------------------------------------------------------------------
-- The three helpers every row rule of ours calls (spec 08 V7)
-- ---------------------------------------------------------------------------------------------

create function network.my_company_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select p.company_id from network.current_person p
$$;

comment on function network.my_company_id() is
  'C1. The signed-in person''s company id. Null for staff, coaches and requests with no person.';

create function network.my_role()
returns text
language sql
stable
set search_path = ''
as $$
  select p.role from network.current_person p
$$;

comment on function network.my_role() is
  'C1. The signed-in person''s role: founder, coach or staff. Null for requests with no person.';

create function network.is_staff_or_coach()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((select p.role in ('staff', 'coach') from network.current_person p), false)
$$;

comment on function network.is_staff_or_coach() is
  'C7. True when the signed-in person is Volta staff or a coach: the people who may open the '
  'dashboard.';

-- ---------------------------------------------------------------------------------------------
-- C3  The monthly update's "submitted" mark
-- ---------------------------------------------------------------------------------------------

-- In the real OS this is Matt's statement (spec 08 S6, S7, O23): either his "mark as submitted"
-- becomes the body of this function, or his function calls ours. Here it is a stand-in.
create function network.mark_update_submitted(
  p_month text,
  p_answers jsonb,
  p_submitted_at timestamptz
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_company_id uuid := network.my_company_id();
begin
  if v_company_id is null then
    raise exception 'update_needs_a_founder' using errcode = 'P0001';
  end if;

  -- One update per company per month (ASSUMPTIONS J3). A second call for the same month keeps
  -- the first, so pressing Submit twice is harmless (spec 08 S9).
  insert into os.monthly_updates (company_id, month, answers, submitted_at, submitted_by)
  values (
    v_company_id,
    p_month,
    coalesce(p_answers, '{}'::jsonb),
    p_submitted_at,
    (select auth.uid())
  )
  on conflict on constraint monthly_updates_one_per_company_per_month do nothing;

  -- Spec 08 S8: a founder whose answers were not saved must be told. So the caller learns
  -- whose update is on record: theirs (saved now, or by an earlier press of the same Submit),
  -- or a co-founder's that was already in, in which case these answers were dropped.
  return exists (
    select 1
    from os.monthly_updates u
    where u.company_id = v_company_id
      and u.month = p_month
      and u.submitted_by = (select auth.uid())
  );
end
$$;

comment on function network.mark_update_submitted(text, jsonb, timestamptz) is
  'C3. Records the caller''s company''s monthly update for p_month (YYYY-MM) as submitted. Called '
  'only from inside network.submit_update_with_blockers, so the update and its blockers are saved '
  'together or not at all. Returns true when the update on record for that month is the caller''s '
  'own, false when a co-founder''s was already in (the caller''s answers are then not saved). '
  'Raises update_needs_a_founder.';

revoke all on function network.my_company_id() from public;
revoke all on function network.my_role() from public;
revoke all on function network.is_staff_or_coach() from public;
revoke all on function network.mark_update_submitted(text, jsonb, timestamptz) from public;

grant execute on function network.my_company_id() to authenticated, service_role;
grant execute on function network.my_role() to authenticated, service_role;
grant execute on function network.is_staff_or_coach() to authenticated, service_role;
grant execute on function network.mark_update_submitted(text, jsonb, timestamptz) to authenticated;
