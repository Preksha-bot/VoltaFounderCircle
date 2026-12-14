/**
 * Tests for the board's input schemas: the two writes refuse a wrong shape, the reads tidy what
 * they are given and never refuse (CONTRACTS section 0, rule 4).
 */

import { describe, expect, it } from 'vitest';

import {
  bestAnswersInputSchema,
  MAX_SEARCH_WORDS_LENGTH,
  removeBeenThereInputSchema,
  searchSharedAnswersInputSchema,
  sharedBlockersForJobInputSchema,
  tapBeenThereInputSchema,
} from '@/features/board/schemas';

const BLOCKER_ID = '0b9f6d2e-5f0a-4c55-9d4e-3a1f2b7c8d90';
const OTHER_BLOCKER_ID = '7c1e4a55-2b3d-4f60-8a9b-0c1d2e3f4a5b';

describe('tapBeenThereInputSchema', () => {
  it('accepts a blocker id', () => {
    expect(tapBeenThereInputSchema.safeParse({ blockerId: BLOCKER_ID }).success).toBe(true);
  });

  it('refuses anything that is not a uuid', () => {
    expect(tapBeenThereInputSchema.safeParse({ blockerId: 'first-customer' }).success).toBe(false);
    expect(tapBeenThereInputSchema.safeParse({ blockerId: 42 }).success).toBe(false);
    expect(tapBeenThereInputSchema.safeParse({}).success).toBe(false);
  });
});

describe('removeBeenThereInputSchema', () => {
  it('accepts a topic id', () => {
    expect(removeBeenThereInputSchema.safeParse({ topicId: 'b2b-enterprise' }).success).toBe(true);
  });

  it('refuses anything that is not a topic id', () => {
    expect(removeBeenThereInputSchema.safeParse({ topicId: 'Not A Slug' }).success).toBe(false);
    expect(
      removeBeenThereInputSchema.safeParse({ topicId: BLOCKER_ID.toUpperCase() }).success,
    ).toBe(false);
    expect(removeBeenThereInputSchema.safeParse({}).success).toBe(false);
  });
});

describe('searchSharedAnswersInputSchema', () => {
  it('trims the words and joins runs of spaces, tabs and line breaks', () => {
    const parsed = searchSharedAnswersInputSchema.parse({
      query: '  procurement \t\n freeze  ',
      topicId: null,
    });

    expect(parsed.query).toBe('procurement freeze');
  });

  it('reads blank words as no words', () => {
    expect(searchSharedAnswersInputSchema.parse({ query: ' \t ', topicId: null }).query).toBeNull();
    expect(searchSharedAnswersInputSchema.parse({ query: '', topicId: null }).query).toBeNull();
    expect(searchSharedAnswersInputSchema.parse({ query: null, topicId: null }).query).toBeNull();
  });

  it('cuts a very long search to the limit and does not refuse it', () => {
    const parsed = searchSharedAnswersInputSchema.parse({
      query: 'word '.repeat(200),
      topicId: null,
    });

    expect(parsed.query?.length).toBeLessThanOrEqual(MAX_SEARCH_WORDS_LENGTH);
    expect(parsed.query?.endsWith(' ')).toBe(false);
  });

  it('keeps a topic id that has the shape of one', () => {
    expect(searchSharedAnswersInputSchema.parse({ query: null, topicId: 'hiring' }).topicId).toBe(
      'hiring',
    );
  });

  it('drops free text given as a topic id', () => {
    const parsed = searchSharedAnswersInputSchema.parse({
      query: null,
      topicId: "Sales'; drop table network.topics; --",
    });

    expect(parsed.topicId).toBeNull();
  });
});

describe('bestAnswersInputSchema', () => {
  it('keeps each topic id once, in the order given, and drops other shapes', () => {
    const parsed = bestAnswersInputSchema.parse({
      topicIds: ['hiring', 'Not A Slug', 'grants', 'hiring', ''],
    });

    expect(parsed.topicIds).toEqual(['hiring', 'grants']);
  });
});

describe('sharedBlockersForJobInputSchema', () => {
  it('keeps each blocker id once, in the order given, and drops what is not a uuid', () => {
    const parsed = sharedBlockersForJobInputSchema.parse({
      blockerIds: [OTHER_BLOCKER_ID, 'hiring', BLOCKER_ID, OTHER_BLOCKER_ID],
    });

    expect(parsed.blockerIds).toEqual([OTHER_BLOCKER_ID, BLOCKER_ID]);
  });

  it('reads one blocker given in capitals and in lower case as one', () => {
    const parsed = sharedBlockersForJobInputSchema.parse({
      blockerIds: [BLOCKER_ID.toUpperCase(), BLOCKER_ID],
    });

    expect(parsed.blockerIds).toEqual([BLOCKER_ID]);
  });
});
