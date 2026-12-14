-- =============================================================================================
-- 0014  A call offer's times are picked, not typed, and one is enough
--
-- The product owner's change of 27 Nov to the call-offer form ("Offer a short call"):
--   * the helper PICKS up to three times (a date or a day of the week, with a span of time on
--     the half hour); nothing is typed. The app checks each time and saves it as the label the
--     asker is shown, such as 'Tue 1 Dec, 10:00–11:00 am' or 'Mondays, 2:00–3:30 pm', in
--     network.call_offer_details.typed_times, as before (G8: shown as given, no time zone);
--   * ONE time is enough: two are no longer required;
--   * an offer may carry a booking link AND times (it used to be one or the other, spec 04 G15);
--   * the form no longer asks for a video link or an optional line. New offers save null in
--     video_url and note. Both columns stay, with their checks, for the offers made before.
--
-- Migration 0008 is not edited: a database that has it applied keeps it, and this file changes
-- what it must. Only one check changes: call_offer_details_has_a_way_to_book now needs a
-- booking link or at least one time, where it needed two. The other checks stand as they are:
-- at most three times and 180 characters in all, none blank, links http(s) only. Every
-- existing row passes the new check, because it is looser than the old one.
--
-- Who may read and write the table is unchanged (migration 0008): the helper, the asker and
-- Volta staff read it; the helper inserts it; the clean-up deletes it.
-- =============================================================================================

alter table network.call_offer_details
  drop constraint call_offer_details_has_a_way_to_book;

-- A booking link, at least one time, or both (the owner's change of 27 Nov; G8).
alter table network.call_offer_details
  add constraint call_offer_details_has_a_way_to_book
    check (booking_url is not null or cardinality(typed_times) >= 1);

comment on table network.call_offer_details is
  'What a call offer says: how to book (a booking link, up to three picked times, or both) and, '
  'for an offer made before 27 Nov, how to talk and the optional line. Readable by the helper, '
  'the asker and Volta staff ONLY (G7, L2): never the asker''s co-founders, never coaches, never '
  'another founder. Deleted on the reply text''s 30-day schedule.';
comment on column network.call_offer_details.booking_url is
  'The booking link for this offer, filled in from the helper''s settings when they have one. '
  'Null when the offer has none. May sit beside typed_times.';
comment on column network.call_offer_details.typed_times is
  'One to three times the helper picked, saved as the labels the asker is shown as buttons, such '
  'as ''Tue 1 Dec, 10:00–11:00 am'' or ''Mondays, 2:00–3:30 pm''. No time zones (G8). None is '
  'blank. Empty when the offer has only a booking link.';
comment on column network.call_offer_details.video_url is
  'The helper''s video link. No longer asked for since 27 Nov: null on newer offers, kept and '
  'shown for older ones.';
comment on column network.call_offer_details.note is
  'The optional line, as plain text (up to 200 characters). No longer asked for since 27 Nov: '
  'null on newer offers, kept and shown for older ones.';
comment on constraint call_offer_details_has_a_way_to_book on network.call_offer_details is
  'A booking link, at least one typed time, or both (G8; changed on 27 Nov from at least two).';
