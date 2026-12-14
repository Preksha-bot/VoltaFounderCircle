-- =============================================================================================
-- 0016  The directory card: what each company chose to show, and each founder's photo
--
-- Preksha, 30 Nov 2026: pressing a company in the Founder directory opens a card with its logo,
-- what it does, its website and its listed founders' photos, each only when it was given. This
-- departs from Laura's 20 Nov call (L4: the directory shows "name and company ... nothing more
-- detailed"), at Preksha's request. It also replaces the app-wide setting
-- DIRECTORY_SHOWS_COMPANY_DESCRIPTION: whether a company's description is shown is now the
-- company's own choice, kept in the OS.
--
-- A SECOND FILE OF CONNECTIONS TO THE FOUNDER OS, beside 0002_os_connections.sql, and written
-- the same way (spec 08 V2, V7, V11). The two views below are the only objects of ours that
-- name the OS's directory profile and photo; at hand-over the OS's maintainer rewrites their
-- INSIDE over the real tables, keeping their names, columns and meanings.
--
--   C2  network.company_directory_profiles  what each company chose to show in the directory
--   C2  network.founder_photos              each founder's photo, when they gave one
--
-- Then the directory's own view, network.directory_entries (0004), is redefined to carry them.
-- Who is listed does not change: that is still network.listed_founder_ids() (F6).
--
-- Both connection views are security_invoker, so the OS's own row rules decide what the caller
-- sees and no new access is given. They add one rule of ours on top, and it must be kept when
-- they are rewritten: what a company shows in the directory, and a founder's photo, reach only
-- people who have the network (network.has_network_access(), I3), because the directory is the
-- network's.
-- =============================================================================================

-- ---------------------------------------------------------------------------------------------
-- C2  What each company chose to show in the directory
-- ---------------------------------------------------------------------------------------------

create view network.company_directory_profiles
with (security_invoker = true) as
  select
    p.company_id,
    p.logo_url,
    p.website_url,
    case when p.shows_description then c.description end as description
  from os.company_directory_profiles p
  join os.companies c on c.id = p.company_id
  -- Ours, kept on rewrite: the directory is the network's (I3).
  where (select network.has_network_access());

comment on view network.company_directory_profiles is
  'C2. What each company chose to show in the Founder directory: one row per company that chose '
  'anything. A company with no row shows its name only. Read by network.directory_entries. Rows '
  'only for a caller who has the network (network.has_network_access()).';
comment on column network.company_directory_profiles.logo_url is
  'The company''s logo: a path on the site (/...) or an https address. Null when not given.';
comment on column network.company_directory_profiles.website_url is
  'The company''s website, an https address. Null when not given.';
comment on column network.company_directory_profiles.description is
  'What the company does, in one line, when the company chose to show it in the directory. Null '
  'when it did not.';

-- ---------------------------------------------------------------------------------------------
-- C2  Each founder's photo
-- ---------------------------------------------------------------------------------------------

create view network.founder_photos
with (security_invoker = true) as
  select
    p.id as person_id,
    p.photo_url
  from os.people p
  where p.role = 'founder'
    and p.photo_url is not null
    -- Ours, kept on rewrite: the directory is the network's (I3).
    and (select network.has_network_access());

comment on view network.founder_photos is
  'C2. One row per founder who gave a photo. A founder with no row has none. Read by '
  'network.directory_entries, which shows a photo only beside a listed founder. Rows only for a '
  'caller who has the network (network.has_network_access()).';
comment on column network.founder_photos.person_id is
  'The founder''s sign-in id (network.current_person.person_id).';
comment on column network.founder_photos.photo_url is
  'The founder''s photo: a path on the site (/...) or an https address.';

grant select on network.company_directory_profiles to authenticated;
grant select on network.founder_photos to authenticated;

-- ---------------------------------------------------------------------------------------------
-- F13  The directory, with the card's details
-- ---------------------------------------------------------------------------------------------

-- Same rows as before: one per listed founder (network.listed_founder_ids(), F6). The first five
-- columns keep their names and order; company_description now follows the company's own choice
-- instead of an app setting, and the three new columns come last.
create or replace view network.directory_entries
with (security_invoker = true) as
  select
    people.person_id,
    people.full_name,
    companies.company_id,
    companies.name as company_name,
    profiles.description as company_description,
    profiles.logo_url as company_logo_url,
    profiles.website_url as company_website_url,
    photos.photo_url
  from network.listed_founder_ids() as listed (person_id)
  join network.company_people people on people.person_id = listed.person_id
  join network.company_profiles companies on companies.company_id = people.company_id
  left join network.company_directory_profiles profiles
    on profiles.company_id = companies.company_id
  left join network.founder_photos photos on photos.person_id = people.person_id;

comment on view network.directory_entries is
  'F13. The Founder directory: one row per listed founder (network.listed_founder_ids()), with '
  'what their company chose to show and their photo, each null when not given (Preksha, 30 Nov; '
  'departs from Laura 20 Nov, L4). Readable by everyone who has the network.';
comment on column network.directory_entries.company_description is
  'What the company does, only when the company chose to show it in the directory. Otherwise null.';
comment on column network.directory_entries.company_logo_url is
  'The company''s logo (a site path or an https address), or null.';
comment on column network.directory_entries.company_website_url is
  'The company''s website (an https address), or null.';
comment on column network.directory_entries.photo_url is
  'The founder''s photo (a site path or an https address), or null.';
