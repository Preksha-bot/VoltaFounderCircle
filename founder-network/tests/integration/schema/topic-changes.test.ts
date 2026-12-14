/**
 * Volta staff add a waiting topic to Laura's main list, rename or merge a topic that was added
 * (ASSUMPTIONS D5, D6; Laura 20 Nov, L5; Laura's main list, 30 Nov), and the lock on a posted
 * blocker's topic that a merge is the one way through (B12).
 *
 *   network.list_topic      staff only; a person's insert is never listed; a repeat logs nothing
 *   network.rename_topic    staff only; an added topic only; the name stays unique (D3)
 *   network.merge_topic     staff only; moves blockers, shared blockers, shared answers and
 *                           been-there rows; keeps one been-there row where two collide
 *   the lock                a founder, a coach, the jobs and the database's owner still cannot
 *                           change a blocker's topic, by any path
 *   network.topic_changes   who, when, from, to; read by staff only
 *   where a topic came from worked out by staff, never stored on the topic (D4)
 *   a merged topic          holds nothing afterwards: no blocker, no been-there row
 *   a merge and a save      everything that writes a row carrying a topic takes the topic
 *                           list's lock first, so neither can overlap a merge
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Database, SqlExecutor } from '@/db/types';

import { asPersonInTest, asServiceInTest, createTestDatabase } from '../../support/database';

import {
  countRows,
  countRowsAs,
  ensureSettings,
  firstRow,
  insertCompanyWithFounder,
  insertPerson,
  insertTopic,
  newBlockerPayload,
  NOT_PERMITTED,
  NOW,
  postBlocker,
  refusalOf,
  sendReply,
  setBlockerStatus,
  type TestPerson,
} from './schema-fixtures';

let db: Database;
let staff: TestPerson;
let coach: TestPerson;
let founder: TestPerson;
/** A founder of another company. */
let otherFounder: TestPerson;
/** A starting-list topic that is never renamed or merged away. */
let startingTopicId: string;

beforeAll(async () => {
  db = await createTestDatabase();
  staff = await insertPerson(db, 'staff');
  coach = await insertPerson(db, 'coach');
  ({ founder } = await insertCompanyWithFounder(db));
  ({ founder: otherFounder } = await insertCompanyWithFounder(db));
  startingTopicId = await insertTopic(db);
});

afterAll(async () => {
  await db.close();
});

/** A name no other topic has. */
function unusedName(): string {
  return `Insurance ${randomUUID().slice(0, 8)}`;
}

/** An added topic, as if a founder's blocker had added it earlier. */
function insertAddedTopic(specificName: string = unusedName()): Promise<string> {
  return insertTopic(db, { origin: 'added', specificName, broadName: 'Running the company' });
}

/** A fresh company whose founder has the network. Every company can hold 4 open blockers. */
async function freshFounder(): Promise<TestPerson> {
  return (await insertCompanyWithFounder(db)).founder;
}

function renameTopic(
  as: TestPerson,
  topicId: string,
  names: { readonly broadName?: string; readonly specificName: string },
): Promise<boolean> {
  return asPersonInTest(db, as.id, async (sql) => {
    const rows = await sql.query<{ changed: boolean }>(
      `select network.rename_topic($1, $2, $3, $4::timestamptz) as changed`,
      [topicId, names.broadName ?? 'Running the company', names.specificName, NOW],
    );
    return firstRow(rows).changed;
  });
}

interface MergeCounts {
  readonly was_merged: boolean;
  readonly blockers_moved: number;
  readonly shared_answers_moved: number;
  readonly been_there_moved: number;
  readonly been_there_dropped: number;
}

function mergeTopic(as: TestPerson, topicId: string, intoTopicId: string): Promise<MergeCounts> {
  return asPersonInTest(db, as.id, async (sql) => {
    const rows = await sql.query<{ counts: MergeCounts }>(
      `select network.merge_topic($1, $2, $3::timestamptz) as counts`,
      [topicId, intoTopicId, NOW],
    );
    return firstRow(rows).counts;
  });
}

/** The id of "Something else", made the first time a test asks for it (there is at most one). */
async function catchAllTopicId(): Promise<string> {
  const existing = await db.query<{ id: string }>(
    `select id from network.topics where is_catch_all`,
  );
  const [found] = existing;
  if (found !== undefined) return found.id;

  const id = `other-${randomUUID().slice(0, 8)}`;
  await db.query(
    `insert into network.topics
       (id, broad_name, specific_name, is_catch_all, origin, sort_order, added_on)
     values ($1, 'Something else', $2, true, 'added', 9999, '2026-11-20')`,
    [id, unusedName()],
  );
  return id;
}

/** One column of one blocker, read with row rules bypassed. */
async function topicOfBlocker(blockerId: string): Promise<string> {
  const rows = await asServiceInTest(db, (sql) =>
    sql.query<{ topic_id: string }>(`select topic_id from network.blockers where id = $1`, [
      blockerId,
    ]),
  );
  return firstRow(rows).topic_id;
}

