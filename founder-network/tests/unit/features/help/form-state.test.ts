/**
 * Tests for what the help forms work out in the browser: the contact details a helper changed
 * (spec 04 M6), which of them an answer shares (the owner's change of 11 Dec), and the field a
 * refusal is shown under.
 */

import { describe, expect, it } from 'vitest';

import {
  contactChange,
  contactShare,
  fieldError,
  formError,
  helpFormFieldForReason,
  toContactFormValues,
} from '@/features/help/form-state';

const SAVED = {
  email: 'mei@lumen.example',
  slackMemberId: 'U1H63D8SZ',
  bookingUrl: 'https://book.example/mei',
  videoUrl: null,
};

describe('contactChange', () => {
  it('sends nothing when the helper changed nothing', () => {
    expect(contactChange(SAVED, toContactFormValues(SAVED))).toBeNull();
    expect(
      contactChange(SAVED, { email: ' mei@lumen.example ', slackMemberId: 'U1H63D8SZ ' }),
    ).toBeNull();
  });

  it('sends only the field that was changed', () => {
    expect(
      contactChange(SAVED, { email: 'mei@other.example', slackMemberId: 'U1H63D8SZ' }),
    ).toEqual({ email: 'mei@other.example' });
    expect(contactChange(SAVED, { email: 'mei@lumen.example', slackMemberId: 'W0NEW1D' })).toEqual({
      slackMemberId: 'W0NEW1D',
    });
  });

  it('no longer clears the Slack member ID in Settings when its box is emptied (11 Dec)', () => {
    expect(contactChange(SAVED, { email: 'mei@lumen.example', slackMemberId: '  ' })).toBeNull();
    expect(contactChange(SAVED, { email: 'new@lumen.example', slackMemberId: '' })).toEqual({
      email: 'new@lumen.example',
    });
  });

  it('does not treat an emptied email box as a change to Settings (11 Dec)', () => {
    expect(contactChange(SAVED, { email: '   ', slackMemberId: 'U1H63D8SZ' })).toBeNull();
    expect(contactChange(SAVED, { email: '', slackMemberId: 'W0NEW1D' })).toEqual({
      slackMemberId: 'W0NEW1D',
    });
  });

  it('never sends an empty email address or a cleared Slack member ID, whatever is emptied', () => {
    expect(contactChange(SAVED, { email: '', slackMemberId: '' })).toBeNull();
  });

  it('treats a founder with no Slack member ID and an empty box as unchanged', () => {
    const saved = { ...SAVED, slackMemberId: null };

    expect(contactChange(saved, toContactFormValues(saved))).toBeNull();
  });

  it('never touches the booking or the video link in Settings', () => {
    const change = contactChange(SAVED, { email: 'new@lumen.example', slackMemberId: 'W0NEW1D' });

    expect(Object.keys(change ?? {}).sort()).toEqual(['email', 'slackMemberId']);
  });
});

describe('contactShare', () => {
  it('shares both details when both boxes hold text', () => {
    expect(contactShare(toContactFormValues(SAVED), true)).toEqual({
      email: true,
      slackMemberId: true,
    });
  });

  it('does not share the email address when its box is empty', () => {
    expect(contactShare({ email: '  ', slackMemberId: 'U1H63D8SZ' }, true)).toEqual({
      email: false,
      slackMemberId: true,
    });
  });

  it('does not share Slack when its box is empty', () => {
    expect(contactShare({ email: 'mei@lumen.example', slackMemberId: '' }, true)).toEqual({
      email: true,
      slackMemberId: false,
    });
  });

  it('shares nothing when both boxes are empty', () => {
    expect(contactShare({ email: '', slackMemberId: ' ' }, true)).toEqual({
      email: false,
      slackMemberId: false,
    });
  });

  it('shares a newly typed detail, which is also the change saved to Settings', () => {
    const values = { email: 'new@lumen.example', slackMemberId: 'W0NEW1D' };

    expect(contactShare(values, true)).toEqual({ email: true, slackMemberId: true });
    expect(contactChange(SAVED, values)).toEqual(values);
  });

  it('never shares a member ID held in Settings when no workspace ID is set: there is no box', () => {
    expect(contactShare(toContactFormValues(SAVED), false)).toEqual({
      email: true,
      slackMemberId: false,
    });
  });
});

describe('helpFormFieldForReason', () => {
  it.each([
    ['reply_empty', 'text'],
    ['reply_too_long', 'text'],
    ['booking_url_invalid', 'booking'],
    ['call_needs_a_way_to_book', 'times'],
    ['call_time_date_invalid', 'times'],
    ['call_time_date_past', 'times'],
    ['call_time_date_too_far', 'times'],
    ['call_time_off_grid', 'times'],
    ['call_time_ends_before_it_starts', 'times'],
    ['call_times_need_contact', 'times'],
    ['email_invalid', 'email'],
    ['slack_member_id_invalid', 'slackMemberId'],
  ])('shows %s under the %s field', (reason, field) => {
    expect(helpFormFieldForReason(reason)).toBe(field);
  });

  it('shows every other refusal for the whole form', () => {
    for (const reason of ['already_replied', 'blocker_not_open_for_help', 'network_off']) {
      expect(helpFormFieldForReason(reason)).toBeUndefined();
    }
  });
});

describe('fieldError and formError', () => {
  const aboutTheText = {
    code: 'invalid_input',
    reason: 'reply_too_long',
    message: 'Your reply is too long.',
  } as const;
  const aboutTheForm = {
    code: 'conflict',
    reason: 'already_replied',
    message: 'You have already replied.',
  } as const;

  it('shows a refusal about a field under that field only', () => {
    expect(fieldError(aboutTheText, 'text')).toBe('Your reply is too long.');
    expect(fieldError(aboutTheText, 'email')).toBeUndefined();
    expect(formError(aboutTheText)).toBeNull();
  });

  it('shows any other refusal once, for the whole form', () => {
    expect(formError(aboutTheForm)).toBe('You have already replied.');
    expect(fieldError(aboutTheForm, 'text')).toBeUndefined();
  });

  it('shows nothing when the last send was not refused', () => {
    expect(fieldError(null, 'text')).toBeUndefined();
    expect(formError(null)).toBeNull();
  });
});
