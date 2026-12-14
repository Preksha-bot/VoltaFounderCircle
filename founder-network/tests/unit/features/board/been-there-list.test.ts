/**
 * Tests for the list of topics a founder has been through, as Settings shows it (spec 03 R4;
 * ASSUMPTIONS E5).
 */

import { describe, expect, it } from 'vitest';

import { groupBeenThereByTopic, type BeenThereRecord } from '@/features/board/been-there-list';
import type { BeenThereSource, TopicRef } from '@/features/board/types';

const HIRING: TopicRef = { id: 'hiring', broadName: 'Talent and team', specificName: 'Hiring' };
const GRANTS: TopicRef = {
  id: 'grants',
  broadName: 'Funding and fundraising',
  specificName: 'Grants and non-dilutive funding',
};

function record(topic: TopicRef, source: BeenThereSource, happenedAt: string): BeenThereRecord {
  return { topic, source, happenedAt: new Date(happenedAt) };
}

describe('groupBeenThereByTopic', () => {
  it('gives an empty list for a founder with no record', () => {
    expect(groupBeenThereByTopic([])).toEqual([]);
  });

  it('shows a topic once, however many ways the founder came to it', () => {
    const topics = groupBeenThereByTopic([
      record(HIRING, 'tapped', '2026-10-02T10:00:00.000Z'),
      record(HIRING, 'solved', '2026-11-01T10:00:00.000Z'),
    ]);

    expect(topics).toHaveLength(1);
    expect(topics[0]?.topic).toEqual(HIRING);
  });

  it('lists the ways strongest first: solved, then replied, then tapped', () => {
    const [entry] = groupBeenThereByTopic([
      record(HIRING, 'tapped', '2026-10-02T10:00:00.000Z'),
      record(HIRING, 'replied', '2026-10-09T10:00:00.000Z'),
      record(HIRING, 'solved', '2026-11-01T10:00:00.000Z'),
    ]);

    expect(entry?.sources).toEqual(['solved', 'replied', 'tapped']);
  });

  it('dates a topic from the earliest of its records', () => {
    const [entry] = groupBeenThereByTopic([
      record(HIRING, 'solved', '2026-11-01T10:00:00.000Z'),
      record(HIRING, 'tapped', '2026-10-02T10:00:00.000Z'),
    ]);

    expect(entry?.since).toEqual(new Date('2026-10-02T10:00:00.000Z'));
  });

  it('keeps the topics in the order they first appear', () => {
    const topics = groupBeenThereByTopic([
      record(GRANTS, 'tapped', '2026-10-02T10:00:00.000Z'),
      record(HIRING, 'solved', '2026-09-01T10:00:00.000Z'),
      record(GRANTS, 'replied', '2026-10-05T10:00:00.000Z'),
    ]);

    expect(topics.map((entry) => entry.topic.id)).toEqual(['grants', 'hiring']);
    expect(topics[0]?.sources).toEqual(['replied', 'tapped']);
  });
});
