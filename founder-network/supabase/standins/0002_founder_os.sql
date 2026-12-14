-- =============================================================================================
-- STAND-IN, LOCAL ONLY. Never apply this file to a real Supabase project.
--
-- A made-up Founder OS: the tables our part needs to exist on the other side of the connections
-- C1 (who is signed in), C2 (company and people), C3 (the monthly update), C7 (who is staff) and
-- C11 (who said yes on Volta's consent form).
-- The real tables are Matt's and will look different. Only
-- supabase/migrations/0002_os_connections.sql reads anything in this schema, so that file is
-- the only one to rewrite at hand-over.
--
-- Access is set up as a real OS plausibly would. Spec 08 O12 (can a founder read other
-- companies' names and descriptions today?) is still waiting on Matt. The prototype assumes
-- "yes": every signed-in person can read company names and descriptions and people's names.
-- Email addresses are NOT part of that: a person can read only their own (os.my_contact).
-- =============================================================================================

create schema os;
comment on schema os is 'Stand-in for the Founder OS''s own tables. Made-up data only.';

grant usage on schema os to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Companies
-- ---------------------------------------------------------------------------------------------

create table os.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null,
  stage text not null,
  team_size integer not null,
  location text not null,
  created_at timestamptz not null default now(),
  constraint companies_team_size_is_positive check (team_size >= 1)
);

comment on table os.companies is
  'A company in the residency. Readable by every signed-in person (O12 assumed "yes").';
comment on column os.companies.description is 'What the company does, in one line.';

-- ---------------------------------------------------------------------------------------------
-- People who can sign in
-- ---------------------------------------------------------------------------------------------

create table os.people (
  id uuid primary key,
  full_name text not null,
  email text not null,
  company_id uuid references os.companies (id) on delete restrict,
  role text not null,
  created_at timestamptz not null default now(),
  constraint people_email_is_unique unique (email),
  constraint people_role_is_known check (role in ('founder', 'coach', 'staff')),
  constraint people_founders_have_a_company check ((role = 'founder') = (company_id is not null))
);

comment on table os.people is
  'Everyone who can sign in. Names, companies and roles are readable by every signed-in person; '
  'the email column is not (see os.my_contact).';
comment on column os.people.id is 'The sign-in id: the value auth.uid() returns for this person.';
comment on column os.people.company_id is
  'The founder''s company. Null for Volta staff and coaches.';

create index people_company_id_idx on os.people (company_id);

-- ---------------------------------------------------------------------------------------------
-- Team members with no login
-- ---------------------------------------------------------------------------------------------

-- The test dataset lists each founder's teammates by name; most of them are not founders and
-- cannot sign in. The tidy step's guardrails need those names (C2: "team members' names").
create table os.team_members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references os.companies (id) on delete cascade,
  full_name text not null,
  created_at timestamptz not null default now()
);

comment on table os.team_members is
  'People on a company''s team who have no login of their own. Names only. Readable by every '
  'signed-in person.';

create index team_members_company_id_idx on os.team_members (company_id);

-- ---------------------------------------------------------------------------------------------
-- Monthly updates
-- ---------------------------------------------------------------------------------------------

create table os.monthly_updates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references os.companies (id) on delete cascade,
  month text not null,
  answers jsonb not null default '{}'::jsonb,
  submitted_at timestamptz not null,
  submitted_by uuid not null references os.people (id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint monthly_updates_month_format check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  constraint monthly_updates_one_per_company_per_month unique (company_id, month)
);

comment on table os.monthly_updates is
  'A submitted monthly update: one per company per month. Readable by the company''s founders, '
  'coaches and Volta staff.';
comment on column os.monthly_updates.month is 'The month the update is for, as YYYY-MM.';
comment on column os.monthly_updates.answers is
  'The form''s own answers. The blockers are not in here: they are saved by our part.';

create index monthly_updates_submitted_by_idx on os.monthly_updates (submitted_by);

-- ---------------------------------------------------------------------------------------------
-- Monthly update drafts: what the stand-in form's "Save" button keeps (ASSUMPTIONS J3)
-- ---------------------------------------------------------------------------------------------

