-- =============================================================================================
-- STAND-IN, LOCAL ONLY. Never apply this file to a real Supabase project.
--
-- What the Supabase platform itself provides and our migrations rely on:
--   * the three Postgres roles every request runs as (anon, authenticated, service_role);
--   * the auth schema with auth.uid(), which reads the signed-in person's id from the request's
--     checked sign-in token.
--
-- src/db/actor.ts sets the role and the token claims for each transaction exactly as Supabase's
-- Data API does, so the row rules in supabase/migrations are exercised for real.
-- =============================================================================================

-- Roles belong to the whole database cluster, so they are created only when missing.
do $$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'service_role') then
    -- As on Supabase: the secret-key role is not subject to row-level security.
    create role service_role nologin noinherit bypassrls;
  end if;
end
$$;

comment on role anon is
  'Stand-in for Supabase''s role for requests with no sign-in. Our part grants it nothing.';
comment on role authenticated is
  'Stand-in for Supabase''s role for a signed-in person. Row rules apply.';
comment on role service_role is
  'Stand-in for Supabase''s secret-key role, used by scheduled jobs only. Bypasses row rules.';

create schema auth;
comment on schema auth is 'Stand-in for Supabase''s auth schema. Holds auth.uid() only.';

grant usage on schema auth to anon, authenticated, service_role;

-- Same definition as Supabase's own auth.uid(): the "sub" claim of the request's token, read
-- from the transaction-local setting the Data API (here: src/db/actor.ts) fills in.
create function auth.uid()
returns uuid
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'
  )::uuid
$$;

comment on function auth.uid() is
  'The signed-in person''s id, or null when the request carries none (anon, service_role).';

grant execute on function auth.uid() to anon, authenticated, service_role;
