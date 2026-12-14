/**
 * Laura's main list as Volta's side reads it: which rows wait, and which waiting rows are new
 * topics rather than subtopics of the pile (F14; Laura's main list, 30 Nov).
 */

import { describe, expect, it } from 'vitest';

import {
  isNewTopicName,
  isWaitingTopic,
  mainListTopicNames,
  type MainListTopicFacts,
} from '@/features/topics/main-list';

/** A row of the starting list, on the main list. */
function row(broadName: string, overrides: Partial<MainListTopicFacts> = {}): MainListTopicFacts {
  return {
    broadName,
    isActive: true,
    isListed: true,
    isCatchAll: false,
    origin: 'starting_list',
    ...overrides,
  };
}

describe('isWaitingTopic', () => {
  it('says a row a person added waits while it is active and not listed', () => {
    expect(isWaitingTopic(row('Hardware', { origin: 'added', isListed: false }))).toBe(true);
  });

  it('says nothing waits once it is listed, merged away, or from the starting list', () => {
    expect(isWaitingTopic(row('Hardware', { origin: 'added' }))).toBe(false);
    expect(
      isWaitingTopic(row('Hardware', { origin: 'added', isListed: false, isActive: false })),
    ).toBe(false);
    expect(isWaitingTopic(row('Sales'))).toBe(false);
  });
});

describe('mainListTopicNames and isNewTopicName', () => {
  const names = mainListTopicNames([
    row('Sales'),
    row('Talent and team'),
    row('Something else', { isCatchAll: true }),
    row('Hardware', { origin: 'added', isListed: false }),
    row('Old topic', { isActive: false }),
  ]);

  it('takes the topics of the active, listed rows only, "Something else" aside', () => {
    expect([...names].sort()).toEqual(['sales', 'talent and team']);
  });

  it('calls a waiting row new when its topic is not a topic of the main list', () => {
    expect(isNewTopicName('Hardware', names)).toBe(true);
    expect(isNewTopicName('Something else', names)).toBe(true);
    expect(isNewTopicName('Old topic', names)).toBe(true);
  });

  it('calls a waiting row a subtopic of the pile when its topic is on the main list, whatever its capitals and spacing', () => {
    expect(isNewTopicName('Sales', names)).toBe(false);
    expect(isNewTopicName('  talent   AND team ', names)).toBe(false);
  });
});
