/**
 * Tests for how a database refusal becomes the help feature's own failure (CONTRACTS section 5,
 * help: "Database tokens"; `docs/database.md`, section 9; Laura 20 Nov, L2).
 *
 * The errors here are shaped as the database driver throws them: a trigger's word with SQLSTATE
 * `P0001`, a broken constraint with its name, and `42501` for a refused row rule.
 */

import { describe, expect, it } from 'vitest';

import { helpErrorMessages } from '@/features/help/copy';
import { helpError, helpErrorFromDatabase } from '@/features/help/errors';

function raised(word: string): unknown {
  return { code: 'P0001', message: word };
}

function brokenUnique(constraint: string): unknown {
  return { code: '23505', constraint };
}

function brokenCheck(constraint: string): unknown {
  return { code: '23514', constraint };
}

describe('helpError', () => {
  it('reports each reason with its kind and the sentence from the wording file', () => {
    expect(helpError('already_replied')).toEqual({
      code: 'conflict',
      reason: 'already_replied',
      message: helpErrorMessages.already_replied,
    });
    expect(helpError('staff_only').code).toBe('not_allowed');
    expect(helpError('blocker_not_found').code).toBe('not_found');
    expect(helpError('reply_too_long').code).toBe('invalid_input');
  });

  it.each([
    'call_time_date_invalid',
    'call_time_date_past',
    'call_time_date_too_far',
    'call_time_off_grid',
    'call_time_ends_before_it_starts',
  ] as const)('reports the refused time %s as invalid input, with its own sentence', (reason) => {
    expect(helpError(reason)).toEqual({
      code: 'invalid_input',
      reason,
      message: helpErrorMessages[reason],
    });
  });
  it('reports offered times with no contact shared as invalid input (11 Dec)', () => {
    expect(helpError('call_times_need_contact')).toEqual({
      code: 'invalid_input',
      reason: 'call_times_need_contact',
      message: helpErrorMessages.call_times_need_contact,
    });
  });

  it('reports "Talk more" on a reply that shares no contact details as a conflict (11 Dec)', () => {
    expect(helpError('reply_has_no_contact')).toEqual({
      code: 'conflict',
      reason: 'reply_has_no_contact',
      message: helpErrorMessages.reply_has_no_contact,
    });
  });
});

describe('helpErrorFromDatabase', () => {
  it.each([
    ['blocker_not_open_for_help', 'not_found', 'blocker_not_open_for_help'],
    ['cannot_help_own_company', 'conflict', 'cannot_help_own_company'],
    ['helper_contact_details_missing', 'conflict', 'helper_contact_details_missing'],
    ['help_text_closed', 'conflict', 'help_text_closed'],
  ] as const)('reports the trigger word %s as %s / %s', (word, code, reason) => {
    expect(helpErrorFromDatabase(raised(word))).toMatchObject({ code, reason });
  });

  it('reports a second reply and a second call offer on one blocker as a conflict (G1)', () => {
    expect(helpErrorFromDatabase(brokenUnique('replies_one_per_helper_per_blocker'))).toMatchObject(
      { code: 'conflict', reason: 'already_replied' },
    );
    expect(
      helpErrorFromDatabase(brokenUnique('call_offers_one_per_helper_per_blocker')),
    ).toMatchObject({ code: 'conflict', reason: 'already_offered_call' });
  });

  it.each([
    'call_offer_details_has_a_way_to_book',
    'call_offer_details_typed_times_are_not_blank',
    'call_offer_details_typed_times_are_few_and_short',
  ])('reports %s as a call offer with no way to book (G8)', (constraint) => {
    expect(helpErrorFromDatabase(brokenCheck(constraint))).toMatchObject({
      code: 'invalid_input',
      reason: 'call_needs_a_way_to_book',
    });
  });

  it('reports a booking link that is not a web link', () => {
    expect(
      helpErrorFromDatabase(brokenCheck('call_offer_details_booking_url_is_a_web_link')),
    ).toMatchObject({ code: 'invalid_input', reason: 'booking_url_invalid' });
  });

  it('leaves the video link and optional-line checks, which a new offer cannot break, to rise', () => {
    expect(
      helpErrorFromDatabase(brokenCheck('call_offer_details_video_url_is_a_web_link')),
    ).toBeUndefined();
    expect(helpErrorFromDatabase(brokenCheck('call_offer_details_note_length'))).toBeUndefined();
  });

  it('reports an answer to "Did you and … talk?" before any booking tap as a conflict (G9)', () => {
    expect(
      helpErrorFromDatabase(brokenCheck('call_offers_answer_needs_a_booking_tap')),
    ).toMatchObject({ code: 'conflict', reason: 'booking_tap_needed' });
  });

  it("reports the database's own length check on a reply as too long (L2; B8)", () => {
    expect(helpErrorFromDatabase(brokenCheck('reply_texts_text_length'))).toMatchObject({
      code: 'invalid_input',
      reason: 'reply_too_long',
    });
  });

  it('no longer knows the two checks that went with the cipher (L2)', () => {
    expect(helpErrorFromDatabase(brokenCheck('reply_texts_text_is_encrypted'))).toBeUndefined();
    expect(
      helpErrorFromDatabase(brokenCheck('call_offer_details_note_is_encrypted')),
    ).toBeUndefined();
  });

  it('reports a refused row rule (42501) as not allowed', () => {
    expect(helpErrorFromDatabase({ code: '42501', message: 'permission denied' })).toMatchObject({
      code: 'not_allowed',
      reason: 'not_allowed',
    });
  });

  it.each([
    'reply_must_start_untapped',
    'call_offer_must_start_untapped',
    'reply_is_locked',
    'call_offer_is_locked',
  ])('leaves %s, which only a bug can cause, to rise', (word) => {
    expect(helpErrorFromDatabase(raised(word))).toBeUndefined();
  });

  it('leaves anything that is not a database rule to rise', () => {
    expect(helpErrorFromDatabase(new Error('connection lost'))).toBeUndefined();
    expect(helpErrorFromDatabase(null)).toBeUndefined();
    expect(helpErrorFromDatabase('blocker_not_open_for_help')).toBeUndefined();
  });

  it('never puts the database’s own wording in the sentence a founder is shown', () => {
    const refused = helpErrorFromDatabase({ code: '42501', message: 'new row violates policy x' });

    expect(refused?.message).toBe(helpErrorMessages.not_allowed);
  });
});
