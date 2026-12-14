/**
 * The board after Volta staff merged a topic into another, against a real (in-memory) database
 * (Laura 20 Nov, L5; ASSUMPTIONS D5, D6; F1, F3, F4; spec 03 R37).
 *
 * A merge moves a topic's blockers, shared answers and been-there records to the topic it was
 * merged into, and the merged topic holds nothing afterwards. What the board must then do:
 * - show a card, and count it, under the topic it has now;
 * - save an "I've been through this" tap under that topic, never under the merged one;
 * - open Find help for a `?topic=` id of the merged topic at the topic its answers moved to;
 * - turn the database's refusal of a tap made in the very moment of a merge into a plain
 *   "try again".
 *
 * Each `describe` merges a topic of its own, so no test depends on another.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  countBeenThereBlockers,
  getHelpBoard,
  listBestAnswersForTopics,
  listMyBeenThere,
  searchSharedAnswers,
  tapBeenThere,
} from '@/features/board';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import { asServiceInTest } from '../../support/database';
import {
  closeBlocker,
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  insertTopic,
  mergeTopic,
  postBlocker,
  TEST_TOPICS,
  type TestPerson,
} from '../../support/factories';

import { blockerIdEnding, daysAgo, readStoredBeenThere } from './board-fixtures';

/** An added topic that staff merge into "B2B and enterprise sales". */
const EXPORT_RULES = 'export-rules';
/** An added topic that is caught in the middle of a merge into "Hiring". */
const VISA_PAPERWORK = 'visa-paperwork';

const EXPORT_CARD = blockerIdEnding(1);
const VISA_CARD = blockerIdEnding(2);

const EXPORT_ANSWER = 'Hired a customs broker for the first three shipments.';
const B2B_ANSWER = 'Asked our champion to book 15 minutes with procurement and us together.';

const MERGED_INTO = {
  id: 'b2b-enterprise',
  broadName: 'Sales',
  specificName: 'B2B and enterprise sales',
};

