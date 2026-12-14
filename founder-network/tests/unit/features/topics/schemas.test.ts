/**
 * Tests for the shape and naming limits of a proposed new topic (D2) and of a topic id.
 */

import { describe, expect, it } from 'vitest';

import { MAX_TOPIC_EXAMPLE_LENGTH, MAX_TOPIC_NAME_LENGTH } from '@/lib/limits';

import { newTopicProposalSchema, topicIdSchema } from '@/features/topics/schemas';

describe('newTopicProposalSchema', () => {
  it('accepts a new specific topic with its broad topic and example', () => {
    const parsed = newTopicProposalSchema.parse({
      broadName: 'Talent and team',
      specificName: 'HR, payroll and benefits',
      example: 'Choosing and running payroll and benefits',
    });

    expect(parsed).toEqual({
      broadName: 'Talent and team',
      specificName: 'HR, payroll and benefits',
      example: 'Choosing and running payroll and benefits',
    });
  });

  it('tidies the names the way the database will: trimmed, inner spaces collapsed', () => {
    const parsed = newTopicProposalSchema.parse({
      broadName: '  Talent   and team ',
      specificName: 'HR,\tpayroll  and benefits',
      example: '  Choosing  payroll ',
    });

    expect(parsed).toEqual({
      broadName: 'Talent and team',
      specificName: 'HR, payroll and benefits',
      example: 'Choosing payroll',
    });
  });

  it.each([undefined, null, '', '   '])('gives a null example for %j', (example) => {
    const parsed = newTopicProposalSchema.parse({
      broadName: 'Sales',
      specificName: 'Channel sales',
      example,
    });

    expect(parsed.example).toBeNull();
  });

  it('gives a null example when the key is left out', () => {
    const parsed = newTopicProposalSchema.parse({ broadName: 'Sales', specificName: 'Channels' });

    expect(parsed).toEqual({ broadName: 'Sales', specificName: 'Channels', example: null });
  });

  it('accepts names and an example exactly at the limits', () => {
    const result = newTopicProposalSchema.safeParse({
      broadName: 'b'.repeat(MAX_TOPIC_NAME_LENGTH),
      specificName: 's'.repeat(MAX_TOPIC_NAME_LENGTH),
      example: 'e'.repeat(MAX_TOPIC_EXAMPLE_LENGTH),
    });

    expect(result.success).toBe(true);
  });

  it.each([
    ['a blank broad name', { broadName: '   ', specificName: 'Channel sales' }],
    ['a blank specific name', { broadName: 'Sales', specificName: '' }],
    ['a missing specific name', { broadName: 'Sales' }],
    [
      'a broad name over the limit',
      { broadName: 'b'.repeat(MAX_TOPIC_NAME_LENGTH + 1), specificName: 'Channel sales' },
    ],
    [
      'a specific name over the limit',
      { broadName: 'Sales', specificName: 's'.repeat(MAX_TOPIC_NAME_LENGTH + 1) },
    ],
    [
      'an example over the limit',
      {
        broadName: 'Sales',
        specificName: 'Channel sales',
        example: 'e'.repeat(MAX_TOPIC_EXAMPLE_LENGTH + 1),
      },
    ],
    ['a name that is not text', { broadName: 7, specificName: 'Channel sales' }],
  ])('refuses %s', (_case, input) => {
    expect(newTopicProposalSchema.safeParse(input).success).toBe(false);
  });
});

describe('topicIdSchema', () => {
  it.each(['first-customer', 'b2b-enterprise', 'other', 'hr-payroll-and-benefits-2'])(
    'accepts the slug %j',
    (id) => {
      expect(topicIdSchema.safeParse(id).success).toBe(true);
    },
  );

  it.each(['', 'First Customer', 'first_customer', '-first', 'first--customer', 'a'.repeat(65)])(
    'refuses %j',
    (id) => {
      expect(topicIdSchema.safeParse(id).success).toBe(false);
    },
  );
});
