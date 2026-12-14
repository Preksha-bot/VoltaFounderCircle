/**
 * The staff feature's input schemas: what a blocker's address, a rename, a merge and an addition
 * to the main list must look like before a service acts on them (F14; ASSUMPTIONS D2, D6; Laura
 * 20 Nov, L2, L5; Laura's main list, 30 Nov).
 */

import { describe, expect, it } from 'vitest';

import {
  clearNamedFounderForBlockerInputSchema,
  closeStaffBlockerInputSchema,
  getStaffBlockerInputSchema,
  listAddedTopicInputSchema,
  listAddedTopicRequestSchema,
  mergeAddedTopicInputSchema,
  mergeAddedTopicRequestSchema,
  nameFounderForBlockerInputSchema,
  renameAddedTopicInputSchema,
  renameAddedTopicRequestSchema,
  setPilotMembershipInputSchema,
  takeDownStaffBlockerInputSchema,
} from '@/features/staff/schemas';

/**
 * Ids Postgres reads as a uuid that are not RFC version 4: what a seed or an import may hold.
 * The first has version digit 1 and the second an unassigned variant; `z.uuid()` refused both.
 */
const SEEDED_IDS = [
  '11111111-1111-1111-1111-111111111111',
  '22222222-2222-2222-2222-222222222222',
] as const;

describe('getStaffBlockerInputSchema', () => {
  it('accepts a blocker id and refuses anything else', () => {
    const id = '8f2d1c5e-3a47-4b0d-9e61-7c4a2b9d0f13';

    expect(getStaffBlockerInputSchema.safeParse({ blockerId: id }).success).toBe(true);
    expect(getStaffBlockerInputSchema.safeParse({ blockerId: 'enterprise-buyer' }).success).toBe(
      false,
    );
    expect(getStaffBlockerInputSchema.safeParse({}).success).toBe(false);
  });
});

describe('an id that is a uuid for Postgres and not a version 4 (a seeded or imported row)', () => {
  it.each(SEEDED_IDS)('is accepted wherever a blocker’s id alone is the input: %s', (blockerId) => {
    expect(getStaffBlockerInputSchema.safeParse({ blockerId }).success).toBe(true);
    expect(takeDownStaffBlockerInputSchema.safeParse({ blockerId }).success).toBe(true);
    expect(clearNamedFounderForBlockerInputSchema.safeParse({ blockerId }).success).toBe(true);
  });

  it.each(SEEDED_IDS)(
    'is accepted for a close, for a founder to ask and for the pilot list: %s',
    (id) => {
      expect(
        closeStaffBlockerInputSchema.safeParse({ blockerId: id, status: 'solved' }).success,
      ).toBe(true);
      expect(
        nameFounderForBlockerInputSchema.safeParse({ blockerId: id, helperId: id }).success,
      ).toBe(true);
      expect(
        setPilotMembershipInputSchema.safeParse({ personId: id, isOnPilot: true }).success,
      ).toBe(true);
    },
  );

  it('still refuses what is not a uuid at all, and a status that is not final', () => {
    const [id] = SEEDED_IDS;

    expect(
      takeDownStaffBlockerInputSchema.safeParse({ blockerId: 'enterprise-buyer' }).success,
    ).toBe(false);
    expect(clearNamedFounderForBlockerInputSchema.safeParse({}).success).toBe(false);
    expect(closeStaffBlockerInputSchema.safeParse({ blockerId: id, status: 'open' }).success).toBe(
      false,
    );
    expect(
      nameFounderForBlockerInputSchema.safeParse({ blockerId: id, helperId: 'sam' }).success,
    ).toBe(false);
    expect(
      setPilotMembershipInputSchema.safeParse({ personId: 'zoe', isOnPilot: true }).success,
    ).toBe(false);
  });
});

