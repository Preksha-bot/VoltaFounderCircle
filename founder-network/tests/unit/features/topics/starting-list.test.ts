/**
 * Reading the starting topic list file into topics (`src/features/topics/starting-list.ts`; D1,
 * D7; Preksha, 12 Dec 2026). Pure: no file and no database. The load itself is tested in
 * `tests/integration/topics/starting-topics.test.ts`.
 */

import { describe, expect, it } from 'vitest';

import { planStartingTopics } from '@/features/topics/starting-list';

type Row = Readonly<Record<string, string>>;

function row(overrides: Partial<Record<string, string>> = {}): Row {
  return {
    broad_topic: 'Sales',
    in_starting_list: 'yes',
    topic: 'first-customer',
    topic_name: 'First paying customer',
    example: 'Getting someone to pay for the first time',
    ...overrides,
  };
}

const SOMETHING_ELSE = row({
  broad_topic: 'Something else',
  in_starting_list: 'catch-all',
  topic: 'other',
  topic_name: 'Something else',
  example: 'Fits none of the topics above',
});

/** The reason a file was refused for. Fails the test when it was accepted. */
function refusalOf(rows: readonly Row[]): string {
  const planned = planStartingTopics(rows);
  if (planned.ok) throw new Error('Expected the list to be refused.');
  return planned.error.reason;
}

describe('reading the starting topic list', () => {
  it('keeps the rows marked yes in file order and puts "Something else" last', () => {
    const planned = planStartingTopics([
      SOMETHING_ELSE,
      row(),
      row({ topic: 'pricing', topic_name: 'Pricing', broad_topic: 'Pricing and packaging' }),
    ]);

    expect(planned).toEqual({
      ok: true,
      value: [
        {
          id: 'first-customer',
          broadName: 'Sales',
          specificName: 'First paying customer',
          example: 'Getting someone to pay for the first time',
          isCatchAll: false,
          sortOrder: 10,
        },
        expect.objectContaining({ id: 'pricing', isCatchAll: false, sortOrder: 20 }),
        expect.objectContaining({ id: 'other', isCatchAll: true, sortOrder: 30 }),
      ],
    });
  });

  it('leaves out a row marked no', () => {
    const planned = planStartingTopics([
      row(),
      row({ in_starting_list: 'no', topic: 'reference-only', topic_name: 'A reference answer' }),
      SOMETHING_ELSE,
    ]);

    expect(planned.ok && planned.value.map((topic) => topic.id)).toEqual([
      'first-customer',
      'other',
    ]);
  });

  it('tidies the names and the example the way the database would', () => {
    const planned = planStartingTopics([
      row({
        broad_topic: '  Sales ',
        topic_name: 'First  paying\tcustomer',
        example: ' One  line ',
      }),
      SOMETHING_ELSE,
    ]);

    expect(planned.ok && planned.value[0]).toMatchObject({
      broadName: 'Sales',
      specificName: 'First paying customer',
      example: 'One line',
    });
  });
});

describe('refusing a list that cannot be loaded', () => {
  it.each([
    ['an id that is not a slug', { topic: 'First Customer' }, 'topic'],
    ['a missing name', { topic_name: '  ' }, 'topic_name'],
    ['a missing example', { example: '' }, 'example'],
    ['a name over 80 characters', { broad_topic: 'a'.repeat(81) }, 'broad_topic'],
    ['an unknown mark', { in_starting_list: 'maybe' }, 'in_starting_list'],
  ])('refuses %s, naming the line and the column and no value', (_case, change, column) => {
    const planned = planStartingTopics([
      row(),
      row({ topic: 'second', ...change }),
      SOMETHING_ELSE,
    ]);

    expect(planned).toMatchObject({
      ok: false,
      error: { code: 'invalid_input', reason: 'starting_topics_row_invalid' },
    });
    const message = planned.ok ? '' : planned.error.message;
    // The header is line 1, so the second row is line 3.
    expect(message).toContain('Line 3');
    expect(message).toContain(`"${column}"`);
    expect(message).not.toContain('First Customer');
  });

  it('refuses a row that lacks a column altogether', () => {
    expect(refusalOf([{ broad_topic: 'Sales', in_starting_list: 'yes' }, SOMETHING_ELSE])).toBe(
      'starting_topics_row_invalid',
    );
  });

  it('refuses a list with no topic, or with no "Something else", or with two', () => {
    expect(refusalOf([SOMETHING_ELSE])).toBe('starting_topics_empty');
    expect(refusalOf([])).toBe('starting_topics_empty');
    expect(refusalOf([row()])).toBe('starting_topics_catch_all_count');
    expect(refusalOf([row(), SOMETHING_ELSE, { ...SOMETHING_ELSE, topic: 'other-two' }])).toBe(
      'starting_topics_catch_all_count',
    );
  });

  it('refuses a repeated id, and a repeated name whatever its capitals and spacing', () => {
    expect(refusalOf([row(), row({ topic_name: 'Another name' }), SOMETHING_ELSE])).toBe(
      'starting_topics_id_repeated',
    );
    expect(
      refusalOf([
        row(),
        row({ topic: 'second', topic_name: 'first  PAYING customer' }),
        SOMETHING_ELSE,
      ]),
    ).toBe('starting_topics_name_repeated');
  });

  it('does not count a row marked no as a repeat', () => {
    const planned = planStartingTopics([row(), row({ in_starting_list: 'no' }), SOMETHING_ELSE]);

    expect(planned.ok).toBe(true);
  });
});
