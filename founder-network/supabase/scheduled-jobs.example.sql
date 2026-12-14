-- =============================================================================================
-- EXAMPLE ONLY. This file is never applied: not locally, not by the migration runner.
--
-- How the five scheduled jobs (connection C6) would be scheduled on the Founder OS's Supabase
-- project, with Supabase Cron (the pg_cron extension) calling the app's job address through
-- pg_net (spec 07 A4, D5 to D7; ASSUMPTIONS H8). Neither extension exists in the prototype's
-- in-process database, where each job is run by hand from /prototype/controls or with
-- "npm run job". Everything below is inside one comment so that running this file by mistake
-- does nothing.
--
-- Before using it, the OS's maintainer decides (all still waiting on Matt, spec 07 G12):
--   * the app's public address                          -> replace https://founder-os.example
--   * the secret the job address checks, and its header -> here "Authorization: Bearer ...",
--     read from Supabase Vault so that it is not written into the schedule itself
--   * whether Supabase Cron is the scheduler at all.
--
-- Facts to build against (spec 07 D5):
--   * Supabase Cron keeps UTC. 13:00 UTC is 9 am Atlantic in winter and 10 am in summer.
--   * A request made with pg_net does not wait for the answer: "succeeded" in cron's own
--     history means only "the request was sent". Whether the job finished is in
--     network.job_runs, which every job writes, and which the daily flag check reads.
--   * Nothing retries a failed run. The digest job is written to catch up instead: it asks
--     "who has not had this week's digest?" (network.digests_sent), so a second trigger a few
--     hours later picks up anyone missed and sends nothing to anyone else.
-- =============================================================================================

/*

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- The secret is created once, by hand, in the Supabase dashboard or with:
--   select vault.create_secret('<a long random value>', 'founder_network_job_secret');

-- One helper, so the address and the secret are written in one place.
create function network.call_job(p_job_name text)
returns bigint
language sql
security definer
set search_path = ''
as $$
  select net.http_post(
    url := 'https://founder-os.example/api/jobs/' || p_job_name,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        select s.decrypted_secret
        from vault.decrypted_secrets s
        where s.name = 'founder_network_job_secret'
      )
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 5000
  )
$$;

revoke all on function network.call_job(text) from public;

-- 1. The weekly digest, which also does the matching. Tuesday 13:00 UTC (ASSUMPTIONS H8).
select cron.schedule(
  'founder-network-weekly-digest',
  '0 13 * * 2',
  $$ select network.call_job('weekly_digest') $$
);

--    The catch-up, a few hours later. Harmless when nobody was missed (spec 07 A4.5).
select cron.schedule(
  'founder-network-weekly-digest-catch-up',
  '0 17 * * 2',
  $$ select network.call_job('weekly_digest') $$
);

-- 2. The daily clean-up of reply text and call-offer details, 30 days after a blocker closes.
--    Daily at a quiet hour, 07:00 UTC.
select cron.schedule(
  'founder-network-reply-text-cleanup',
  '0 7 * * *',
  $$ select network.call_job('reply_text_cleanup') $$
);

--    The clean-up needs nothing outside the database, so it can also run with no web request
--    at all (spec 07 A4.6), recording its own run:
--
--    select cron.schedule(
--      'founder-network-reply-text-cleanup',
--      '0 7 * * *',
--      $$
--        with run as (
--          select now() as started_at, network.delete_expired_help_texts(now()) as counts
--        )
--        insert into network.job_runs (job_name, started_at, finished_at, status, counts)
--        select 'reply_text_cleanup', run.started_at, now(), 'succeeded', run.counts
--        from run
--      $$
--    );

-- 3. The daily flag check: blockers open 30 days, topics added, a digest that did not run.
--    After the clean-up, so the two do not start together.
select cron.schedule(
  'founder-network-flag-check',
  '15 7 * * *',
  $$ select network.call_job('flag_check') $$
);

-- 4. The daily clean-up of closed blockers (ASSUMPTIONS B19): a blocker closed as "No longer a
--    priority" is deleted 6 months after it closed, with everything that hangs from it. Open
--    blockers and solved ones are never deleted. After the other two daily jobs.
select cron.schedule(
  'founder-network-blocker-cleanup',
  '30 7 * * *',
  $$ select network.call_job('blocker_cleanup') $$
);

--    Like the first clean-up it needs nothing outside the database, so it can run with no web
--    request, recording its own run. The 6 months are the app's to count
--    (CLOSED_BLOCKER_KEPT_MONTHS in src/lib/limits.ts); here they are written out:
--
--    select cron.schedule(
--      'founder-network-blocker-cleanup',
--      '30 7 * * *',
--      $$
--        with run as (
--          select now() as started_at,
--                 network.delete_expired_blockers(now() - interval '6 months', now()) as deleted
--        )
--        insert into network.job_runs (job_name, started_at, finished_at, status, counts)
--        select 'blocker_cleanup', run.started_at, now(), 'succeeded',
--               jsonb_build_object('blockersDeleted', run.deleted)
--        from run
--      $$
--    );

-- 5. The weekly summary for Volta staff (ASSUMPTIONS I7): one email with the blockers open 30
--    days or more, what happened in the last 7 days, the dashboard's main numbers and the new
--    topics waiting. Monday 13:00 UTC, the day before the weekly digest. It goes to the address
--    in the app's STAFF_SUMMARY_EMAIL setting, or to everyone with the staff role when that is
--    not set.
select cron.schedule(
  'founder-network-staff-weekly-summary',
  '0 13 * * 1',
  $$ select network.call_job('staff_weekly_summary') $$
);

--    The job sends one summary per ISO week (Monday to Sunday, UTC): a second trigger in the
--    same week sends nothing, and one that follows a run whose email reached nobody sends it
--    then. So a catch-up later in the week is harmless, like the digest's:
--
--    select cron.schedule(
--      'founder-network-staff-weekly-summary-catch-up',
--      '0 17 * * 1',
--      $$ select network.call_job('staff_weekly_summary') $$
--    );

-- To see what is scheduled, and what cron itself recorded:
--   select jobname, schedule, active from cron.job where jobname like 'founder-network-%';
--   select jobid, status, start_time from cron.job_run_details order by start_time desc limit 20;
--
-- To remove a schedule:
--   select cron.unschedule('founder-network-weekly-digest');

*/
