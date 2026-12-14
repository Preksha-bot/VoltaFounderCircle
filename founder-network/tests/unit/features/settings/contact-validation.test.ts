/**
 * Tests for turning a refused contact detail into an error a founder can act on (spec 04 M6;
 * spec 07 A2.4; CONTRACTS, section 5, settings): our own schema's refusals, and the database's
 * constraint names and row-rule refusal, all end in the same four reasons.
 */

import { describe, expect, it } from 'vitest';

import { contactFieldForReason } from '@/features/settings/contact-fields';
import {
  contactDetailsErrorFromDatabase,
  parseContactDetailsInput,
} from '@/features/settings/contact-validation';
import { settingsCopy } from '@/features/settings/copy';

/** An error shaped as the database driver reports a broken check constraint. */
function checkConstraintError(constraint: string): Error {
  return Object.assign(new Error(`violates check constraint "${constraint}"`), {
    code: '23514',
    constraint,
  });
}

describe('parseContactDetailsInput', () => {
  it('gives back valid details trimmed, with blank optional fields as null', () => {
    const result = parseContactDetailsInput({
      email: ' mei@brightwater.example ',
      slackMemberId: '',
      bookingUrl: ' https://cal.example/mei',
      videoUrl: null,
    });

    expect(result).toEqual({
      ok: true,
      value: {
        email: 'mei@brightwater.example',
        slackMemberId: null,
        bookingUrl: 'https://cal.example/mei',
        videoUrl: null,
      },
    });
  });

  it.each([
    ['email', { email: 'mei' }, 'email_invalid'],
    ['slackMemberId', { slackMemberId: '@mei' }, 'slack_member_id_invalid'],
    ['bookingUrl', { bookingUrl: 'cal.example' }, 'booking_url_invalid'],
    ['videoUrl', { videoUrl: 'javascript:alert(1)' }, 'video_url_invalid'],
  ] as const)('refuses a bad %s with its own reason and message', (_field, input, reason) => {
    const result = parseContactDetailsInput(input);

    expect(result).toEqual({
      ok: false,
      error: { code: 'invalid_input', reason, message: settingsCopy.contact.errors[reason] },
    });
  });

  it('reports the first field at fault in the order of the form, whatever order they were sent in', () => {
    const result = parseContactDetailsInput({
      videoUrl: 'nope',
      bookingUrl: 'nope',
      slackMemberId: 'nope',
      email: 'nope',
    });

    expect(result).toMatchObject({ ok: false, error: { reason: 'email_invalid' } });
  });

  it.each([null, undefined, 'mei@brightwater.example', 42, ['https://cal.example']])(
    'refuses %j, which is not contact details at all, with the general message',
    (input) => {
      const result = parseContactDetailsInput(input);

      expect(result).toEqual({
        ok: false,
        error: {
          code: 'invalid_input',
          reason: 'invalid_input',
          message: settingsCopy.invalidInput,
        },
      });
    },
  );

  it('never puts what was typed into the message (privacy rule 6)', () => {
    const result = parseContactDetailsInput({ email: 'typed-by-the-founder' });

    expect(JSON.stringify(result)).not.toContain('typed-by-the-founder');
  });
});

describe('contactDetailsErrorFromDatabase', () => {
  it.each([
    ['network_settings_email_looks_valid', 'email_invalid'],
    ['network_settings_slack_member_id_format', 'slack_member_id_invalid'],
    ['network_settings_booking_url_is_a_web_link', 'booking_url_invalid'],
    ['network_settings_video_url_is_a_web_link', 'video_url_invalid'],
  ] as const)('translates the constraint %s into %s', (constraint, reason) => {
    expect(contactDetailsErrorFromDatabase(checkConstraintError(constraint))).toEqual({
      code: 'invalid_input',
      reason,
      message: settingsCopy.contact.errors[reason],
    });
  });

  it('translates a refused row rule (42501) into the email reason: the address cannot be emptied', () => {
    const refused = Object.assign(new Error('new row violates row-level security policy'), {
      code: '42501',
    });

    expect(contactDetailsErrorFromDatabase(refused)).toMatchObject({
      code: 'invalid_input',
      reason: 'email_invalid',
    });
  });

  it.each([
    ['a constraint of another table', checkConstraintError('blockers_headline_length')],
    ['an error that is not from a database rule', new Error('connection lost')],
    ['nothing', undefined],
    ['text', 'network_settings_email_looks_valid'],
  ])('leaves %s alone, for the caller to rethrow', (_case, error) => {
    expect(contactDetailsErrorFromDatabase(error)).toBeUndefined();
  });
});

describe('contactFieldForReason', () => {
  it.each([
    ['email_invalid', 'email'],
    ['slack_member_id_invalid', 'slackMemberId'],
    ['booking_url_invalid', 'bookingUrl'],
    ['video_url_invalid', 'videoUrl'],
  ])('finds the field the reason %s is about', (reason, field) => {
    expect(contactFieldForReason(reason)).toBe(field);
  });

  it.each(['network_off', 'request_failed', 'invalid_input', ''])(
    'finds no field for %j, which is not about one field',
    (reason) => {
      expect(contactFieldForReason(reason)).toBeUndefined();
    },
  );
});
