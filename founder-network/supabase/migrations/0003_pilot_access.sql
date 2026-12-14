-- =============================================================================================
-- 0003  The pilot list and the access check
--
-- The feature is switched on for a few founders first (spec 08 H5, H6; ASSUMPTIONS I3). Who has
-- it is decided in ONE place, network.person_has_network(): it is the only thing of ours that
-- reads network.pilot_list (a test fails if anything else does).
--
--   network.person_has_network(person)   does this founder have the network?  For the jobs,
--                                        which act for many founders, and for the directory.
--   network.has_network_access()         may the CALLER use the network?  Pages, Server Actions
--                                        and every founder-facing row rule call it.
--
-- Hiding a menu item is not security, so the row rules refuse too. Opening the network to every
-- founder later means changing the inside of network.person_has_network() and nothing else.
-- =============================================================================================

create table network.pilot_list (
  person_id uuid primary key,
  added_at timestamptz not null,
  created_at timestamptz not null default now()
);

comment on table network.pilot_list is
  'Founders the Founder network is switched on for. Read and changed by Volta staff; a person can '
  'see their own row. Read by network.person_has_network() and by nothing else of ours.';
comment on column network.pilot_list.person_id is
  'The founder''s sign-in id (network.current_person.person_id).';
comment on column network.pilot_list.added_at is 'When the founder was switched on.';

grant select, delete on network.pilot_list to authenticated;
-- created_at is the database's own bookkeeping, so it is left out of what a person may set.
grant insert (person_id, added_at) on network.pilot_list to authenticated;

alter table network.pilot_list enable row level security;

create policy pilot_list_own_row_readable on network.pilot_list
  for select to authenticated
  using (person_id = (select auth.uid()));

create policy pilot_list_read_by_staff on network.pilot_list
  for select to authenticated
  using ((select network.my_role()) = 'staff');

create policy pilot_list_added_to_by_staff on network.pilot_list
  for insert to authenticated
  with check ((select network.my_role()) = 'staff');

create policy pilot_list_removed_from_by_staff on network.pilot_list
  for delete to authenticated
  using ((select network.my_role()) = 'staff');

-- ---------------------------------------------------------------------------------------------
-- The access check
-- ---------------------------------------------------------------------------------------------

-- Runs with the caller's rights, so the row rules above decide what it can see: a founder gets
-- a true answer about themselves only (their own row); the jobs (service_role) and our
-- owner's-rights functions get a true answer about anyone.
create function network.person_has_network(p_person_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from network.pilot_list p where p.person_id = p_person_id)
$$;

comment on function network.person_has_network(uuid) is
  'I3. True when the founder p_person_id has the Founder network: today, when they are on the '
  'pilot list. THE ONLY READER OF network.pilot_list. To open the network to every founder, change '
  'the inside of this function and nothing else. Asked by a founder about another person it '
  'answers false: use it as the jobs (service_role), or through network.has_network_access() for '
  'the caller.';

create function network.has_network_access()
returns boolean
language sql
stable
set search_path = ''
as $$
  select case (select network.my_role())
    when 'staff' then true
    when 'coach' then true
    when 'founder' then network.person_has_network((select auth.uid()))
    else false
  end
$$;

comment on function network.has_network_access() is
  'I3. May the caller use the network: true for Volta staff and coaches, and for a founder who has '
  'it (network.person_has_network). False for the jobs, which act for nobody: they ask '
  'network.person_has_network(person) instead. Every founder-facing row rule requires it.';

revoke all on function network.person_has_network(uuid) from public;
revoke all on function network.has_network_access() from public;
grant execute on function network.person_has_network(uuid) to authenticated, service_role;
grant execute on function network.has_network_access() to authenticated, service_role;