-- The real form's Save button is Matt's (spec 02 E1, G3: whether typed text survives depends on
-- it). This is the stand-in's: the form's OWN answers, saved but not submitted. A submitted
-- update cannot hold them, because os.monthly_updates has one row per company per month and
-- every row in it is a submitted update.
create table os.monthly_update_drafts (
  company_id uuid not null references os.companies (id) on delete cascade,
  month text not null,
  answers jsonb not null default '{}'::jsonb,
  saved_at timestamptz not null,
  saved_by uuid not null references os.people (id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint monthly_update_drafts_pkey primary key (company_id, month),
  constraint monthly_update_drafts_month_format check (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  constraint monthly_update_drafts_answers_are_fields check (jsonb_typeof(answers) = 'object'),
  -- Privacy rule 5: an unfinished blocker is stored nowhere. The blocker section's own form
  -- fields are the ones named "network-..." (CONTRACTS, section 4), so a draft that carries one
  -- is refused here, whatever the page sent.
  constraint monthly_update_drafts_hold_nothing_of_the_network check (
    not jsonb_path_exists(answers, '$.keyvalue() ? (@.key starts with "network-")')
  )
);

comment on table os.monthly_update_drafts is
  'Stand-in only: the monthly form''s own answers as last saved with its "Save" button, before '
  'the update is submitted. One per company per month. Readable and writable by the company''s '
  'founders only. It never holds anything of the Founder network: no blocker text, no card.';
comment on column os.monthly_update_drafts.month is 'The month the update is for, as YYYY-MM.';
comment on column os.monthly_update_drafts.answers is
  'The form''s own answers, by field name. A field whose name starts with network- is refused.';
comment on column os.monthly_update_drafts.saved_at is
  'When Save was last pressed, from the app''s clock.';

create index monthly_update_drafts_saved_by_idx on os.monthly_update_drafts (saved_by);

-- ---------------------------------------------------------------------------------------------
-- Volta's consent list for the directory (connection C11; Laura 20 Nov, L4)
-- ---------------------------------------------------------------------------------------------

-- The real list is kept at Volta's front desk and may live outside the OS. This is the
-- stand-in: a made-up yes or no per founder. A founder with no row has not answered the form,
-- which counts as "not on the list".
create table os.directory_consents (
  person_id uuid primary key references os.people (id) on delete cascade,
  said_yes boolean not null,
  created_at timestamptz not null default now()
);

comment on table os.directory_consents is
  'Stand-in only: each founder''s answer on Volta''s consent form about sharing their details. '
  'Readable by the founder (their own row) and by Volta staff.';
comment on column os.directory_consents.said_yes is
  'True when the founder said yes on the form. False, or no row, means they are not on the list.';

-- ---------------------------------------------------------------------------------------------
-- Helpers for the row rules below
-- ---------------------------------------------------------------------------------------------

create function os.current_company_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select p.company_id from os.people p where p.id = (select auth.uid())
$$;

comment on function os.current_company_id() is 'The signed-in person''s company, or null.';

create function os.current_role_name()
returns text
language sql
stable
set search_path = ''
as $$
  select p.role from os.people p where p.id = (select auth.uid())
$$;

comment on function os.current_role_name() is
  'The signed-in person''s role: founder, coach or staff.';

revoke all on function os.current_company_id() from public;
revoke all on function os.current_role_name() from public;
grant execute on function os.current_company_id() to authenticated, service_role;
grant execute on function os.current_role_name() to authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- A person's own contact details
-- ---------------------------------------------------------------------------------------------

-- Row rules work on rows, not columns, so "everyone can read names, nobody can read another
-- person's email" needs the email kept off the general grant on os.people. This view runs with
-- its owner's rights on purpose and returns one row at most: the caller's own.
create view os.my_contact as
  select p.id as person_id, p.email
  from os.people p
  where p.id = (select auth.uid());

comment on view os.my_contact is 'The signed-in person''s own email address. One row, or none.';

-- ---------------------------------------------------------------------------------------------
-- Grants and row rules
-- ---------------------------------------------------------------------------------------------

grant all on os.companies, os.people, os.team_members, os.monthly_updates,
  os.monthly_update_drafts, os.directory_consents to service_role;
grant select on os.my_contact to authenticated, service_role;

grant select on os.companies to authenticated;
grant select (id, full_name, company_id, role, created_at) on os.people to authenticated;
grant select on os.team_members to authenticated;
grant select, insert on os.monthly_updates to authenticated;
grant select on os.monthly_update_drafts to authenticated;
grant insert (company_id, month, answers, saved_at, saved_by) on os.monthly_update_drafts
  to authenticated;
grant update (answers, saved_at, saved_by) on os.monthly_update_drafts to authenticated;
grant select on os.directory_consents to authenticated;

alter table os.companies enable row level security;
alter table os.people enable row level security;
alter table os.team_members enable row level security;
alter table os.monthly_updates enable row level security;
alter table os.monthly_update_drafts enable row level security;
alter table os.directory_consents enable row level security;

create policy companies_readable_when_signed_in on os.companies
  for select to authenticated
  using (true);

create policy people_readable_when_signed_in on os.people
  for select to authenticated
  using (true);

create policy team_members_readable_when_signed_in on os.team_members
  for select to authenticated
  using (true);

create policy monthly_updates_read_by_company_and_volta on os.monthly_updates
  for select to authenticated
  using (
    company_id = (select os.current_company_id())
    or (select os.current_role_name()) in ('coach', 'staff')
  );

create policy monthly_updates_submitted_by_own_founders on os.monthly_updates
  for insert to authenticated
  with check (
    company_id = (select os.current_company_id())
    and submitted_by = (select auth.uid())
    and (select os.current_role_name()) = 'founder'
  );

create policy monthly_update_drafts_read_by_own_founders on os.monthly_update_drafts
  for select to authenticated
  using (
    company_id = (select os.current_company_id())
    and (select os.current_role_name()) = 'founder'
  );

create policy monthly_update_drafts_saved_by_own_founders on os.monthly_update_drafts
  for insert to authenticated
  with check (
    company_id = (select os.current_company_id())
    and saved_by = (select auth.uid())
    and (select os.current_role_name()) = 'founder'
  );

create policy monthly_update_drafts_saved_again_by_own_founders on os.monthly_update_drafts
  for update to authenticated
  using (
    company_id = (select os.current_company_id())
    and (select os.current_role_name()) = 'founder'
  )
  with check (
    company_id = (select os.current_company_id())
    and saved_by = (select auth.uid())
    and (select os.current_role_name()) = 'founder'
  );

create policy directory_consents_read_by_the_person_and_staff on os.directory_consents
  for select to authenticated
  using (
    person_id = (select auth.uid())
    or (select os.current_role_name()) = 'staff'
  );
