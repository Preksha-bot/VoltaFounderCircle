-- =============================================================================================
-- 0004  A founder's settings, and the directory
--
-- network_settings holds, for each person: the digest switches (spec 01 E-2, E-3), how they can
-- be reached when they help someone (spec 04 M4 to M6, C3, C4), and their own choice about the
-- Founder directory. The directory starts from Volta's consent list (connection C11): until a
-- founder makes a choice of their own, the list decides whether they are shown (ASSUMPTIONS F6;
-- Laura 20 Nov, L4).
--
-- Only the person can read or change their own row. Two things in it still have to reach other
-- founders, and no row rule can express either without exposing the whole row:
--   * listed founders appear in the directory        -> network.listed_founder_ids(), below;
--   * a helper's contact details reach the asker     -> network.helper_contact(), in 0008.
--
-- A missing row means "all defaults": every digest part on, and no directory choice made, so
-- the consent list decides. The row is created the first time the person opens Settings or is
-- about to help someone, by network.ensure_my_settings().
--
-- One row can exist before that: "Stop these emails" needs no login (spec 07 A1.3, A3.10), so it
-- runs as service_role, for a founder who may never have opened Settings. A job has no way to
-- read a person's email address, so that row is created with the email empty, and
-- network.ensure_my_settings() fills it in the next time the person is signed in.
-- =============================================================================================

create table network.network_settings (
  person_id uuid primary key,
  is_digest_on boolean not null default true,
  is_replies_part_on boolean not null default true,
  is_asks_part_on boolean not null default true,
  is_thanks_part_on boolean not null default true,
  is_status_part_on boolean not null default true,
  email text,
  slack_member_id text,
  booking_url text,
  video_url text,
  directory_choice text not null default 'none',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint network_settings_email_looks_valid
    check (char_length(email) between 3 and 254 and email like '%_@_%'),
  -- A Slack link is built from the member ID, never from a display name (spec 07 A2.4).
  constraint network_settings_slack_member_id_format
    check (slack_member_id ~ '^[UW][A-Z0-9]{5,20}$'),
  -- Links are shown to another founder as something to tap, so only web addresses are stored.
  constraint network_settings_booking_url_is_a_web_link
    check (booking_url ~ '^https?://' and char_length(booking_url) <= 500),
  constraint network_settings_video_url_is_a_web_link
    check (video_url ~ '^https?://' and char_length(video_url) <= 500),
  constraint network_settings_directory_choice_is_known
    check (directory_choice in ('none', 'listed', 'hidden'))
);

comment on table network.network_settings is
  'One row per person: digest switches, contact details for hand-offs, and their choice about '
  'the directory. Read and changed by that person only. A missing row means all defaults.';
comment on column network.network_settings.person_id is
  'The person''s sign-in id (network.current_person.person_id).';
comment on column network.network_settings.is_digest_on is
  'The whole weekly email. Off means no digest at all, and no asks (E-3, E-6: on from the start).';
comment on column network.network_settings.is_replies_part_on is
  'Digest part 1: replies and call offers on the person''s own blockers, and "Did you talk?".';
comment on column network.network_settings.is_asks_part_on is
  'Digest part 2: a founder stuck on something the person has been through. Off also takes the '
  'person out of matching.';
comment on column network.network_settings.is_thanks_part_on is
  'Digest part 3: a thank-you when the person''s reply or call helped.';
comment on column network.network_settings.is_status_part_on is
  'Digest part 4: the person''s own blockers still waiting for a status.';
comment on column network.network_settings.email is
  'Where a founder they helped can reach them. Filled from the OS profile when the row is created; '
  'the person can change it but not empty it (M4, M6). Null only on a row the no-login "Stop these '
  'emails" action created, until the person next signs in: such a person cannot send help yet.';
comment on column network.network_settings.slack_member_id is
  'Optional. The Slack button shows only when this is held (ASSUMPTIONS G12, G14).';
comment on column network.network_settings.booking_url is
  'Optional. Attached to a call offer automatically when present (spec 04 C3).';
comment on column network.network_settings.video_url is
  'Optional. The person''s usual video link, offered as "how to talk" on a call offer (spec 04 '
  'C4).';
comment on column network.network_settings.directory_choice is
  'F6 (Laura 20 Nov, L4): none until the person uses the switch, then listed or hidden. With none, '
  'Volta''s consent list decides (network.directory_consents): on it means shown, not on it '
  'means hidden. Listed shows their name and company in the directory.';

create trigger network_settings_touch_updated_at
  before update on network.network_settings
  for each row execute function network.touch_updated_at();

