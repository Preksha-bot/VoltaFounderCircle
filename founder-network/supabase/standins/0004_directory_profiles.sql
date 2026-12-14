-- =============================================================================================
-- STAND-IN, LOCAL ONLY. Never apply this file to a real Supabase project.
--
-- What each company chose to show in the Founder directory, and each founder's photo: the
-- OS's side of connection C2 for the directory card (Preksha, 30 Nov 2026; departs from Laura's
-- 20 Nov call, L4, which kept the directory to name and company).
--
-- The real OS keeps these wherever Matt keeps a company's profile and a person's picture; this
-- is a made-up shape for them. Only supabase/migrations/0016_directory_profiles.sql reads them,
-- through the connection views network.company_directory_profiles and network.founder_photos,
-- so that file is the one to rewrite at hand-over.
--
-- Access is set up the way os.companies is: every signed-in person can read what a company
-- chose to show, and what a founder's photo is. Who sees it in the directory is our part's
-- rule (network access and the directory's own consent rule), kept in the connection views.
-- =============================================================================================

-- ---------------------------------------------------------------------------------------------
-- What each company shows in the directory
-- ---------------------------------------------------------------------------------------------

-- One row per company that chose anything. A company with no row has chosen nothing: no logo,
-- no website, and its description is not shown.
create table os.company_directory_profiles (
  company_id uuid primary key references os.companies (id) on delete cascade,
  logo_url text,
  website_url text,
  shows_description boolean not null default false,
  created_at timestamptz not null default now(),
  -- A picture is a path on the OS's own site (/...) or an https address. Never http, never a
  -- protocol-relative //host address, never javascript: or data:.
  constraint company_directory_profiles_logo_url_is_a_picture_address
    check (logo_url ~ '^(/[^/]|https://)' and char_length(logo_url) <= 500),
  -- A website is shown as a link that opens another site, so only https addresses are stored.
  constraint company_directory_profiles_website_url_is_https
    check (website_url ~ '^https://[^/]' and char_length(website_url) <= 500)
);

comment on table os.company_directory_profiles is
  'Stand-in only: what each company chose to show in the Founder directory. One row per company '
  'that chose anything; no row means nothing is shown beyond its name. Readable by every '
  'signed-in person, as os.companies is.';
comment on column os.company_directory_profiles.logo_url is
  'The company''s logo: a path on the site (/...) or an https address. Null when not given.';
comment on column os.company_directory_profiles.website_url is
  'The company''s website, an https address. Null when not given.';
comment on column os.company_directory_profiles.shows_description is
  'True when the company chose to show what it does (os.companies.description) in the '
  'directory. False, or no row, means it is not shown.';

-- ---------------------------------------------------------------------------------------------
-- A founder's photo
-- ---------------------------------------------------------------------------------------------

alter table os.people add column photo_url text;

alter table os.people add constraint people_photo_url_is_a_picture_address
  check (photo_url ~ '^(/[^/]|https://)' and char_length(photo_url) <= 500);

comment on column os.people.photo_url is
  'The person''s photo: a path on the site (/...) or an https address. Null when they gave none.';

-- ---------------------------------------------------------------------------------------------
-- Grants and row rules
-- ---------------------------------------------------------------------------------------------

grant all on os.company_directory_profiles to service_role;
grant select on os.company_directory_profiles to authenticated;
-- os.people is granted column by column, so the email stays out of reach (os.my_contact).
grant select (photo_url) on os.people to authenticated;

alter table os.company_directory_profiles enable row level security;

create policy company_directory_profiles_readable_when_signed_in
  on os.company_directory_profiles
  for select to authenticated
  using (true);