describe('network.rename_topic', () => {
  it('lets staff rename an added topic: the names change, the id stays, and it is logged', async () => {
    const oldName = unusedName();
    const newName = unusedName();
    const topicId = await insertAddedTopic(oldName);

    const changed = await renameTopic(staff, topicId, {
      broadName: 'Money and risk',
      specificName: newName,
    });
    const topics = await asServiceInTest(db, (sql) =>
      sql.query(
        `select id, broad_name, specific_name, is_active from network.topics where id = $1`,
        [topicId],
      ),
    );
    const log = await asPersonInTest(db, staff.id, (sql) =>
      sql.query(
        `select kind, topic_id, into_topic_id, from_broad_name, from_specific_name, to_broad_name,
                to_specific_name, changed_by_person_id, changed_at, is_in_progress
         from network.topic_changes
         where topic_id = $1`,
        [topicId],
      ),
    );

    expect(changed).toBe(true);
    expect(topics).toEqual([
      { id: topicId, broad_name: 'Money and risk', specific_name: newName, is_active: true },
    ]);
    expect(log).toEqual([
      {
        kind: 'renamed',
        topic_id: topicId,
        into_topic_id: null,
        from_broad_name: 'Running the company',
        from_specific_name: oldName,
        to_broad_name: 'Money and risk',
        to_specific_name: newName,
        changed_by_person_id: staff.id,
        changed_at: new Date(NOW),
        is_in_progress: false,
      },
    ]);
  });

  it('treats the same rename again as a repeat: nothing changes and nothing more is logged', async () => {
    const topicId = await insertAddedTopic();
    const newName = unusedName();

    const first = await renameTopic(staff, topicId, { specificName: newName });
    const second = await renameTopic(staff, topicId, { specificName: newName });
    const logged = await countRows(db, 'network.topic_changes', 'topic_id = $1', [topicId]);

    expect([first, second]).toEqual([true, false]);
    expect(logged).toBe(1);
  });

  it('tidies the names as for a topic a founder adds: trimmed, the broad name as already spelt (D2)', async () => {
    const broadName = `Talent and team ${randomUUID().slice(0, 8)}`;
    await insertTopic(db, { broadName });
    const topicId = await insertAddedTopic();
    const newName = unusedName();

    await renameTopic(staff, topicId, {
      broadName: `  ${broadName.toUpperCase()}  `,
      specificName: `  ${newName}   `,
    });
    const topics = await asServiceInTest(db, (sql) =>
      sql.query(`select broad_name, specific_name from network.topics where id = $1`, [topicId]),
    );

    expect(topics).toEqual([{ broad_name: broadName, specific_name: newName }]);
  });

  it('refuses a name another topic has, ignoring capitals and spacing (D3)', async () => {
    const takenName = unusedName();
    await insertAddedTopic(takenName);
    const topicId = await insertAddedTopic();

    const refusal = await refusalOf(
      renameTopic(staff, topicId, { specificName: `  ${takenName.toUpperCase()} ` }),
    );

    expect(refusal).toBe('topics_specific_name_is_unique');
  });

  it('refuses to rename a topic of the starting list, and "Something else"', async () => {
    const catchAllId = await catchAllTopicId();

    const startingTopic = await refusalOf(
      renameTopic(staff, startingTopicId, { specificName: unusedName() }),
    );
    const catchAll = await refusalOf(
      renameTopic(staff, catchAllId, { specificName: unusedName() }),
    );

    expect([startingTopic, catchAll]).toEqual([
      'starting_topic_is_fixed',
      'starting_topic_is_fixed',
    ]);
  });

  it('refuses a topic that does not exist, an empty name, and a name that is too long', async () => {
    const topicId = await insertAddedTopic();

    const unknown = await refusalOf(renameTopic(staff, 'no-such-topic', { specificName: 'Any' }));
    const empty = await refusalOf(renameTopic(staff, topicId, { specificName: '   ' }));
    const tooLong = await refusalOf(renameTopic(staff, topicId, { specificName: 'a'.repeat(81) }));

    expect([unknown, empty, tooLong]).toEqual([
      'topic_not_found',
      'invalid_payload',
      'topics_specific_name_length',
    ]);
  });

  it.each([
    ['a founder', (): TestPerson => founder],
    ['a coach', (): TestPerson => coach],
  ])('refuses %s', async (_who, person) => {
    const topicId = await insertAddedTopic();

    const refusal = await refusalOf(renameTopic(person(), topicId, { specificName: unusedName() }));

    expect(refusal).toBe('staff_only');
  });

  it('cannot be called by the jobs at all', async () => {
    const topicId = await insertAddedTopic();

    const refusal = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(`select network.rename_topic($1, 'Sales', $2, $3::timestamptz)`, [
          topicId,
          unusedName(),
          NOW,
        ]),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });

  it.each([
    ['a founder', (): TestPerson => founder],
    ['a coach', (): TestPerson => coach],
    ['staff', (): TestPerson => staff],
  ])('gives %s no way to rename a topic straight in the table', async (_who, person) => {
    const topicId = await insertAddedTopic();

    const refusal = await refusalOf(
      asPersonInTest(db, person().id, (sql) =>
        sql.query(`update network.topics set specific_name = $2 where id = $1`, [
          topicId,
          unusedName(),
        ]),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });
});

describe('network.merge_topic', () => {
  interface MergeScenario {
    readonly fromTopicId: string;
    readonly intoTopicId: string;
    readonly asker: TestPerson;
    readonly helper: TestPerson;
    readonly openBlockerId: string;
    readonly closedBlockerId: string;
    readonly voltaOnlyBlockerId: string;
  }

  /**
   * An added topic with three blockers under it (one open and shared, one closed with a shared
   * answer, one Volta-only), a helper who replied on the open one, and a topic to merge into.
   */
  async function buildMergeScenario(): Promise<MergeScenario> {
    const fromTopicId = await insertAddedTopic();
    const intoTopicId = await insertTopic(db);
    const asker = await freshFounder();
    const helper = await freshFounder();
    await ensureSettings(db, helper);

    const open = await postBlocker(db, asker, newBlockerPayload(fromTopicId, 'with_name'));
    const closed = await postBlocker(db, asker, newBlockerPayload(fromTopicId, 'without_name'));
    const voltaOnly = await postBlocker(db, asker, newBlockerPayload(fromTopicId, 'volta_only'));
    await sendReply(db, helper, open.blocker_id);
    await setBlockerStatus(db, asker, {
      blocker_id: closed.blocker_id,
      status: 'solved',
      outcome: { what_helped: 'A broker who knows start-ups.', share_what_helped: true },
    });

    return {
      fromTopicId,
      intoTopicId,
      asker,
      helper,
      openBlockerId: open.blocker_id,
      closedBlockerId: closed.blocker_id,
      voltaOnlyBlockerId: voltaOnly.blocker_id,
    };
  }

  /** How many rows of each table sit under a topic, with row rules bypassed. */
  function rowsUnder(topicId: string): Promise<Record<string, number>> {
    return asServiceInTest(db, async (sql) => ({
      blockers: await countRows(sql, 'network.blockers', 'topic_id = $1', [topicId]),
      sharedBlockers: await countRows(sql, 'network.shared_blockers', 'topic_id = $1', [topicId]),
      sharedAnswers: await countRows(sql, 'network.shared_answers', 'topic_id = $1', [topicId]),
      beenThere: await countRows(sql, 'network.been_there', 'topic_id = $1', [topicId]),
    }));
  }

  it('moves the topic’s blockers, shared blockers, shared answers and been-there rows', async () => {
    const scenario = await buildMergeScenario();

    const counts = await mergeTopic(staff, scenario.fromTopicId, scenario.intoTopicId);

    // been_there: the asker's "solved" row and the helper's "replied" row.
    expect(counts).toEqual({
      was_merged: true,
      blockers_moved: 3,
      shared_answers_moved: 1,
      been_there_moved: 2,
      been_there_dropped: 0,
    });
    expect(await rowsUnder(scenario.fromTopicId)).toEqual({
      blockers: 0,
      sharedBlockers: 0,
      sharedAnswers: 0,
      beenThere: 0,
    });
    expect(await rowsUnder(scenario.intoTopicId)).toEqual({
      blockers: 3,
      sharedBlockers: 2,
      sharedAnswers: 1,
      beenThere: 2,
    });
  });

  it('changes nothing else on a moved blocker: its words, its audience and its status stay', async () => {
    const scenario = await buildMergeScenario();
    const read = (): Promise<unknown[]> =>
      asServiceInTest(db, (sql) =>
        sql.query(
          `select id, company_id, founder_id, original_text, headline, wording, sharing_choice,
                  status, closed_at, posted_at, topic_set_by, topic_certainty
           from network.blockers
           where id = any($1)
           order by id`,
          [[scenario.openBlockerId, scenario.closedBlockerId, scenario.voltaOnlyBlockerId]],
        ),
      );
    const before = await read();

    await mergeTopic(staff, scenario.fromTopicId, scenario.intoTopicId);

    expect(await read()).toEqual(before);
  });

  it('takes the merged topic out of the list and points it at the other one', async () => {
    const scenario = await buildMergeScenario();

    await mergeTopic(staff, scenario.fromTopicId, scenario.intoTopicId);
    const topics = await asPersonInTest(db, founder.id, (sql) =>
      sql.query(
        `select id, is_active, merged_into_topic_id from network.topics where id = any($1) order by id`,
        [[scenario.fromTopicId, scenario.intoTopicId]],
      ),
    );

    expect(topics).toEqual(
      [
        { id: scenario.fromTopicId, is_active: false, merged_into_topic_id: scenario.intoTopicId },
        { id: scenario.intoTopicId, is_active: true, merged_into_topic_id: null },
      ].sort((a, b) => a.id.localeCompare(b.id)),
    );
  });

  it('logs who, when, from and to, and leaves no row in progress', async () => {
    const scenario = await buildMergeScenario();

    await mergeTopic(staff, scenario.fromTopicId, scenario.intoTopicId);
    const log = await asPersonInTest(db, staff.id, (sql) =>
      sql.query(
        `select kind, topic_id, into_topic_id, changed_by_person_id, changed_at, is_in_progress
         from network.topic_changes
         where topic_id = $1`,
        [scenario.fromTopicId],
      ),
    );

    expect(log).toEqual([
      {
        kind: 'merged',
        topic_id: scenario.fromTopicId,
        into_topic_id: scenario.intoTopicId,
        changed_by_person_id: staff.id,
        changed_at: new Date(NOW),
        is_in_progress: false,
      },
    ]);
  });

  it('treats the same merge again as a repeat: nothing moves and nothing more is logged', async () => {
    const scenario = await buildMergeScenario();
    await mergeTopic(staff, scenario.fromTopicId, scenario.intoTopicId);

    const again = await mergeTopic(staff, scenario.fromTopicId, scenario.intoTopicId);
    const logged = await countRows(db, 'network.topic_changes', 'topic_id = $1', [
      scenario.fromTopicId,
    ]);

    expect(again).toEqual({
      was_merged: false,
      blockers_moved: 0,
      shared_answers_moved: 0,
      been_there_moved: 0,
      been_there_dropped: 0,
    });
    expect(logged).toBe(1);
  });

  describe('been_there: one row per person, topic and source', () => {
    /** Seeds a been-there row as history, with no blocker behind it. */
    async function seedBeenThere(
      person: TestPerson,
      topicId: string,
      source: string,
      happenedAt: string,
    ): Promise<void> {
      await db.query(
        `insert into network.been_there (person_id, topic_id, source, source_blocker_id, happened_at)
         values ($1, $2, $3, null, $4)`,
        [person.id, topicId, source, happenedAt],
      );
    }

    function beenThereOf(person: TestPerson): Promise<unknown[]> {
      return asServiceInTest(db, (sql) =>
        sql.query(
          `select topic_id, source, happened_at
           from network.been_there
           where person_id = $1
           order by source`,
          [person.id],
        ),
      );
    }

    it('keeps one row where a founder had one under both topics: the earlier one', async () => {
      const fromTopicId = await insertAddedTopic();
      const intoTopicId = await insertTopic(db);
      const person = await freshFounder();
      // "solved": the row under the merged topic is the earlier. "tapped": the other way round.
      await seedBeenThere(person, fromTopicId, 'solved', '2026-03-01T12:00:00.000Z');
      await seedBeenThere(person, intoTopicId, 'solved', '2026-06-01T12:00:00.000Z');
      await seedBeenThere(person, fromTopicId, 'tapped', '2026-09-01T12:00:00.000Z');
      await seedBeenThere(person, intoTopicId, 'tapped', '2026-04-01T12:00:00.000Z');

      const counts = await mergeTopic(staff, fromTopicId, intoTopicId);

      expect(counts).toMatchObject({ been_there_moved: 1, been_there_dropped: 2 });
      expect(await beenThereOf(person)).toEqual([
        {
          topic_id: intoTopicId,
          source: 'solved',
          happened_at: new Date('2026-03-01T12:00:00.000Z'),
        },
        {
          topic_id: intoTopicId,
          source: 'tapped',
          happened_at: new Date('2026-04-01T12:00:00.000Z'),
        },
      ]);
    });

    it('keeps both rows when the sources differ: a founder can have been there by two routes', async () => {
      const fromTopicId = await insertAddedTopic();
      const intoTopicId = await insertTopic(db);
      const person = await freshFounder();
      await seedBeenThere(person, fromTopicId, 'solved', '2026-03-01T12:00:00.000Z');
      await seedBeenThere(person, intoTopicId, 'tapped', '2026-06-01T12:00:00.000Z');

      const counts = await mergeTopic(staff, fromTopicId, intoTopicId);

      expect(counts).toMatchObject({ been_there_moved: 1, been_there_dropped: 0 });
      expect(await beenThereOf(person)).toHaveLength(2);
    });
  });

  describe('which topics', () => {
    it('refuses to merge away a topic of the starting list', async () => {
      const intoTopicId = await insertAddedTopic();

      const refusal = await refusalOf(mergeTopic(staff, startingTopicId, intoTopicId));

      expect(refusal).toBe('starting_topic_is_fixed');
    });

    it('refuses a topic merged into itself, and a topic that does not exist on either side', async () => {
      const topicId = await insertAddedTopic();

      const itself = await refusalOf(mergeTopic(staff, topicId, topicId));
      const unknownFrom = await refusalOf(mergeTopic(staff, 'no-such-topic', topicId));
      const unknownInto = await refusalOf(mergeTopic(staff, topicId, 'no-such-topic'));

      expect([itself, unknownFrom, unknownInto]).toEqual([
        'topic_merge_needs_two_topics',
        'topic_not_found',
        'topic_not_found',
      ]);
    });

    it('refuses to merge into a topic that is off the list, or one that was merged away itself', async () => {
      const mergedAwayId = await insertAddedTopic();
      await mergeTopic(staff, mergedAwayId, startingTopicId);
      const topicId = await insertAddedTopic();

      const intoMerged = await refusalOf(mergeTopic(staff, topicId, mergedAwayId));
      const mergedAgain = await refusalOf(mergeTopic(staff, mergedAwayId, topicId));

      expect([intoMerged, mergedAgain]).toEqual(['topic_not_active', 'topic_not_active']);
    });

    it('merges into "Something else": blockers and been-there rows move under the catch-all', async () => {
      const scenario = await buildMergeScenario();
      const catchAllId = await catchAllTopicId();

      const counts = await mergeTopic(staff, scenario.fromTopicId, catchAllId);

      expect(counts).toMatchObject({ was_merged: true, blockers_moved: 3 });
      expect(await rowsUnder(scenario.fromTopicId)).toEqual({
        blockers: 0,
        sharedBlockers: 0,
        sharedAnswers: 0,
        beenThere: 0,
      });
      expect(await topicOfBlocker(scenario.openBlockerId)).toBe(catchAllId);
    });

    it('refuses to merge "Something else" away, into any topic', async () => {
      const catchAllId = await catchAllTopicId();

      const refusal = await refusalOf(mergeTopic(staff, catchAllId, startingTopicId));

      expect(refusal).toBe('starting_topic_is_fixed');
    });

    it('moves a topic merged earlier on with the topic it was merged into', async () => {
      const firstId = await insertAddedTopic();
      const secondId = await insertAddedTopic();
      await mergeTopic(staff, firstId, secondId);

      await mergeTopic(staff, secondId, startingTopicId);
      const pointers = await asServiceInTest(db, (sql) =>
        sql.query<{ merged_into_topic_id: string }>(
          `select merged_into_topic_id from network.topics where id = any($1)`,
          [[firstId, secondId]],
        ),
      );

      expect(pointers).toEqual([
        { merged_into_topic_id: startingTopicId },
        { merged_into_topic_id: startingTopicId },
      ]);
    });
  });

  describe('who may merge', () => {
    it.each([
      ['a founder', (): TestPerson => founder],
      ['a coach', (): TestPerson => coach],
    ])('refuses %s, and moves nothing', async (_who, person) => {
      const scenario = await buildMergeScenario();

      const refusal = await refusalOf(
        mergeTopic(person(), scenario.fromTopicId, scenario.intoTopicId),
      );

      expect(refusal).toBe('staff_only');
      expect(await topicOfBlocker(scenario.openBlockerId)).toBe(scenario.fromTopicId);
    });

    it('refuses the founder whose own blockers sit under the topic', async () => {
      const scenario = await buildMergeScenario();

      const refusal = await refusalOf(
        mergeTopic(scenario.asker, scenario.fromTopicId, scenario.intoTopicId),
      );

      expect(refusal).toBe('staff_only');
    });

    it('cannot be called by the jobs at all', async () => {
      const scenario = await buildMergeScenario();

      const refusal = await refusalOf(
        asServiceInTest(db, (sql) =>
          sql.query(`select network.merge_topic($1, $2, $3::timestamptz)`, [
            scenario.fromTopicId,
            scenario.intoTopicId,
            NOW,
          ]),
        ),
      );

      expect(refusal).toBe(NOT_PERMITTED);
    });
  });

  describe('a blocker saved after the merge', () => {
    it('goes under the topic merged into when the card still names the merged topic', async () => {
      const scenario = await buildMergeScenario();
      await mergeTopic(staff, scenario.fromTopicId, scenario.intoTopicId);

      const saved = await postBlocker(
        db,
        otherFounder,
        newBlockerPayload(scenario.fromTopicId, 'volta_only'),
      );

      expect(saved.topic_id).toBe(scenario.intoTopicId);
      expect(await topicOfBlocker(saved.blocker_id)).toBe(scenario.intoTopicId);
    });

    it('goes there too when the card offers the merged topic’s name as a new topic (D3)', async () => {
      const name = unusedName();
      const fromTopicId = await insertAddedTopic(name);
      const intoTopicId = await insertTopic(db);
      await mergeTopic(staff, fromTopicId, intoTopicId);
      const poster = await freshFounder();

      const saved = await postBlocker(
        db,
        poster,
        newBlockerPayload({ broad_name: 'Running the company', specific_name: name }, 'volta_only'),
      );

      expect(saved).toMatchObject({ topic_id: intoTopicId, topic_was_added: false });
    });

    it('is refused under the merged topic when inserted straight into the table', async () => {
      const scenario = await buildMergeScenario();
      await mergeTopic(staff, scenario.fromTopicId, scenario.intoTopicId);
      const poster = await freshFounder();

      const refusal = await refusalOf(
        asPersonInTest(db, poster.id, (sql) =>
          sql.query(
            `insert into network.blockers (
               id, company_id, founder_id, original_text, headline, wording, topic_id,
               topic_set_by, topic_certainty, anonymity, sharing_choice, posted_at
             )
             values ($1, $2, $3, 'text', 'headline', 'wording', $4, 'founder', 'picked',
                     'not_checked', 'volta_only', $5)`,
            [randomUUID(), poster.companyId, poster.id, scenario.fromTopicId, NOW],
          ),
        ),
      );

      expect(refusal).toBe('topic_was_merged');
    });
  });
});

describe('the lock on a posted blocker’s topic (B12): a merge is the one way through', () => {
  let topicId: string;
  let otherTopicId: string;
  let blockerId: string;
  let owner: TestPerson;

  beforeAll(async () => {
    topicId = await insertAddedTopic();
    otherTopicId = await insertTopic(db);
    owner = await freshFounder();
    blockerId = (await postBlocker(db, owner, newBlockerPayload(topicId, 'without_name')))
      .blocker_id;
  });

  const moveBlocker = `update network.blockers set topic_id = $2 where id = $1`;
  const moveSharedBlocker = `update network.shared_blockers set topic_id = $2 where blocker_id = $1`;

  it.each([
    ['the founder who posted it', (): TestPerson => owner],
    ['a coach', (): TestPerson => coach],
    ['staff', (): TestPerson => staff],
  ])(
    'gives %s no way to update the topic, on the blocker or its shared part',
    async (_who, person) => {
      const onBlocker = await refusalOf(
        asPersonInTest(db, person().id, (sql) => sql.query(moveBlocker, [blockerId, otherTopicId])),
      );
      const onSharedPart = await refusalOf(
        asPersonInTest(db, person().id, (sql) =>
          sql.query(moveSharedBlocker, [blockerId, otherTopicId]),
        ),
      );

      expect([onBlocker, onSharedPart]).toEqual([NOT_PERMITTED, NOT_PERMITTED]);
    },
  );

  it('refuses the jobs: service-role code outside the merge function cannot change a topic', async () => {
    const onBlocker = await refusalOf(
      asServiceInTest(db, (sql) => sql.query(moveBlocker, [blockerId, otherTopicId])),
    );
    const onSharedPart = await refusalOf(
      asServiceInTest(db, (sql) => sql.query(moveSharedBlocker, [blockerId, otherTopicId])),
    );

    expect([onBlocker, onSharedPart]).toEqual(['blocker_is_locked', 'shared_blocker_is_locked']);
  });

  /** The row that would let the topic change through, written by hand. */
  const forgePermission = `
    insert into network.topic_changes (
      kind, topic_id, into_topic_id, from_broad_name, from_specific_name, to_broad_name,
      to_specific_name, changed_by_person_id, changed_at, is_in_progress
    )
    values ('merged', $1, $2, 'From', 'From', 'To', 'To', $3, $4, true)`;

  it.each([
    ['the founder', (): TestPerson => owner],
    ['a coach', (): TestPerson => coach],
    ['staff', (): TestPerson => staff],
  ])('does not let %s write the permission a merge gives itself', async (_who, person) => {
    const refusal = await refusalOf(
      asPersonInTest(db, person().id, async (sql) => {
        await sql.query(forgePermission, [topicId, otherTopicId, person().id, NOW]);
        await sql.query(moveBlocker, [blockerId, otherTopicId]);
      }),
    );

    expect(refusal).toBe(NOT_PERMITTED);
    expect(await topicOfBlocker(blockerId)).toBe(topicId);
  });

  it('does not let the jobs write that permission either', async () => {
    const refusal = await refusalOf(
      asServiceInTest(db, async (sql) => {
        await sql.query(forgePermission, [topicId, otherTopicId, staff.id, NOW]);
        await sql.query(moveBlocker, [blockerId, otherTopicId]);
      }),
    );

    expect(refusal).toBe(NOT_PERMITTED);
    expect(await topicOfBlocker(blockerId)).toBe(topicId);
  });

  it('refuses the database owner, working by hand with no role set', async () => {
    const refusal = await refusalOf(db.query(moveBlocker, [blockerId, otherTopicId]));

    expect(refusal).toBe('blocker_is_locked');
  });

  it('undoes everything when the owner writes the permission by hand: it cannot be committed', async () => {
    const refusal = await refusalOf(
      db.transaction(async (sql) => {
        await sql.query(forgePermission, [topicId, otherTopicId, staff.id, NOW]);
        await sql.query(moveBlocker, [blockerId, otherTopicId]);
      }),
    );

    expect(refusal).toBe('topic_merge_left_in_progress');
    expect(await topicOfBlocker(blockerId)).toBe(topicId);
    expect(await countRows(db, 'network.topic_changes', 'topic_id = $1', [topicId])).toBe(0);
  });

  it('is closed again after a real merge: the logged row lets nothing else through', async () => {
    const mergedTopicId = await insertAddedTopic();
    const poster = await freshFounder();
    const moved = await postBlocker(db, poster, newBlockerPayload(mergedTopicId, 'without_name'));
    await mergeTopic(staff, mergedTopicId, otherTopicId);

    const reopen = `update network.topic_changes set is_in_progress = true where topic_id = $1`;

    const backAgain = await refusalOf(
      asServiceInTest(db, (sql) => sql.query(moveBlocker, [moved.blocker_id, mergedTopicId])),
    );
    const reopenedByTheJobs = await refusalOf(
      asServiceInTest(db, (sql) => sql.query(reopen, [mergedTopicId])),
    );
    const reopenedByStaff = await refusalOf(
      asPersonInTest(db, staff.id, (sql) => sql.query(reopen, [mergedTopicId])),
    );
    const reopenedByTheOwner = await refusalOf(db.query(reopen, [mergedTopicId]));

    expect({ backAgain, reopenedByTheJobs, reopenedByStaff, reopenedByTheOwner }).toEqual({
      backAgain: 'blocker_is_locked',
      reopenedByTheJobs: NOT_PERMITTED,
      reopenedByStaff: NOT_PERMITTED,
      reopenedByTheOwner: 'topic_merge_left_in_progress',
    });
    expect(await topicOfBlocker(moved.blocker_id)).toBe(otherTopicId);
  });

  it('still refuses every other change during a merge: only the topic moves', async () => {
    const mergedTopicId = await insertAddedTopic();
    const poster = await freshFounder();
    const posted = await postBlocker(db, poster, newBlockerPayload(mergedTopicId, 'volta_only'));

    await mergeTopic(staff, mergedTopicId, otherTopicId);
    const rows = await asServiceInTest(db, (sql) =>
      sql.query(`select sharing_choice, topic_id from network.blockers where id = $1`, [
        posted.blocker_id,
      ]),
    );

    expect(rows).toEqual([{ sharing_choice: 'volta_only', topic_id: otherTopicId }]);
    expect(
      await countRows(db, 'network.shared_blockers', 'blocker_id = $1', [posted.blocker_id]),
    ).toBe(0);
  });
});

/*
 * A merge and a save at the same moment.
 *
 * PGlite runs on one connection, so a merge and a save cannot truly overlap in a test here. What
 * can be shown is the mechanism that makes the overlap safe on a real server: everything that
 * writes a row carrying a topic takes the topic list's lock BEFORE it reads the topic or changes
 * a blocker, and holds it until its transaction ends. A merge holds the same lock while it moves
 * the rows. So the two run one after the other, the later one sees what the earlier one wrote,
 * and (lock first, rows second, everywhere) neither can be left waiting for the other.
 */
describe('a merge and a save at the same moment: the topic list’s lock comes first (L5)', () => {
  /** Is the topic list's advisory lock held by this transaction? */
  const topicListLockIsHeld = `
    select exists (
      select 1
      from pg_catalog.pg_locks l
      where l.locktype = 'advisory'
        and l.pid = pg_backend_pid()
        and l.granted
        and ((l.classid::bigint << 32) | l.objid::bigint)
          = hashtextextended('network.topics.add', 0)
    ) as held`;

  async function lockIsHeld(sql: SqlExecutor): Promise<boolean> {
    return firstRow(await sql.query<{ held: boolean }>(topicListLockIsHeld)).held;
  }

  let topicId: string;
  let asker: TestPerson;
  let blockerId: string;

  beforeAll(async () => {
    topicId = await insertAddedTopic();
    asker = await freshFounder();
    blockerId = (await postBlocker(db, asker, newBlockerPayload(topicId, 'with_name'))).blocker_id;
  });

  it('holds nothing before a write: the check itself is not what takes the lock', async () => {
    const held = await asPersonInTest(db, asker.id, (sql) => lockIsHeld(sql));

    expect(held).toBe(false);
  });

  it('is taken by a reply, which records the helper under the blocker’s topic', async () => {
    const helper = await freshFounder();
    await ensureSettings(db, helper);

    const held = await asPersonInTest(db, helper.id, async (sql) => {
      await sql.query(
        `insert into network.replies (id, blocker_id, helper_id, sent_at) values ($1, $2, $3, $4)`,
        [randomUUID(), blockerId, helper.id, NOW],
      );
      return lockIsHeld(sql);
    });

    expect(held).toBe(true);
  });

  it('is taken by a call offer, for the same reason', async () => {
    const helper = await freshFounder();
    await ensureSettings(db, helper);

    const held = await asPersonInTest(db, helper.id, async (sql) => {
      await sql.query(
        `insert into network.call_offers (id, blocker_id, helper_id, sent_at)
         values ($1, $2, $3, $4)`,
        [randomUUID(), blockerId, helper.id, NOW],
      );
      return lockIsHeld(sql);
    });

    expect(held).toBe(true);
  });

  it('is taken by an "I’ve been through this" tap', async () => {
    const tapper = await freshFounder();

    const held = await asPersonInTest(db, tapper.id, async (sql) => {
      await sql.query(
        `insert into network.been_there (person_id, topic_id, source, source_blocker_id, happened_at)
         values ($1, $2, 'tapped', $3, $4)`,
        [tapper.id, topicId, blockerId, NOW],
      );
      return lockIsHeld(sql);
    });

    expect(held).toBe(true);
  });

  it('is taken by a final status, which writes the answer and the been-there row', async () => {
    const closer = await freshFounder();
    const closing = await postBlocker(db, closer, newBlockerPayload(topicId, 'with_name'));

    const held = await asPersonInTest(db, closer.id, async (sql) => {
      await sql.query(`select network.set_blocker_status($1::jsonb, $2::timestamptz)`, [
        JSON.stringify({ blocker_id: closing.blocker_id, status: 'solved' }),
        NOW,
      ]);
      return lockIsHeld(sql);
    });

    expect(held).toBe(true);
  });

  it('is taken by an outcome inserted straight into the table, before the blocker is changed', async () => {
    const closer = await freshFounder();
    const closing = await postBlocker(db, closer, newBlockerPayload(topicId, 'with_name'));

    const held = await asPersonInTest(db, closer.id, async (sql) => {
      await sql.query(
        `insert into network.outcomes (blocker_id, final_status, closed_by_person_id, closed_at)
         values ($1, 'no_longer_priority', $2, $3)`,
        [closing.blocker_id, closer.id, NOW],
      );
      return lockIsHeld(sql);
    });

    expect(held).toBe(true);
  });

  it('is not taken by "Still stuck", which writes nothing that carries a topic', async () => {
    const held = await asPersonInTest(db, asker.id, async (sql) => {
      await sql.query(`select network.set_blocker_status($1::jsonb, $2::timestamptz)`, [
        JSON.stringify({ blocker_id: blockerId, status: 'still_stuck' }),
        NOW,
      ]);
      return lockIsHeld(sql);
    });

    expect(held).toBe(false);
  });

  it('is held by a merge and by a rename until they end', async () => {
    const mergedTopicId = await insertAddedTopic();
    const renamedTopicId = await insertAddedTopic();

    const afterMerge = await asPersonInTest(db, staff.id, async (sql) => {
      await sql.query(`select network.merge_topic($1, $2, $3::timestamptz)`, [
        mergedTopicId,
        startingTopicId,
        NOW,
      ]);
      return lockIsHeld(sql);
    });
    const afterRename = await asPersonInTest(db, staff.id, async (sql) => {
      await sql.query(`select network.rename_topic($1, $2, $3, $4::timestamptz)`, [
        renamedTopicId,
        'Running the company',
        unusedName(),
        NOW,
      ]);
      return lockIsHeld(sql);
    });

    expect([afterMerge, afterRename]).toEqual([true, true]);
  });
});

describe('a merged topic holds nothing afterwards (L5)', () => {
  let mergedTopicId: string;
  let intoTopicId: string;
  let asker: TestPerson;
  let movedBlockerId: string;

  beforeAll(async () => {
    mergedTopicId = await insertAddedTopic();
    intoTopicId = await insertTopic(db);
    asker = await freshFounder();
    movedBlockerId = (await postBlocker(db, asker, newBlockerPayload(mergedTopicId, 'with_name')))
      .blocker_id;
    await mergeTopic(staff, mergedTopicId, intoTopicId);
  });

  const addBeenThere = `
    insert into network.been_there (person_id, topic_id, source, source_blocker_id, happened_at)
    values ($1, $2, $3, $4, $5)`;

  it('refuses a been-there row under it from the jobs and the seed (topic_was_merged)', async () => {
    const person = await freshFounder();

    const refusal = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(addBeenThere, [person.id, mergedTopicId, 'solved', null, NOW]),
      ),
    );

    expect(refusal).toBe('topic_was_merged');
  });

  it('refuses a founder’s tap that still names it, from a page opened before the merge', async () => {
    const tapper = await freshFounder();

    const refusal = await refusalOf(
      asPersonInTest(db, tapper.id, (sql) =>
        sql.query(addBeenThere, [tapper.id, mergedTopicId, 'tapped', movedBlockerId, NOW]),
      ),
    );

    expect(refusal).toBe('topic_was_merged');
  });

  it('records a reply sent after the merge under the topic merged into', async () => {
    const helper = await freshFounder();
    await ensureSettings(db, helper);

    await sendReply(db, helper, movedBlockerId);
    const rows = await asServiceInTest(db, (sql) =>
      sql.query(`select topic_id, source from network.been_there where person_id = $1`, [
        helper.id,
      ]),
    );

    expect(rows).toEqual([{ topic_id: intoTopicId, source: 'replied' }]);
  });

  it('records a blocker solved after the merge, and its shared answer, under the topic merged into', async () => {
    await setBlockerStatus(db, asker, {
      blocker_id: movedBlockerId,
      status: 'solved',
      outcome: { what_helped: 'A broker who knows start-ups.', share_what_helped: true },
    });
    const rows = await asServiceInTest(db, async (sql) => ({
      beenThere: await sql.query(
        `select topic_id from network.been_there where person_id = $1 and source = 'solved'`,
        [asker.id],
      ),
      underMerged: await countRows(sql, 'network.shared_answers', 'topic_id = $1', [mergedTopicId]),
      underInto: await countRows(sql, 'network.shared_answers', 'topic_id = $1', [intoTopicId]),
    }));

    expect(rows).toEqual({ beenThere: [{ topic_id: intoTopicId }], underMerged: 0, underInto: 1 });
  });
});

