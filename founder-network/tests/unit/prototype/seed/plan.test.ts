/**
 * PROTOTYPE ONLY. Tests for the seeded history's plan (`src/prototype/seed/plan.ts`; ASSUMPTIONS J4; Laura 20
 * Nov, L5): which blocker adds a topic, and that the plan and the dataset must agree on it. The
 * founders and the clean rows here are written for the test.
 */

import { describe, expect, it } from 'vitest';

import {
  SeedDataError,
  type CleanBlockerRow,
  type CleanRowTopic,
} from '@/prototype/seed/dataset-plan';
import { planHistory } from '@/prototype/seed/plan';
import type { SeedPerson } from '@/prototype/seed/types';

const NOW = new Date('2026-11-20T15:00:00.000Z');

/** Twenty-five founders, each with a company of their own. */
const FOUNDERS: readonly SeedPerson[] = Array.from({ length: 25 }, (_unused, index) => {
  const datasetId = `F${String(index + 1).padStart(2, '0')}`;
  return {
    id: `person-${datasetId}`,
    datasetId,
    fullName: `Founder ${datasetId}`,
    email: `${datasetId.toLowerCase()}@made-up.example`,
    role: 'founder',
    companyId: `company-${datasetId}`,
  };
});

/** The rows the plan uses and who typed each, as the table at the top of `src/prototype/seed/plan.ts` has them. */
const PLANNED_ROWS: readonly (readonly [string, string])[] = [
  ['B01', 'F01'],
  ['B03', 'F14'],
  ['B09', 'F11'],
  ['B05', 'F21'],
  ['B07', 'F12'],
  ['B12', 'F16'],
  ['B06', 'F18'],
  ['B34', 'F22'],
  ['B48', 'F10'],
  ['B02', 'F07'],
  ['B41', 'F23'],
];

const LISTED: CleanRowTopic = { kind: 'listed', topicId: 'hiring' };
const SUGGESTED: CleanRowTopic = {
  kind: 'suggested',
  broadName: 'Running the company',
  specificName: 'Office and leases',
};

/** The clean rows, with B41 under a suggested new topic unless a test says otherwise. */
function cleanRows(topics: Record<string, CleanRowTopic> = {}): Map<string, CleanBlockerRow> {
  return new Map(
    PLANNED_ROWS.map(([datasetId, founderDatasetId]) => [
      datasetId,
      {
        datasetId,
        founderDatasetId,
        text: `The text of ${datasetId}. A second sentence.`,
        topic: topics[datasetId] ?? (datasetId === 'B41' ? SUGGESTED : LISTED),
      },
    ]),
  );
}

const plan = (rows: Map<string, CleanBlockerRow>): ReturnType<typeof planHistory> =>
  planHistory({ cleanRows: rows, founders: FOUNDERS, now: NOW, weekOf: () => '2026-W46' });

describe('planHistory', () => {
  it('posts one blocker with a new topic: the dataset’s two names and the plan’s example', () => {
    const { blockers } = plan(cleanRows());
    const adding = blockers.filter((blocker) => blocker.topic.kind === 'new');

    expect(adding).toHaveLength(1);
    expect(adding[0]).toMatchObject({
      datasetId: 'B41',
      founderId: 'person-F23',
      sharingChoice: 'without_name',
      topic: {
        kind: 'new',
        broadName: 'Running the company',
        specificName: 'Office and leases',
        example: 'Space, landlords and how long to sign for',
      },
    });
  });

  it('posts every other blocker under the listed topic the dataset gives it', () => {
    const { blockers } = plan(cleanRows());
    const listed = blockers.filter((blocker) => blocker.topic.kind === 'listed');

    expect(listed).toHaveLength(PLANNED_ROWS.length - 1);
    expect(listed.every((blocker) => blocker.topic === LISTED)).toBe(true);
  });

  it('counts every date back from now, and no blocker is posted in the future', () => {
    const { blockers, closes } = plan(cleanRows());

    expect(blockers.every((blocker) => blocker.postedAt.getTime() < NOW.getTime())).toBe(true);
    expect(closes.every((close) => close.closedAt.getTime() < NOW.getTime())).toBe(true);
  });

  it('refuses a plan whose new-topic row the dataset now places on the starting list', () => {
    expect(() => plan(cleanRows({ B41: LISTED }))).toThrow(SeedDataError);
  });

  it('refuses a row that needs a new topic when the plan gives it none', () => {
    expect(() => plan(cleanRows({ B01: SUGGESTED }))).toThrow(SeedDataError);
  });

  it('refuses a row that is not clean, and names the row, not its text', () => {
    const rows = cleanRows();
    rows.delete('B03');

    expect(() => plan(rows)).toThrow(/B03/);
    expect(() => plan(rows)).not.toThrow(/The text of/);
  });
});
