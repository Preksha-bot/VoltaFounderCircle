/**
 * Tests for the settings feature's input schemas: the limits and shapes of the contact details
 * (spec 04 M6; spec 07 A2.4; `network_settings_…` constraints), the five switch names (spec 01
 * E-3), and what the Server Action's own schema does and does not check.
 */

import { describe, expect, it } from 'vitest';

import { MAX_WEB_LINK_LENGTH } from '@/lib/limits';

import {
  MAX_CONTACT_FORM_FIELD_LENGTH,
  MAX_EMAIL_LENGTH,
  MAX_SLACK_MEMBER_ID_LENGTH,
} from '@/features/settings/contact-fields';
import {
  contactDetailsFormSchema,
  digestPreferencesInputSchema,
  personIdSchema,
  setDigestSwitchInputSchema,
  setDirectoryListingInputSchema,
  stopDigestInputSchema,
  updateContactDetailsInputSchema,
} from '@/features/settings/schemas';

/** A link of exactly `length` characters. */
function linkOfLength(length: number): string {
  const start = 'https://cal.example/';
  return start + 'm'.repeat(length - start.length);
}

/** An email address of exactly `length` characters. */
function emailOfLength(length: number): string {
  const end = '@b.example';
  return 'm'.repeat(length - end.length) + end;
}

describe('setDigestSwitchInputSchema', () => {
  it.each(['digest', 'replies_part', 'asks_part', 'thanks_part', 'status_part'])(
    'accepts the switch "%s"',
    (name) => {
      expect(setDigestSwitchInputSchema.safeParse({ name, isOn: false }).success).toBe(true);
    },
  );

  it.each([
    ['an unknown switch', { name: 'everything', isOn: true }],
    ['a column name', { name: 'is_digest_on', isOn: true }],
    ['a missing position', { name: 'digest' }],
    ['a position given as text', { name: 'digest', isOn: 'true' }],
  ])('refuses %s', (_case, input) => {
    expect(setDigestSwitchInputSchema.safeParse(input).success).toBe(false);
  });
});

describe('setDirectoryListingInputSchema', () => {
  it('accepts on and off, and nothing else', () => {
    expect(setDirectoryListingInputSchema.safeParse({ isListed: true }).success).toBe(true);
    expect(setDirectoryListingInputSchema.safeParse({ isListed: false }).success).toBe(true);
    expect(setDirectoryListingInputSchema.safeParse({ isListed: 1 }).success).toBe(false);
    expect(setDirectoryListingInputSchema.safeParse({}).success).toBe(false);
  });
});

