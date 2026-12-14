/**
 * Tests for the order of the topic list behind "Change" (spec 02 A3.4; D1, D2, D7).
 */

import { describe, expect, it } from 'vitest';

import { groupTopicsByBroad, isSomethingElse } from '@/features/topics/topic-groups';
import type { Topic } from '@/features/topics/types';

function topic(overrides: Partial<Topic> & Pick<Topic, 'id' | 'broadName'>): Topic {
  return {
    specificName: `Topic ${overrides.id}`,
    example: null,
    isActive: true,
    isCatchAll: false,
    isListed: true,
    origin: 'starting_list',
    addedOn: '2026-09-01',
    ...overrides,
  };
}

describe('groupTopicsByBroad', () => {
  it('keeps the starting broad topics in the order of the list', () => {
    const groups = groupTopicsByBroad([
      topic({ id: 'first-customer', broadName: 'Sales' }),
      topic({ id: 'b2b-enterprise', broadName: 'Sales' }),
      topic({ id: 'hiring', broadName: 'Talent and team' }),
      topic({ id: 'grants', broadName: 'Funding and fundraising' }),
    ]);

    expect(groups.map((group) => group.broadName)).toEqual([
      'Sales',
      'Talent and team',
      'Funding and fundraising',
    ]);
    expect(groups[0]?.topics.map((each) => each.id)).toEqual(['first-customer', 'b2b-enterprise']);
  });

  it('puts "Something else" last, wherever it sits in the list', () => {
    const groups = groupTopicsByBroad([
      topic({ id: 'other', broadName: 'Something else', isCatchAll: true }),
      topic({ id: 'first-customer', broadName: 'Sales' }),
      topic({ id: 'ip', broadName: 'Legal and IP', origin: 'added' }),
    ]);

    expect(groups.map((group) => group.broadName)).toEqual([
      'Sales',
      'Legal and IP',
      'Something else',
    ]);
    expect(groups.map((group) => group.isCatchAll)).toEqual([false, false, true]);
  });

  it('puts a broad topic added later after every starting one', () => {
    const groups = groupTopicsByBroad([
      topic({ id: 'ip', broadName: 'Legal and IP', origin: 'added' }),
      topic({ id: 'first-customer', broadName: 'Sales' }),
      topic({ id: 'hiring', broadName: 'Talent and team' }),
    ]);

    expect(groups.map((group) => group.broadName)).toEqual([
      'Sales',
      'Talent and team',
      'Legal and IP',
    ]);
  });

  it('keeps a specific topic added later inside its starting broad topic, after the others', () => {
    const groups = groupTopicsByBroad([
      topic({ id: 'first-customer', broadName: 'Sales' }),
      topic({ id: 'hiring', broadName: 'Talent and team' }),
      topic({ id: 'channel-sales', broadName: 'Sales', origin: 'added' }),
    ]);

    expect(groups.map((group) => group.broadName)).toEqual(['Sales', 'Talent and team']);
    expect(groups[0]?.topics.map((each) => each.id)).toEqual(['first-customer', 'channel-sales']);
  });

  it('treats broad names that differ only in capitals and spacing as one group', () => {
    const groups = groupTopicsByBroad([
      topic({ id: 'first-customer', broadName: 'Sales' }),
      topic({ id: 'channel-sales', broadName: ' SALES ', origin: 'added' }),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0]?.broadName).toBe('Sales');
  });

  it('gives no groups for an empty list', () => {
    expect(groupTopicsByBroad([])).toEqual([]);
  });
});

describe('isSomethingElse', () => {
  it('is true for the catch-all topic only', () => {
    expect(
      isSomethingElse(topic({ id: 'other', broadName: 'Something else', isCatchAll: true })),
    ).toBe(true);
    expect(isSomethingElse(topic({ id: 'hiring', broadName: 'Talent and team' }))).toBe(false);
  });
});
