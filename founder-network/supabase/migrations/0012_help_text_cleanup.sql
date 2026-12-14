-- =============================================================================================
-- 0012  The daily clean-up: deleting help texts 30 days after a blocker closes
--
-- Spec 08 P2 and D2, spec 07 A4.6 and D6: the words of a reply are deleted 30 days after their
-- blocker closes; the fact that the reply happened stays. A call offer's details follow the
-- same schedule (ASSUMPTIONS G7).
--
-- The job runs wholly inside the database, as one function, with no web request (A4.6). It
-- compares stored dates with the time it is given, so running it once or five times gives the
-- same result, and a missed day is caught by the next run. The caller records the run in
-- network.job_runs (spec 08 P15).
--
-- Backups are not ours to reach: a deleted text stays in the OS's backups for as many days as
-- they are kept (ASSUMPTIONS G5), which is why the screen gives two dates.
-- =============================================================================================

create function network.delete_expired_help_texts(
  p_now timestamptz,
  p_days_after_close integer default 30
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_cutoff timestamptz;
  v_reply_texts_deleted integer;
  v_call_offer_details_deleted integer;
begin
  if p_now is null or p_days_after_close is null or p_days_after_close < 0 then
    raise exception 'invalid_payload' using errcode = 'P0001';
  end if;

  v_cutoff := p_now - make_interval(days => p_days_after_close);

  delete from network.reply_texts t
  using network.replies r, network.blockers b
  where r.id = t.reply_id
    and b.id = r.blocker_id
    and b.closed_at <= v_cutoff;
  get diagnostics v_reply_texts_deleted = row_count;

  update network.replies r
  set text_deleted_at = p_now
  from network.blockers b
  where b.id = r.blocker_id
    and b.closed_at <= v_cutoff
    and r.text_deleted_at is null;

  delete from network.call_offer_details d
  using network.call_offers o, network.blockers b
  where o.id = d.call_offer_id
    and b.id = o.blocker_id
    and b.closed_at <= v_cutoff;
  get diagnostics v_call_offer_details_deleted = row_count;

  update network.call_offers o
  set details_deleted_at = p_now
  from network.blockers b
  where b.id = o.blocker_id
    and b.closed_at <= v_cutoff
    and o.details_deleted_at is null;

  return jsonb_build_object(
    'reply_texts_deleted', v_reply_texts_deleted,
    'call_offer_details_deleted', v_call_offer_details_deleted
  );
end
$$;

comment on function network.delete_expired_help_texts(timestamptz, integer) is
  'The daily clean-up. Deletes the text of every reply, and the details of every call offer, whose '
  'blocker closed p_days_after_close (30) or more days before p_now, and stamps text_deleted_at / '
  'details_deleted_at on the facts that stay. Returns {"reply_texts_deleted": n, '
  '"call_offer_details_deleted": n}. Safe to run any number of times. For the clean-up job only '
  '(service_role).';

revoke all on function network.delete_expired_help_texts(timestamptz, integer) from public;
grant execute on function network.delete_expired_help_texts(timestamptz, integer) to service_role;