describe('Laura’s main list (30 Nov): network.list_topic and the insert rule', () => {
  /** Whether a topic is on the main list, read by the owner. */
  async function isListed(topicId: string): Promise<boolean> {
    const rows = await db.query<{ is_listed: boolean }>(
      `select is_listed from network.topics where id = $1`,
      [topicId],
    );
    return firstRow(rows).is_listed;
  }

  /** A topic a founder of a fresh company types with a blocker: it waits off the main list. */
  async function waitingTopicId(): Promise<string> {
    const saved = await postBlocker(
      db,
      await freshFounder(),
      newBlockerPayload(
        { broad_name: 'Running the company', specific_name: unusedName() },
        'without_name',
      ),
    );
    return saved.topic_id;
  }

  function listTopic(as: TestPerson, topicId: string, now: string | null = NOW): Promise<boolean> {
    return asPersonInTest(db, as.id, async (sql) => {
      const rows = await sql.query<{ was_listed: boolean }>(
        `select network.list_topic($1, $2::timestamptz) as was_listed`,
        [topicId, now],
      );
      return firstRow(rows).was_listed;
    });
  }

  function countChangesOf(topicId: string): Promise<number> {
    return countRows(db, 'network.topic_changes', 'topic_id = $1', [topicId]);
  }

  it('keeps every row of the starting list and of the seed on the main list', async () => {
    expect(await isListed(startingTopicId)).toBe(true);
    expect(await isListed(await insertAddedTopic())).toBe(true);
  });

  it('leaves a topic a founder adds with a blocker off the main list', async () => {
    expect(await isListed(await waitingTopicId())).toBe(false);
  });

  it('never lists a founder’s insert, even when it asks to be', async () => {
    const asker = await freshFounder();

    const refusal = await refusalOf(
      asPersonInTest(db, asker.id, (sql) =>
        sql.query(
          `insert into network.topics (id, broad_name, specific_name, origin, is_listed)
           values ($1, 'Running the company', $2, 'added', true)`,
          [`asks-to-be-listed-${randomUUID().slice(0, 8)}`, unusedName()],
        ),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });

  it('lets staff add a waiting row to the main list, and logs who, when and its names', async () => {
    const topicId = await waitingTopicId();

    const wasListed = await listTopic(staff, topicId);

    expect(wasListed).toBe(true);
    expect(await isListed(topicId)).toBe(true);
    const log = await db.query<Record<string, unknown>>(
      `select kind, into_topic_id, from_specific_name = to_specific_name as names_unchanged,
              from_broad_name = to_broad_name as topic_unchanged, changed_by_person_id,
              changed_at, is_in_progress
       from network.topic_changes where topic_id = $1`,
      [topicId],
    );
    expect(log).toEqual([
      {
        kind: 'listed',
        into_topic_id: null,
        names_unchanged: true,
        topic_unchanged: true,
        changed_by_person_id: staff.id,
        changed_at: new Date(NOW),
        is_in_progress: false,
      },
    ]);
  });

  it('treats a second press as a repeat: it returns false and logs nothing more', async () => {
    const topicId = await waitingTopicId();

    const first = await listTopic(staff, topicId);
    const second = await listTopic(staff, topicId);

    expect([first, second]).toEqual([true, false]);
    expect(await countChangesOf(topicId)).toBe(1);
  });

  it('returns false for a topic of the starting list, which is on the list already, and logs nothing', async () => {
    expect(await listTopic(staff, startingTopicId)).toBe(false);
    expect(await countChangesOf(startingTopicId)).toBe(0);
  });

  it.each([
    ['a coach', (): TestPerson => coach],
    ['a founder', (): TestPerson => founder],
  ])('refuses %s (staff_only) and lists nothing', async (_who, person) => {
    const topicId = await waitingTopicId();

    const refusal = await refusalOf(listTopic(person(), topicId));

    expect(refusal).toBe('staff_only');
    expect(await isListed(topicId)).toBe(false);
    expect(await countChangesOf(topicId)).toBe(0);
  });

  it('refuses a row that was merged away (topic_not_active), and one that does not exist', async () => {
    const topicId = await waitingTopicId();
    await mergeTopic(staff, topicId, startingTopicId);

    expect(await refusalOf(listTopic(staff, topicId))).toBe('topic_not_active');
    expect(await refusalOf(listTopic(staff, 'no-such-topic'))).toBe('topic_not_found');
    expect(await isListed(topicId)).toBe(false);
  });

  it('refuses a call with no time (invalid_payload)', async () => {
    const topicId = await waitingTopicId();

    expect(await refusalOf(listTopic(staff, topicId, null))).toBe('invalid_payload');
  });

  it('cannot be called by the jobs at all', async () => {
    const topicId = await waitingTopicId();

    const refusal = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(`select network.list_topic($1, $2::timestamptz)`, [topicId, NOW]),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });

  it.each([
    ['a founder', (): TestPerson => founder],
    ['a coach', (): TestPerson => coach],
    ['staff', (): TestPerson => staff],
  ])('gives %s no way to list a topic straight in the table', async (_who, person) => {
    const topicId = await waitingTopicId();

    const refusal = await refusalOf(
      asPersonInTest(db, person().id, (sql) =>
        sql.query(`update network.topics set is_listed = true where id = $1`, [topicId]),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
    expect(await isListed(topicId)).toBe(false);
  });

  it('keeps a renamed row waiting: a rename does not add it to the list', async () => {
    const topicId = await waitingTopicId();

    await renameTopic(staff, topicId, { specificName: unusedName() });

    expect(await isListed(topicId)).toBe(false);
  });

  it('shows every founder with the network whether a row is listed', async () => {
    const topicId = await waitingTopicId();

    const seen = await asPersonInTest(db, otherFounder.id, (sql) =>
      sql.query<{ is_listed: boolean }>(
        `select t.is_listed from network.topics t where t.id = $1`,
        [topicId],
      ),
    );

    expect(seen).toEqual([{ is_listed: false }]);
  });
});

describe('network.topic_changes: read by staff only', () => {
  it('shows the record to staff, and to no coach and no founder', async () => {
    const topicId = await insertAddedTopic();
    await renameTopic(staff, topicId, { specificName: unusedName() });
    const where = 'topic_id = $1';

    expect({
      staff: await countRowsAs(db, staff, 'network.topic_changes', where, [topicId]),
      coach: await countRowsAs(db, coach, 'network.topic_changes', where, [topicId]),
      founder: await countRowsAs(db, founder, 'network.topic_changes', where, [topicId]),
    }).toEqual({ staff: 1, coach: 0, founder: 0 });
  });
});

describe('the blocker a new topic came from (D4, L5)', () => {
  /** The statement of docs/database.md, section 8. */
  const whereTopicsCameFrom = `
    select distinct on (b.topic_id) b.topic_id, b.id as blocker_id, b.headline
    from network.blockers b
    join network.topics t on t.id = b.topic_id
    where t.origin = 'added' and b.topic_id = $1
    order by b.topic_id, b.posted_at, b.id`;

  it('is the first founder’s blocker when two founders are offered the same new topic in one morning', async () => {
    const first = await freshFounder();
    const second = await freshFounder();
    const name = unusedName();
    const newTopic = { broad_name: 'Running the company', specific_name: name };

    const added = await postBlocker(
      db,
      first,
      newBlockerPayload(newTopic, 'volta_only', { headline: 'Cannot get cover for a pilot' }),
      '2026-11-20T09:00:00.000Z',
    );
    await postBlocker(
      db,
      second,
      newBlockerPayload(newTopic, 'without_name', {
        headline: 'Insurer wants three years of books',
      }),
      '2026-11-20T09:05:00.000Z',
    );
    const origin = await asPersonInTest(db, staff.id, (sql) =>
      sql.query(whereTopicsCameFrom, [added.topic_id]),
    );

    expect(origin).toEqual([
      {
        topic_id: added.topic_id,
        blocker_id: added.blocker_id,
        headline: 'Cannot get cover for a pilot',
      },
    ]);
  });

  it('is not on the topic row, and a founder cannot work it out for someone else’s blocker', async () => {
    const first = await freshFounder();
    const added = await postBlocker(
      db,
      first,
      newBlockerPayload(
        { broad_name: 'Running the company', specific_name: unusedName() },
        'volta_only',
      ),
    );

    const columns = await db.query<{ column_name: string }>(
      `select column_name::text
       from information_schema.columns
       where table_schema = 'network' and table_name = 'topics'
       order by column_name`,
    );
    const seenByAnotherFounder = await asPersonInTest(db, otherFounder.id, (sql) =>
      sql.query(whereTopicsCameFrom, [added.topic_id]),
    );

    expect(columns.map((column) => column.column_name)).toEqual([
      'added_on',
      'broad_name',
      'created_at',
      'example',
      'id',
      'is_active',
      'is_catch_all',
      'is_listed',
      'merged_into_topic_id',
      'origin',
      'sort_order',
      'specific_name',
    ]);
    expect(seenByAnotherFounder).toEqual([]);
  });
});

describe('the stand-in behind "Reset data": prototype.clear_topic_changes (J2)', () => {
  const clearTopicChanges = `select prototype.clear_topic_changes() as deleted`;

  it('can be called by the jobs only: no signed-in person and nobody signed out has it', async () => {
    const callable = await db.query<{ role: string }>(
      `select r.role
       from unnest(array['service_role', 'authenticated', 'anon']) as r(role)
       where has_function_privilege(r.role, 'prototype.clear_topic_changes()', 'execute')`,
    );

    expect(callable).toEqual([{ role: 'service_role' }]);
  });

  it.each([
    ['a founder', (): TestPerson => founder],
    ['a coach', (): TestPerson => coach],
    ['staff', (): TestPerson => staff],
  ])('refuses %s, and deletes nothing', async (_who, person) => {
    const topicId = await insertAddedTopic();
    await renameTopic(staff, topicId, { specificName: unusedName() });

    const refusal = await refusalOf(
      asPersonInTest(db, person().id, (sql) => sql.query(clearTopicChanges)),
    );

    expect(refusal).toBe(NOT_PERMITTED);
    expect(await countRows(db, 'network.topic_changes', 'topic_id = $1', [topicId])).toBe(1);
  });

  it('empties the record, so a renamed topic and a merged one can be deleted, and opens no lock', async () => {
    // A database of its own: this test deletes what the other tests of the file count.
    const ownDb = await createTestDatabase();
    try {
      const ownStaff = await insertPerson(ownDb, 'staff');
      const { founder: owner } = await insertCompanyWithFounder(ownDb);
      const keptTopicId = await insertTopic(ownDb);
      const renamedId = await insertTopic(ownDb, { origin: 'added', specificName: unusedName() });
      const mergedId = await insertTopic(ownDb, { origin: 'added', specificName: unusedName() });
      const blocker = await postBlocker(ownDb, owner, newBlockerPayload(mergedId, 'without_name'));
      await asPersonInTest(ownDb, ownStaff.id, async (sql) => {
        await sql.query(`select network.rename_topic($1, 'Sales', $2, $3::timestamptz)`, [
          renamedId,
          unusedName(),
          NOW,
        ]);
        await sql.query(`select network.merge_topic($1, $2, $3::timestamptz)`, [
          mergedId,
          keptTopicId,
          NOW,
        ]);
      });

      const deleted = await asServiceInTest(ownDb, (sql) =>
        sql.query<{ deleted: number }>(clearTopicChanges),
      );
      // Deleting the record is all it did: the lock on a posted blocker's topic is as it was.
      const stillLocked = await refusalOf(
        asServiceInTest(ownDb, (sql) =>
          sql.query(`update network.blockers set topic_id = $2 where id = $1`, [
            blocker.blocker_id,
            renamedId,
          ]),
        ),
      );
      await asServiceInTest(ownDb, async (sql) => {
        await sql.query(`delete from network.blockers`);
        await sql.query(`delete from network.topics`);
      });

      expect(deleted).toEqual([{ deleted: 2 }]);
      expect(stillLocked).toBe('blocker_is_locked');
      expect(await countRows(ownDb, 'network.topics')).toBe(0);
    } finally {
      await ownDb.close();
    }
  });
});