describe('the board after a topic was merged into another', () => {
  let ctx: TestContext;
  let staff: TestPerson;
  let earlyTapper: TestPerson;

  /** A founder of a new company, who has been through nothing yet. */
  async function newFounder(): Promise<TestPerson> {
    return insertFounder(ctx, await insertCompany(ctx));
  }

  /** Posts a blocker and closes it as solved with a shared "What helped?" line. */
  async function shareAnswer(topicId: string, whatHelped: string, days: number): Promise<void> {
    const writer = await newFounder();
    const posted = await postBlocker(ctx, writer, { topicId, at: daysAgo(ctx, days + 20) });
    await closeBlocker(ctx, writer, posted.blockerId, {
      whatHelped,
      shareWhatHelped: true,
      at: daysAgo(ctx, days),
    });
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
    staff = await insertStaff(ctx);
    await insertTopic(ctx, {
      id: EXPORT_RULES,
      broadName: 'Sales',
      specificName: 'Export rules',
      origin: 'added',
    });

    await postBlocker(ctx, await newFounder(), {
      id: EXPORT_CARD,
      topicId: EXPORT_RULES,
      headline: 'Customs paperwork is holding up the first export order',
    });
    await shareAnswer(EXPORT_RULES, EXPORT_ANSWER, 2);
    await shareAnswer(TEST_TOPICS.b2bEnterprise.id, B2B_ANSWER, 5);

    // One founder tapped the card while it was still under the topic that is merged away.
    earlyTapper = await newFounder();
    await tapBeenThere(await personContext(ctx, earlyTapper.id), { blockerId: EXPORT_CARD });

    const merged = await mergeTopic(ctx, staff, EXPORT_RULES, MERGED_INTO.id);
    expect(merged).toMatchObject({ wasMerged: true, blockersMoved: 2, sharedAnswersMoved: 1 });
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  it('shows the card under the topic it was merged into', async () => {
    const board = await getHelpBoard(await personContext(ctx, (await newFounder()).id));

    expect(board.rest.find((card) => card.blockerId === EXPORT_CARD)?.topic).toEqual(MERGED_INTO);
    expect(JSON.stringify(board)).not.toContain('Export rules');
  });

  it('keeps the card in the top group of a founder who tapped it before the merge', async () => {
    const tapperCtx = await personContext(ctx, earlyTapper.id);

    const board = await getHelpBoard(tapperCtx);

    expect(board.beenThere.map((card) => card.blockerId)).toEqual([EXPORT_CARD]);
    expect(await countBeenThereBlockers(tapperCtx)).toBe(1);
    expect((await listMyBeenThere(tapperCtx)).map((entry) => entry.topic)).toEqual([MERGED_INTO]);
  });

  it('saves an "I’ve been through this" tap under the topic the card has now', async () => {
    const helper = await newFounder();

    const result = await tapBeenThere(await personContext(ctx, helper.id), {
      blockerId: EXPORT_CARD,
    });

    expect(result).toEqual({ ok: true, value: { topic: MERGED_INTO, wasNew: true } });
    expect(await readStoredBeenThere(ctx, helper)).toMatchObject([
      { topicId: MERGED_INTO.id, source: 'tapped', sourceBlockerId: EXPORT_CARD },
    ]);
  });

  it('opens Find help for the merged topic’s id at the topic its answers moved to', async () => {
    const search = await searchSharedAnswers(await personContext(ctx, (await newFounder()).id), {
      query: null,
      topicId: EXPORT_RULES,
    });

    expect(search.topic).toMatchObject({ ...MERGED_INTO, isActive: true });
    expect(search.answers.map((answer) => answer.whatHelped)).toEqual([EXPORT_ANSWER, B2B_ANSWER]);
    expect(search.answers.map((answer) => answer.topic)).toEqual([MERGED_INTO, MERGED_INTO]);
  });

  it('finds the moved answer among the best two on the topic it was merged into, and none on the merged one', async () => {
    const founderCtx = await personContext(ctx, (await newFounder()).id);

    const best = await listBestAnswersForTopics(founderCtx, {
      topicIds: [EXPORT_RULES, MERGED_INTO.id],
    });

    expect(best).toHaveLength(1);
    expect(best[0]?.topicId).toBe(MERGED_INTO.id);
    expect(best[0]?.answers.map((answer) => answer.whatHelped)).toEqual([
      EXPORT_ANSWER,
      B2B_ANSWER,
    ]);
  });
});

describe('"I’ve been through this" in the very moment of a merge', () => {
  let ctx: TestContext;
  let staff: TestPerson;
  let helper: TestPerson;

  /**
   * Puts the topic into the state the database's trigger guards against: marked as merged while
   * a shared blocker still sits under it. No signed-in person and no job can cause this; it is
   * what a tap would meet if it read the card a moment before a merge committed.
   */
  async function markAsMergedByHand(isMerged: boolean): Promise<void> {
    await asServiceInTest(ctx.db, (sql) =>
      sql.query(
        `update network.topics
         set is_active = $2, merged_into_topic_id = $3
         where id = $1`,
        [VISA_PAPERWORK, !isMerged, isMerged ? TEST_TOPICS.hiring.id : null],
      ),
    );
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
    staff = await insertStaff(ctx);
    await insertTopic(ctx, {
      id: VISA_PAPERWORK,
      broadName: 'Talent and team',
      specificName: 'Visa paperwork',
      origin: 'added',
    });
    const asker = await insertFounder(ctx, await insertCompany(ctx));
    await postBlocker(ctx, asker, { id: VISA_CARD, topicId: VISA_PAPERWORK });
    helper = await insertFounder(ctx, await insertCompany(ctx));
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  it('is refused with a plain "try again", saves nothing, and works on the second tap', async () => {
    const helperCtx = await personContext(ctx, helper.id);

    await markAsMergedByHand(true);
    const duringTheMerge = await tapBeenThere(helperCtx, { blockerId: VISA_CARD });
    const storedAfterTheRefusal = await readStoredBeenThere(ctx, helper);
    await markAsMergedByHand(false);
    await mergeTopic(ctx, staff, VISA_PAPERWORK, TEST_TOPICS.hiring.id);
    const afterTheMerge = await tapBeenThere(helperCtx, { blockerId: VISA_CARD });

    expect(duringTheMerge).toEqual({
      ok: false,
      error: {
        code: 'conflict',
        reason: 'topic_was_merged',
        message: "This blocker's topic has just changed. Please try again.",
      },
    });
    expect(storedAfterTheRefusal).toEqual([]);
    expect(afterTheMerge).toMatchObject({
      ok: true,
      value: { topic: { id: 'hiring', specificName: 'Hiring' }, wasNew: true },
    });
    expect(await readStoredBeenThere(ctx, helper)).toMatchObject([
      { topicId: 'hiring', sourceBlockerId: VISA_CARD },
    ]);
  });
});