grant select on network.network_settings to authenticated;
-- created_at and updated_at are the database's own bookkeeping: a person sets neither.
grant insert (
  person_id,
  is_digest_on,
  is_replies_part_on,
  is_asks_part_on,
  is_thanks_part_on,
  is_status_part_on,
  email,
  slack_member_id,
  booking_url,
  video_url,
  directory_choice
) on network.network_settings to authenticated;
grant update (
  is_digest_on,
  is_replies_part_on,
  is_asks_part_on,
  is_thanks_part_on,
  is_status_part_on,
  email,
  slack_member_id,
  booking_url,
  video_url,
  directory_choice
) on network.network_settings to authenticated;

alter table network.network_settings enable row level security;

create policy network_settings_read_by_owner on network.network_settings
  for select to authenticated
  using (person_id = (select auth.uid()) and (select network.has_network_access()));

-- A row written by the person always carries an email address: only the no-login stop action
-- (service_role) may leave it empty, and the person can never empty it again.
create policy network_settings_created_by_owner on network.network_settings
  for insert to authenticated
  with check (
    person_id = (select auth.uid())
    and (select network.has_network_access())
    and email is not null
  );

create policy network_settings_changed_by_owner on network.network_settings
  for update to authenticated
  using (person_id = (select auth.uid()) and (select network.has_network_access()))
  with check (person_id = (select auth.uid()) and email is not null);

-- ---------------------------------------------------------------------------------------------
-- Creating the row on first use
-- ---------------------------------------------------------------------------------------------

create function network.ensure_my_settings()
returns setof network.network_settings
language plpgsql
set search_path = ''
as $$
begin
  insert into network.network_settings (person_id, email)
  select p.person_id, p.email
  from network.current_person p
  where (select network.has_network_access())
  -- A row the stop action created has no email address yet: this is where it gets one.
  on conflict (person_id) do update
    set email = excluded.email
    where network_settings.email is null;

  return query
    select s.*
    from network.network_settings s
    where s.person_id = (select auth.uid());
end
$$;

comment on function network.ensure_my_settings() is
  'Returns the caller''s settings row, creating it with the defaults and their OS email address if '
  'it does not exist yet, and filling the email address in if the row has none. Call it before '
  'showing or changing Settings and before a reply or call offer is sent. Returns no row when the '
  'caller may not have settings (not signed in, or no network access).';

revoke all on function network.ensure_my_settings() from public;
grant execute on function network.ensure_my_settings() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- The directory (F13)
-- ---------------------------------------------------------------------------------------------

-- SECURITY DEFINER, on purpose. "Which founders are listed" has to be readable by other
-- founders, but a row rule that opened network_settings rows to them would also hand over the
-- email address, booking link and digest switches on the same row (row rules work on rows, not
-- columns), and a founder may read only their own row of the consent list. This function
-- crosses both rules and returns the one thing others may know: the ids of listed founders. It
-- reads our own table and the consent connection (C11), and asks network.person_has_network()
-- whether a listed founder still has the network, so the pilot list is read in one place (I3).
-- Names and companies are then read by the caller through the OS connection views, under the
-- OS's own rules.
--
-- F6 (Laura 20 Nov, L4). A founder is listed when:
--   * they switched themselves on (directory_choice = 'listed'), whatever the consent list says;
--   * or they made no choice (no settings row, or directory_choice = 'none') and they are on
--     Volta's consent list.
-- A founder who switched themselves off (directory_choice = 'hidden') is never listed.
create function network.listed_founder_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select listed.person_id
  from (
    select s.person_id
    from network.network_settings s
    where s.directory_choice = 'listed'
    union
    select c.person_id
    from network.directory_consents c
    where not exists (
      select 1
      from network.network_settings s
      where s.person_id = c.person_id and s.directory_choice <> 'none'
    )
  ) listed
  where network.person_has_network(listed.person_id)
    and (select network.has_network_access())
$$;

comment on function network.listed_founder_ids() is
  'The ids of founders who are listed in the directory and still have the network: those who '
  'switched themselves on, and those on Volta''s consent list who made no choice of their own. '
  'Never one who switched themselves off. Returns nothing to a caller without network access. '
  'Owner''s rights: see the comment above it.';

revoke all on function network.listed_founder_ids() from public;
grant execute on function network.listed_founder_ids() to authenticated;

create view network.directory_entries
with (security_invoker = true) as
  select
    people.person_id,
    people.full_name,
    companies.company_id,
    companies.name as company_name,
    companies.description as company_description
  from network.listed_founder_ids() as listed (person_id)
  join network.company_people people on people.person_id = listed.person_id
  join network.company_profiles companies on companies.company_id = people.company_id;

comment on view network.directory_entries is
  'F13. The Founder directory: one row per listed founder (network.listed_founder_ids()). The '
  'directory shows name and company; company_description is shown only when the app setting '
  'DIRECTORY_SHOWS_COMPANY_DESCRIPTION says so, until Volta''s consent form is checked (F6). '
  'Readable by everyone who has the network.';

grant select on network.directory_entries to authenticated;
