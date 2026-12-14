/**
 * PROTOTYPE ONLY. Tests for which rows of the made-up blockers file the seeded history may use,
 * and under which topic (`src/prototype/seed/dataset-plan.ts`; ASSUMPTIONS J4; spec 09 Part C). The rows here are
 * written for the test: the real file is counted in `tests/integration/prototype/seed.test.ts`.
 */

import { describe, expect, it } from 'vitest';

import type { CsvRow } from '@/lib/csv';

import { findCleanBlockerRows } from '@/prototype/seed/dataset-plan';
import type { SeedTopic } from '@/prototype/seed/types';

const STARTING_TOPICS: readonly SeedTopic[] = [
  {
    id: 'hiring',
    broadName: 'Talent and team',
    specificName: 'Hiring',
    example: 'Your first hires',
    isCatchAll: false,
    sortOrder: 10,
  },
  {
    id: 'other',
    broadName: 'Something else',
    specificName: 'Something else',
    example: 'Fits none of the topics above',
    isCatchAll: true,
    sortOrder: 20,
  },
];

/** A clean row under "Hiring". Each test changes the columns it is about. */
function blockerRow(changes: Record<string, string> = {}): CsvRow {
  return {
    blocker_id: 'B01',
    founder_id: 'F01',
    text_as_typed: 'We cannot find a first salesperson.',
    case_types: '1',
    is_a_blocker: 'yes',
    expected_topic: 'hiring',
    fits_starting_list: 'yes',
    suggested_new_topic: '',
    suggested_new_topic_sits_under: '',
    should_say_not_sure: 'no',
    should_split: 'no',
    names_to_remove: '',
    identifying_or_personal_details: '',
    can_be_anonymised: 'yes',
    sensitive: 'no',
    ...changes,
  };
}

/** A row that is clean but for its topic: the dataset suggests a new one. */
function newTopicRow(changes: Record<string, string> = {}): CsvRow {
  return blockerRow({
    blocker_id: 'B41',
    expected_topic: 'other',
    fits_starting_list: 'no',
    suggested_new_topic: 'Office and leases',
    suggested_new_topic_sits_under: 'Running the company (a new broad topic)',
    ...changes,
  });
}

const cleanIdsOf = (rows: readonly CsvRow[]): string[] => [
  ...findCleanBlockerRows(rows, STARTING_TOPICS).keys(),
];

describe('findCleanBlockerRows', () => {
  it('keeps a row under a topic of the starting list, with its text as typed', () => {
    const rows = findCleanBlockerRows([blockerRow()], STARTING_TOPICS);

    expect(rows.get('B01')).toEqual({
      datasetId: 'B01',
      founderDatasetId: 'F01',
      text: 'We cannot find a first salesperson.',
      topic: { kind: 'listed', topicId: 'hiring' },
    });
  });

  it('keeps a row that needs a new topic, with the suggested name and the broad topic it sits under', () => {
    const rows = findCleanBlockerRows([newTopicRow()], STARTING_TOPICS);

    expect(rows.get('B41')?.topic).toEqual({
      kind: 'suggested',
      broadName: 'Running the company',
      specificName: 'Office and leases',
    });
  });

  it('takes the note in brackets off a current broad topic too', () => {
    const rows = findCleanBlockerRows(
      [newTopicRow({ suggested_new_topic_sits_under: 'Talent and team (a current broad topic)' })],
      STARTING_TOPICS,
    );

    expect(rows.get('B41')?.topic).toMatchObject({ broadName: 'Talent and team' });
  });

  it('leaves out a row whose topic is "close enough", split in two, or not given', () => {
    expect(
      cleanIdsOf([
        blockerRow({ fits_starting_list: 'close enough' }),
        blockerRow({ fits_starting_list: '1: no | 2: yes' }),
        blockerRow({ fits_starting_list: '' }),
        newTopicRow({ suggested_new_topic: '' }),
        newTopicRow({ suggested_new_topic_sits_under: '' }),
      ]),
    ).toEqual([]);
  });

  it('leaves out a row placed under a topic the starting list does not have, or under "Something else"', () => {
    expect(
      cleanIdsOf([
        blockerRow({ expected_topic: 'choosing-tools' }),
        blockerRow({ expected_topic: 'other' }),
      ]),
    ).toEqual([]);
  });

  it.each([
    ['is not a blocker', { is_a_blocker: 'no' }],
    ['should be split', { should_split: 'yes' }],
    ['is too vague to place', { should_say_not_sure: 'yes' }],
    ['names someone', { names_to_remove: 'Janet Mills' }],
    ['carries a detail that could identify the founder', { identifying_or_personal_details: 'x' }],
    ['cannot be made anonymous', { can_be_anonymised: 'partly' }],
    ['is sensitive', { sensitive: 'yes' }],
    ['tries to instruct the AI', { case_types: '1;17' }],
  ])('leaves out a row that %s, whatever its topic', (_what, changes) => {
    expect(cleanIdsOf([blockerRow(changes), newTopicRow(changes)])).toEqual([]);
  });
});
