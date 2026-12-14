-- =============================================================================================
-- 0022  The weekly summary for Volta staff: sent once a week
--
-- The product owner's decision of 11 Dec (ASSUMPTIONS I7): once a week one email goes to Volta
-- with the blockers open 30 days or more, what happened in the week, the dashboard's main
-- numbers and the new topics waiting. The job is staff_weekly_summary; its name is already in
-- job_runs_job_name_is_known (migration 0020).
--
-- What this file adds is where the job keeps "this week's summary was sent": one more kind of
-- row in network.flags_sent, the table that already holds everything Volta staff were told by
-- email, with the rule the job needs already on it.
--
--   kind        'weekly_summary'
--   subject_id  the ISO week, in UTC, of the moment the job ran, for example 2026-W51
--
-- The job claims the row first and sends after (spec 07 A4.4, A4.8), so a second run in the
-- same week, or two runs at once, finds the row and sends nothing:
-- flags_sent_one_per_kind_and_subject allows one row per kind and subject. A summary that
-- reached nobody gives its row back, so a later run in the week tries again.
--
-- Nothing else changes: the table's columns, its grants and its row rule (readable by Volta
-- staff, written by the jobs as service_role) stay as migration 0010 made them. The row holds a
-- week and a date, never a headline or a name (privacy rule 6).
-- =============================================================================================

alter table network.flags_sent
  drop constraint flags_sent_kind_is_known,
  add constraint flags_sent_kind_is_known
    check (kind in ('blocker_open_too_long', 'new_topic', 'digest_missed', 'weekly_summary'));

comment on table network.flags_sent is
  'One row per thing an email told Volta staff about, so they are never told twice: each flag '
  'of the daily flag email, and each week''s summary (I7). Written by the flag-check job and '
  'the weekly-summary job; readable by Volta staff.';
comment on column network.flags_sent.kind is
  'The reason for the row: blocker_open_too_long (open 30 days, I2), new_topic (a topic was '
  'added, I2), digest_missed (a weekly digest left no finished run, spec 07 A4.7), '
  'weekly_summary (the weekly summary for Volta staff was sent for that week, I7).';
comment on column network.flags_sent.subject_id is
  'What the row is about: the blocker''s id, the topic''s id, or the ISO week in UTC '
  '(2026-W47) of a missed digest or of a weekly summary, as text.';
comment on column network.flags_sent.sent_at is
  'When the email carrying it was handed over, from the app''s clock.';