describe('updateContactDetailsInputSchema', () => {
  it('accepts the four details and gives them back trimmed', () => {
    const parsed = updateContactDetailsInputSchema.parse({
      email: ' mei@brightwater.example ',
      slackMemberId: ' U1H63D8SZ ',
      bookingUrl: ' https://cal.example/mei ',
      videoUrl: ' http://video.example/mei ',
    });

    expect(parsed).toEqual({
      email: 'mei@brightwater.example',
      slackMemberId: 'U1H63D8SZ',
      bookingUrl: 'https://cal.example/mei',
      videoUrl: 'http://video.example/mei',
    });
  });

  it('leaves out what was left out, so those fields stay as they are', () => {
    expect(updateContactDetailsInputSchema.parse({})).toEqual({});
    expect(
      updateContactDetailsInputSchema.parse({ videoUrl: 'https://video.example/mei' }),
    ).toEqual({
      videoUrl: 'https://video.example/mei',
    });
  });

  it.each([null, '', '   ', '\n\t'])('turns an optional field sent as %j into null', (blank) => {
    const parsed = updateContactDetailsInputSchema.parse({
      slackMemberId: blank,
      bookingUrl: blank,
      videoUrl: blank,
    });

    expect(parsed).toEqual({ slackMemberId: null, bookingUrl: null, videoUrl: null });
  });

  it.each([null, '', '   '])(
    'refuses an email address sent as %j: it cannot be cleared',
    (blank) => {
      expect(updateContactDetailsInputSchema.safeParse({ email: blank }).success).toBe(false);
    },
  );

  it('accepts an email address at the longest length and refuses one character more', () => {
    const atLimit = updateContactDetailsInputSchema.safeParse({
      email: emailOfLength(MAX_EMAIL_LENGTH),
    });
    const overLimit = updateContactDetailsInputSchema.safeParse({
      email: emailOfLength(MAX_EMAIL_LENGTH + 1),
    });

    expect(atLimit.success).toBe(true);
    expect(overLimit.success).toBe(false);
  });

  it.each(['a@b', 'mei.tanaka+network@brightwater.example', "o'neil@lichen-ledger.example"])(
    'accepts the email address %s',
    (email) => {
      expect(updateContactDetailsInputSchema.safeParse({ email }).success).toBe(true);
    },
  );

  it.each(['mei', '@brightwater.example', 'mei@', 'mei@@brightwater.example', 'mei @b.example'])(
    'refuses the email address %j',
    (email) => {
      expect(updateContactDetailsInputSchema.safeParse({ email }).success).toBe(false);
    },
  );

  it.each(['U1H63D8SZ', 'W012A3CDE', 'U12345', `U${'A'.repeat(MAX_SLACK_MEMBER_ID_LENGTH - 1)}`])(
    'accepts the Slack member ID %s',
    (slackMemberId) => {
      expect(updateContactDetailsInputSchema.safeParse({ slackMemberId }).success).toBe(true);
    },
  );

  it.each([
    '@mei',
    'mei',
    'Mei Tanaka',
    'u1h63d8sz',
    'U1H6',
    'T024BE7LD',
    'U1H63-D8SZ',
    `U${'A'.repeat(MAX_SLACK_MEMBER_ID_LENGTH)}`,
  ])('refuses the Slack member ID %j: an ID, never a display name', (slackMemberId) => {
    expect(updateContactDetailsInputSchema.safeParse({ slackMemberId }).success).toBe(false);
  });

  it.each(['https://cal.example/mei', 'http://cal.example', 'https://cal.example/mei?slot=30#am'])(
    'accepts the web link %s',
    (link) => {
      expect(updateContactDetailsInputSchema.safeParse({ bookingUrl: link }).success).toBe(true);
      expect(updateContactDetailsInputSchema.safeParse({ videoUrl: link }).success).toBe(true);
    },
  );

  it.each([
    'cal.example/mei',
    'www.cal.example',
    'javascript:alert(1)',
    'data:text/html,hello',
    'mailto:mei@brightwater.example',
    'ftp://cal.example/mei',
    'HTTPS://cal.example/mei',
    'https://',
    'https://cal.example/mei tanaka',
    'see https://cal.example/mei',
  ])('refuses the link %j: http(s) only, as the database has it', (link) => {
    expect(updateContactDetailsInputSchema.safeParse({ bookingUrl: link }).success).toBe(false);
    expect(updateContactDetailsInputSchema.safeParse({ videoUrl: link }).success).toBe(false);
  });

  it.each([
    ['NUL, which the database cannot store', '\u0000'],
    ['a bell', '\u0007'],
    ['DEL', '\u007f'],
    ['a control character above ASCII', '\u0085'],
  ])('refuses an email address or a link that carries %s', (_case, character) => {
    const email = `mei${character}tanaka@brightwater.example`;
    const link = `https://cal.example/mei${character}30min`;

    expect(updateContactDetailsInputSchema.safeParse({ email }).success).toBe(false);
    expect(updateContactDetailsInputSchema.safeParse({ bookingUrl: link }).success).toBe(false);
    expect(updateContactDetailsInputSchema.safeParse({ videoUrl: link }).success).toBe(false);
  });

  it('accepts letters outside ASCII in an email address and a link', () => {
    const parsed = updateContactDetailsInputSchema.safeParse({
      email: 'zoë@brightwater.example',
      bookingUrl: 'https://cal.example/zoë/30min',
    });

    expect(parsed.success).toBe(true);
  });

  it('accepts a link at the longest length and refuses one character more', () => {
    const atLimit = updateContactDetailsInputSchema.safeParse({
      bookingUrl: linkOfLength(MAX_WEB_LINK_LENGTH),
    });
    const overLimit = updateContactDetailsInputSchema.safeParse({
      bookingUrl: linkOfLength(MAX_WEB_LINK_LENGTH + 1),
    });

    expect(atLimit.success).toBe(true);
    expect(overLimit.success).toBe(false);
  });

  it('has no phone number field: one that is sent is dropped (G17)', () => {
    const parsed = updateContactDetailsInputSchema.parse({ phone: '+1 902 555 0100' });

    expect(parsed).toEqual({});
  });
});

