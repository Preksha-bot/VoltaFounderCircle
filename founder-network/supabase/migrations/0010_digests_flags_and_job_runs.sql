-- =============================================================================================
-- 0010  What the scheduled jobs keep: digests sent, flags sent, job runs
--
--   network.digests_sent  one row per founder per week (spec 07 A4.4): no founder gets two.
--   network.flags_sent    one row per thing Volta staff were told about (A4.8): told once.
--   network.job_runs      one row per run of a scheduled job (A4.7, spec 08 P15), so a missed
--                         run is noticed the next day.
--
-- All three are written by the jobs, as service_role. No signed-in person writes them. Staff
-- can read flags_sent and job_runs; nobody but the jobs reads digests_sent.
-- =============================================================================================

-- ---------------------------------------------------------------------------------------------
-- network.digests_sent
-- ---------------------------------------------------------------------------------------------

create table network.digests_sent (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null,
  week text not null,
  contents jsonb not null default '{}'::jsonb,
  sent_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint digests_sent_week_format check (week ~ '^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$'),
  constraint digests_sent_contents_is_an_object check (jsonb_typeof(contents) = 'object'),
  -- The job claims this row first and sends after, so a second run in the same week finds the
  -- row and sends nothing (spec 07 A4.4, D5).
  constraint digests_sent_one_per_person_per_week unique (person_id, week)
);

comment on table network.digests_sent is
  'One weekly digest handed to the email sender for one founder. Written and read by the digest '
  'job only. A week with nothing to say leaves no row (ASSUMPTIONS H9).';
comment on column network.digests_sent.person_id is
  'The founder the digest was for (network.current_person.person_id).';
comment on column network.digests_sent.week is
  'The ISO week, in UTC, of the day the job ran, for example 2026-W47 (E3).';
comment on column network.digests_sent.contents is
  'What the digest contained, as ids and counts for each part. Never headlines, names, reply '
  'text or a call offer''s details (privacy rules 4 and 6).';
comment on column network.digests_sent.sent_at is
  'When the row was claimed and the email handed over.';

create index digests_sent_week_idx on network.digests_sent (week);

-- ---------------------------------------------------------------------------------------------
-- network.flags_sent
-- ---------------------------------------------------------------------------------------------

create table network.flags_sent (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  subject_id text not null,
  sent_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint flags_sent_kind_is_known
    check (kind in ('blocker_open_too_long', 'new_topic', 'digest_missed')),
  constraint flags_sent_one_per_kind_and_subject unique (kind, subject_id)
);

comment on table network.flags_sent is
  'One row per thing the flag email told Volta staff about, so they are never told twice. Written '
  'by the flag-check job; readable by Volta staff.';
comment on column network.flags_sent.kind is
  'The reason for the flag: blocker_open_too_long (open 30 days, I2), new_topic (a topic was '
  'added, I2), digest_missed (a weekly digest left no finished run, spec 07 A4.7).';
comment on column network.flags_sent.subject_id is
  'What the flag is about: the blocker''s id, the topic''s id, or the week (2026-W47), as text.';
comment on column network.flags_sent.sent_at is 'When the flag email carrying it was handed over.';

create index flags_sent_sent_at_idx on network.flags_sent (sent_at desc);

-- ---------------------------------------------------------------------------------------------
-- network.job_runs
-- ---------------------------------------------------------------------------------------------

create table network.job_runs (
  id uuid primary key default gen_random_uuid(),
  job_name text not null,
  started_at timestamptz not null,
  finished_at timestamptz,
  status text not null default 'running',
  counts jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint job_runs_job_name_is_known
    check (job_name in ('weekly_digest', 'reply_text_cleanup', 'flag_check')),
  constraint job_runs_status_is_known check (status in ('running', 'succeeded', 'failed')),
  constraint job_runs_finished_at_matches_status
    check ((status = 'running') = (finished_at is null)),
  constraint job_runs_counts_is_an_object check (jsonb_typeof(counts) = 'object')
);

comment on table network.job_runs is
  'One row per run of a scheduled job. Written by the jobs; readable by Volta staff. The flag '
  'check reports a week whose digest left no succeeded run.';
comment on column network.job_runs.job_name is
  'weekly_digest (matching and the email), reply_text_cleanup (deletes help texts 30 days after '
  'close) or flag_check.';
comment on column network.job_runs.status is
  'running until the job writes its result; then succeeded or failed.';
comment on column network.job_runs.counts is
  'What the run did, as numbers only (emails handed over, asks made, texts deleted). Never text '
  'from a blocker or a reply.';

create index job_runs_job_name_started_at_idx on network.job_runs (job_name, started_at desc);

-- ---------------------------------------------------------------------------------------------
-- Grants and row rules
-- ---------------------------------------------------------------------------------------------

grant select on network.flags_sent to authenticated;
grant select on network.job_runs to authenticated;

alter table network.digests_sent enable row level security;
alter table network.flags_sent enable row level security;
alter table network.job_runs enable row level security;

-- No signed-in person has any privilege on digests_sent. The policy says so in words too, so
-- a later grant made by mistake still shows nothing.
create policy digests_sent_closed_to_signed_in_people on network.digests_sent
  for all to authenticated
  using (false)
  with check (false);

create policy flags_sent_read_by_staff on network.flags_sent
  for select to authenticated
  using ((select network.my_role()) = 'staff');

create policy job_runs_read_by_staff on network.job_runs
  for select to authenticated
  using ((select network.my_role()) = 'staff');