describe('renameAddedTopicInputSchema', () => {
  it('tidies both names the way the database does: trimmed, inner spaces collapsed (D2)', () => {
    const parsed = renameAddedTopicInputSchema.parse({
      topicId: 'us-expansion',
      broadName: '  Sales ',
      specificName: ' Selling   into the\tUS ',
    });

    expect(parsed).toEqual({
      topicId: 'us-expansion',
      broadName: 'Sales',
      specificName: 'Selling into the US',
    });
  });

  it.each([
    ['a name of spaces only', { broadName: 'Sales', specificName: '   ' }],
    ['an empty broad name', { broadName: '', specificName: 'Selling into the US' }],
    ['a name of 81 characters', { broadName: 'Sales', specificName: 'x'.repeat(81) }],
  ])('refuses %s', (_what, names) => {
    const result = renameAddedTopicInputSchema.safeParse({ topicId: 'us-expansion', ...names });

    expect(result.success).toBe(false);
  });

  it('accepts a name of exactly 80 characters', () => {
    const result = renameAddedTopicInputSchema.safeParse({
      topicId: 'us-expansion',
      broadName: 'Sales',
      specificName: 'x'.repeat(80),
    });

    expect(result.success).toBe(true);
  });

  it('refuses a topic id that is not a slug', () => {
    const result = renameAddedTopicInputSchema.safeParse({
      topicId: 'US Expansion!',
      broadName: 'Sales',
      specificName: 'Selling into the US',
    });

    expect(result.success).toBe(false);
  });
});

describe('mergeAddedTopicInputSchema', () => {
  it('accepts two different topic ids', () => {
    const input = { topicId: 'us-expansion', intoTopicId: 'first-customer' };

    expect(mergeAddedTopicInputSchema.parse(input)).toEqual(input);
  });

  it('refuses a topic merged into itself, and an id that is not a slug', () => {
    expect(
      mergeAddedTopicInputSchema.safeParse({ topicId: 'us-expansion', intoTopicId: 'us-expansion' })
        .success,
    ).toBe(false);
    expect(
      mergeAddedTopicInputSchema.safeParse({ topicId: 'us-expansion', intoTopicId: 'First!' })
        .success,
    ).toBe(false);
  });
});

describe('what the two topic forms’ Server Actions accept', () => {
  it('lets an empty or over-long name through to the service, which has the message for it', () => {
    const request = { topicId: 'us-expansion', broadName: '', specificName: 'x'.repeat(81) };

    expect(renameAddedTopicRequestSchema.safeParse(request).success).toBe(true);
    expect(
      mergeAddedTopicRequestSchema.safeParse({ topicId: 'us-expansion', intoTopicId: '' }).success,
    ).toBe(true);
  });

  it('refuses anything that is not short text', () => {
    expect(
      renameAddedTopicRequestSchema.safeParse({
        topicId: 'us-expansion',
        broadName: 'Sales',
        specificName: 'x'.repeat(501),
      }).success,
    ).toBe(false);
    expect(
      renameAddedTopicRequestSchema.safeParse({ topicId: 'us-expansion', broadName: 7 }).success,
    ).toBe(false);
    expect(mergeAddedTopicRequestSchema.safeParse({ topicId: 'us-expansion' }).success).toBe(false);
    expect(mergeAddedTopicRequestSchema.safeParse('us-expansion').success).toBe(false);
  });
});

describe('listAddedTopicInputSchema (30 Nov)', () => {
  it('accepts a topic id and refuses one that is not a slug', () => {
    expect(listAddedTopicInputSchema.safeParse({ topicId: 'us-expansion' }).success).toBe(true);
    expect(listAddedTopicInputSchema.safeParse({ topicId: 'Not A Slug!' }).success).toBe(false);
    expect(listAddedTopicInputSchema.safeParse({}).success).toBe(false);
  });

  it('lets its Server Action take any short text, for the service to check', () => {
    expect(listAddedTopicRequestSchema.safeParse({ topicId: 'Not A Slug!' }).success).toBe(true);
    expect(listAddedTopicRequestSchema.safeParse({ topicId: 'x'.repeat(501) }).success).toBe(false);
    expect(listAddedTopicRequestSchema.safeParse({ topicId: 7 }).success).toBe(false);
  });
});