describe('contactDetailsFormSchema', () => {
  it('checks shape and size only: a value the rules refuse still gets through to the service', () => {
    const form = { email: '', slackMemberId: '@mei', bookingUrl: 'cal.example', videoUrl: '' };

    expect(contactDetailsFormSchema.parse(form)).toEqual(form);
  });

  it('accepts a field at its longest and refuses one character more', () => {
    const atLimit = contactDetailsFormSchema.safeParse({
      videoUrl: 'm'.repeat(MAX_CONTACT_FORM_FIELD_LENGTH),
    });
    const overLimit = contactDetailsFormSchema.safeParse({
      videoUrl: 'm'.repeat(MAX_CONTACT_FORM_FIELD_LENGTH + 1),
    });

    expect(atLimit.success).toBe(true);
    expect(overLimit.success).toBe(false);
  });

  it.each([
    ['a number', { bookingUrl: 42 }],
    ['a list', { email: ['mei@brightwater.example'] }],
    ['an email address cleared with null', { email: null }],
    ['something that is not an object', 'mei@brightwater.example'],
  ])('refuses %s', (_case, input) => {
    expect(contactDetailsFormSchema.safeParse(input).success).toBe(false);
  });
});

describe('personIdSchema', () => {
  it.each([
    ['a random (version 4) id', '3f2b8c1e-9d4a-4e6b-8f1a-2c3d4e5f6a7b'],
    ['an id with no version digit, as a seed may hold', '00000000-0000-0000-0000-000000000042'],
    ['an id in capitals', '3F2B8C1E-9D4A-4E6B-8F1A-2C3D4E5F6A7B'],
  ])('accepts %s', (_case, personId) => {
    expect(personIdSchema.safeParse(personId).success).toBe(true);
  });

  it.each(['', 'not-a-person', '42', '3f2b8c1e-9d4a-4e6b-8f1a'])('refuses %j', (personId) => {
    expect(personIdSchema.safeParse(personId).success).toBe(false);
  });
});

describe('stopDigestInputSchema and digestPreferencesInputSchema', () => {
  it('takes the person a verified stop link names, and nothing that is not a sign-in id', () => {
    const personId = '3f2b8c1e-9d4a-4e6b-8f1a-2c3d4e5f6a7b';

    expect(stopDigestInputSchema.parse({ personId })).toEqual({ personId });
    expect(stopDigestInputSchema.safeParse({ personId: 'everyone' }).success).toBe(false);
    expect(stopDigestInputSchema.safeParse({}).success).toBe(false);
  });

  it('takes a list of ids as text, and refuses anything that is not a list of text', () => {
    expect(digestPreferencesInputSchema.parse({ personIds: ['a', 'b'] })).toEqual({
      personIds: ['a', 'b'],
    });
    expect(digestPreferencesInputSchema.safeParse({ personIds: 'a' }).success).toBe(false);
    expect(digestPreferencesInputSchema.safeParse({ personIds: [42] }).success).toBe(false);
  });
});
