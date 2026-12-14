/**
 * The journey, step 8: a founder adds a new subtopic with a blocker; it waits in the subtopic
 * pile, off Laura's main list; Volta staff add it to the list, rename it and then merge it into a
 * starting topic, and everything that hangs off the topic follows (F2, F14; spec 02 A4; spec 06
 * D3; spec 07 A3.12; ASSUMPTIONS D2 to D6, I2; Laura 20 Nov, L5; Preksha 30 Nov, migration 0015).
 *
 * Nothing is replaced: the tidy step offers the subtopic (the rule-based stand-in), the blockers
 * feature adds it with the save, the flag check keeps quiet about the pile, the staff feature
 * lists, renames and merges, and the blocker, the board, Find help, the been-there list and the
 * matching are then read through their own features.
 */

import { randomUUID } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { getMyBlocker, getMyOpenBlockersSection, setBlockerStatus } from '@/features/blockers';
import { getHelpBoard, listMyBeenThere, searchSharedAnswers, tapBeenThere } from '@/features/board';
import {
  getAddedTopicsReview,
  getStaffDashboard,
  listAddedTopic,
  mergeAddedTopic,
  renameAddedTopic,
} from '@/features/staff';
import { listActiveTopics } from '@/features/topics';

import {
  insertCoach,
  insertCompanyWithFounder,
  insertStaff,
  insertStartingTopics,
  TEST_TOPICS,
} from '../../support/factories';

import {
  asksAbout,
  createJourneyContext,
  finishCards,
  found,
  onlyEmailTo,
  postThroughMonthlyForm,
  pressNext,
  runJobNow,
  signedInAs,
  type JourneyContext,
} from './journey-fixtures';

const FIRST_HR_TEXT =
  'We still run payroll on spreadsheets and need group benefits for 14 staff. Which HR platform fits?';
const FIRST_HR_HEADLINE =
  'We still run payroll on spreadsheets and need group benefits for 14 staff';
const NEXT_HR_TEXT =
  'Our HR software cannot handle payroll in two provinces, and staff benefits are a mess.';
const WHAT_HELPED = 'We moved to one payroll provider that files in both provinces.';

/** The id the save gives the added topic: a slug of its first name. */
const ADDED_TOPIC_ID = 'hr-payroll-and-benefits';
const OFFERED = { broadName: 'Talent and team', specificName: 'HR, payroll and benefits' };
const RENAMED = { broadName: 'Talent and team', specificName: 'People operations' };
const HIRING = {
  id: TEST_TOPICS.hiring.id,
  broadName: TEST_TOPICS.hiring.broadName,
  specificName: TEST_TOPICS.hiring.specificName,
};

describe('the journey, step 8: a new topic is added, flagged, renamed and merged', () => {
  let ctx: JourneyContext;

  beforeEach(async () => {
    ctx = await createJourneyContext();
    await insertStartingTopics(ctx);
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  it('follows the subtopic from the offer on the card, through the pile and the list, to the merge, on every screen that shows it', async () => {
    const { founder: asker } = await insertCompanyWithFounder(ctx);
    const { founder: solvedOne } = await insertCompanyWithFounder(ctx);
    const { founder: tappedIt } = await insertCompanyWithFounder(ctx);
    const staff = await insertStaff(ctx);
    const coach = await insertCoach(ctx);
    const asAsker = await signedInAs(ctx, asker);
    const asSolvedOne = await signedInAs(ctx, solvedOne);
    const asTappedIt = await signedInAs(ctx, tappedIt);
    const asStaff = await signedInAs(ctx, staff);
    const asCoach = await signedInAs(ctx, coach);

    // The asker's card offers a new subtopic, and "Submit" adds it with the blocker (D2).
    const form = await pressNext(asAsker, [FIRST_HR_TEXT]);
    expect(form.preview.cards.map((card) => card.asOne.topic)).toMatchObject([
      { kind: 'nothing_fits', proposal: OFFERED },
    ]);
    expect((await listActiveTopics(asTappedIt)).map((topic) => topic.id)).not.toContain(
      ADDED_TOPIC_ID,
    );
    const [saved] = await postThroughMonthlyForm(ctx, asker, [FIRST_HR_TEXT], 'without_name');
    expect(saved).toMatchObject({
      wasNew: true,
      topicWasAdded: true,
      topic: { id: ADDED_TOPIC_ID, ...OFFERED },
    });
    const askersBlockerId = found(saved, 'the saved blocker').blockerId;

    // 30 Nov: it is the blocker's heading at once, but it waits off the main list, so no founder
    // is offered it. The next founder is offered the same new subtopic, and joins it (D3).
    expect((await listActiveTopics(asTappedIt)).map((topic) => topic.id)).not.toContain(
      ADDED_TOPIC_ID,
    );
    ctx.clock.set('2026-11-03T12:20:00.000Z');
    const nextForm = await pressNext(asSolvedOne, [NEXT_HR_TEXT]);
    expect(nextForm.preview.cards.map((card) => card.asOne.topic)).toMatchObject([
      { kind: 'nothing_fits', proposal: OFFERED },
    ]);
    const [second] = await postThroughMonthlyForm(ctx, solvedOne, [NEXT_HR_TEXT], 'with_name');
    expect(second).toMatchObject({ topicWasAdded: false, topic: { id: ADDED_TOPIC_ID } });
    const secondBlockerId = found(second, 'the second blocker').blockerId;
    ctx.clock.set('2026-11-03T12:40:00.000Z');
    const closed = await setBlockerStatus(asSolvedOne, {
      blockerId: secondBlockerId,
      status: 'solved',
      tapId: randomUUID(),
      outcome: { helpedByPersonId: null, whatHelped: WHAT_HELPED, shareWhatHelped: true },
    });
    expect(closed).toMatchObject({ ok: true, value: { changed: true } });
    expect(await tapBeenThere(asTappedIt, { blockerId: askersBlockerId })).toMatchObject({
      ok: true,
      value: { wasNew: true, topic: { id: ADDED_TOPIC_ID } },
    });

    // The week's email goes out: the founder who solved one on the topic is asked.
    ctx.clock.set('2026-11-03T13:00:00.000Z');
    expect(await runJobNow(ctx, 'weekly_digest')).toMatchObject({ asksSent: 1 });
    expect((await asksAbout(ctx, askersBlockerId)).map((ask) => ask.helperId)).toEqual([
      solvedOne.id,
    ]);

    // The daily flag check: a subtopic in the pile is never flagged on its own (30 Nov).
    ctx.connections.email.clear();
    ctx.clock.set('2026-11-04T07:00:00.000Z');
    expect(await runJobNow(ctx, 'flag_check')).toEqual({
      blockersFlagged: 0,
      newTopicsFlagged: 0,
      digestsMissedFlagged: 0,
      emailsSent: 0,
      emailsFailed: 0,
    });
    expect(ctx.connections.email.sent).toEqual([]);

    // The subtopic pile, for staff: the subtopic under its main topic, with the blocker it came from.
    const review = await getAddedTopicsReview(asStaff);
    expect(review).toMatchObject({
      newTopics: [],
      subtopicPile: [
        {
          broadName: OFFERED.broadName,
          subtopics: [
            {
              topic: { id: ADDED_TOPIC_ID, ...OFFERED },
              addedOn: '2026-11-03',
              blockerCount: 2,
              cameFrom: {
                blockerId: askersBlockerId,
                headline: FIRST_HR_HEADLINE,
                asker: { personId: asker.id },
                sharingChoice: 'without_name',
              },
            },
          ],
        },
      ],
      changes: [],
    });

    // A coach, and a founder, see no review and can change nothing.
    for (const notStaff of [asCoach, asAsker]) {
      expect(await getAddedTopicsReview(notStaff)).toEqual({
        newTopics: [],
        subtopicPile: [],
        changes: [],
      });
      expect(await listAddedTopic(notStaff, { topicId: ADDED_TOPIC_ID })).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'staff_only' },
      });
      expect(
        await renameAddedTopic(notStaff, { topicId: ADDED_TOPIC_ID, ...RENAMED }),
      ).toMatchObject({ ok: false, error: { code: 'not_allowed', reason: 'staff_only' } });
      expect(
        await mergeAddedTopic(notStaff, { topicId: ADDED_TOPIC_ID, intoTopicId: HIRING.id }),
      ).toMatchObject({ ok: false, error: { code: 'not_allowed', reason: 'staff_only' } });
    }
    expect(await getMyBlocker(asAsker, { blockerId: askersBlockerId })).toMatchObject({
      ok: true,
      value: { topic: { id: ADDED_TOPIC_ID, ...OFFERED } },
    });

    // Staff add it to the main list: every founder is now offered it, and it leaves the pile.
    ctx.clock.set('2026-11-04T08:30:00.000Z');
    expect(await listAddedTopic(asStaff, { topicId: ADDED_TOPIC_ID })).toEqual({
      ok: true,
      value: { topicId: ADDED_TOPIC_ID, wasListed: true },
    });
    expect(await listAddedTopic(asStaff, { topicId: ADDED_TOPIC_ID })).toEqual({
      ok: true,
      value: { topicId: ADDED_TOPIC_ID, wasListed: false },
    });
    expect((await listActiveTopics(asTappedIt)).map((topic) => topic.id)).toContain(ADDED_TOPIC_ID);
    expect(await getAddedTopicsReview(asStaff)).toMatchObject({
      newTopics: [],
      subtopicPile: [],
      changes: [{ kind: 'listed', topicId: ADDED_TOPIC_ID, changedByName: staff.fullName }],
    });

    // Staff rename it. The id stays, so everything under it shows the new name at once.
    ctx.clock.set('2026-11-04T09:00:00.000Z');
    expect(await renameAddedTopic(asStaff, { topicId: ADDED_TOPIC_ID, ...RENAMED })).toEqual({
      ok: true,
      value: { topic: { id: ADDED_TOPIC_ID, ...RENAMED }, changed: true },
    });
    const renamedRef = { id: ADDED_TOPIC_ID, ...RENAMED };
    expect(await getMyBlocker(asAsker, { blockerId: askersBlockerId })).toMatchObject({
      ok: true,
      value: { topic: renamedRef },
    });
    const boardAfterRename = await getHelpBoard(asTappedIt);
    expect(boardAfterRename.beenThere).toMatchObject([
      { blockerId: askersBlockerId, topic: renamedRef },
    ]);
    expect(
      await searchSharedAnswers(asTappedIt, { query: null, topicId: ADDED_TOPIC_ID }),
    ).toMatchObject({
      topic: renamedRef,
      answers: [{ whatHelped: WHAT_HELPED, topic: renamedRef }],
    });
    expect(await listMyBeenThere(asTappedIt)).toMatchObject([
      { topic: renamedRef, sources: ['tapped'] },
    ]);
    // The tidy step places the next blocker into the renamed topic: no second topic beside it.
    const afterRename = await pressNext(asTappedIt, [NEXT_HR_TEXT]);
    expect(afterRename.preview.cards.map((card) => card.asOne.topic)).toMatchObject([
      { kind: 'placed', topic: renamedRef },
    ]);
    // The asker's finished card from before the rename would still save under the same topic.
    expect(finishCards(form, 'without_name')).toHaveLength(1);

    // Staff merge it into a starting topic. What the counts say moved is what moved.
    ctx.clock.set('2026-11-04T09:30:00.000Z');
    const merge = { topicId: ADDED_TOPIC_ID, intoTopicId: HIRING.id };
    expect(await mergeAddedTopic(asStaff, merge)).toEqual({
      ok: true,
      value: {
        ...merge,
        wasMerged: true,
        blockersMoved: 2,
        sharedAnswersMoved: 1,
        beenThereMoved: 2,
        beenThereDropped: 0,
      },
    });
    expect(await mergeAddedTopic(asStaff, merge)).toMatchObject({
      ok: true,
      value: { wasMerged: false, blockersMoved: 0 },
    });

    // The blocker: under the starting topic, with the other company's answer on its card (F4).
    expect(await getMyBlocker(asAsker, { blockerId: askersBlockerId })).toMatchObject({
      ok: true,
      value: { topic: HIRING, headline: FIRST_HR_HEADLINE, status: 'open' },
    });
    expect((await getMyOpenBlockersSection(asAsker)).cards).toMatchObject([
      {
        blockerId: askersBlockerId,
        topic: HIRING,
        bestAnswers: [{ whatHelped: WHAT_HELPED, topic: HIRING }],
      },
    ]);
    // The board: the card is under the starting topic, and still in the "been through" group of
    // the founder who tapped it under the old one.
    const boardAfterMerge = await getHelpBoard(asTappedIt);
    expect(boardAfterMerge.beenThere).toMatchObject([
      { blockerId: askersBlockerId, topic: HIRING },
    ]);
    expect(boardAfterMerge.rest).toEqual([]);
    expect(await listMyBeenThere(asTappedIt)).toMatchObject([
      { topic: HIRING, sources: ['tapped'] },
    ]);
    expect(await listMyBeenThere(asSolvedOne)).toMatchObject([
      { topic: HIRING, sources: ['solved'] },
    ]);
    // Find help: by the starting topic, and by the old id from a page left open across the merge.
    for (const topicId of [HIRING.id, ADDED_TOPIC_ID]) {
      expect(await searchSharedAnswers(asTappedIt, { query: null, topicId })).toMatchObject({
        topic: HIRING,
        answers: [{ whatHelped: WHAT_HELPED, topic: HIRING }],
      });
    }
    // The list: the merged topic is gone from it, for founders and for staff.
    expect((await listActiveTopics(asTappedIt)).map((topic) => topic.id)).not.toContain(
      ADDED_TOPIC_ID,
    );
    expect((await getStaffDashboard(asStaff)).addedTopics).toEqual([]);
    const reviewAfter = await getAddedTopicsReview(asStaff);
    expect(reviewAfter.newTopics).toEqual([]);
    expect(reviewAfter.subtopicPile).toEqual([]);
    expect(reviewAfter.changes).toMatchObject([
      {
        kind: 'merged',
        topicId: ADDED_TOPIC_ID,
        from: RENAMED,
        intoTopicId: HIRING.id,
        changedByName: staff.fullName,
      },
      {
        kind: 'renamed',
        topicId: ADDED_TOPIC_ID,
        from: OFFERED,
        to: RENAMED,
        changedByName: staff.fullName,
      },
      { kind: 'listed', topicId: ADDED_TOPIC_ID, changedByName: staff.fullName },
    ]);
    expect(
      (await getStaffDashboard(asStaff)).blockers.map((row) => [row.blockerId, row.topic.id]),
    ).toEqual(
      expect.arrayContaining([
        [askersBlockerId, HIRING.id],
        [secondBlockerId, HIRING.id],
      ]) as unknown,
    );

    // Matching follows too: the next weekly run asks the founder whose tap moved with the merge.
    ctx.connections.email.clear();
    ctx.clock.set('2026-11-10T13:00:00.000Z');
    expect(await runJobNow(ctx, 'weekly_digest')).toMatchObject({ asksSent: 1 });
    expect((await asksAbout(ctx, askersBlockerId)).map((ask) => ask.helperId)).toEqual([
      solvedOne.id,
      tappedIt.id,
    ]);
    expect(onlyEmailTo(ctx, tappedIt).textBody).toContain(
      'Why you: you tapped "I\'ve been through this" on "Hiring" in',
    );
    // Nothing more for staff to be told: the merged topic is not flagged again.
    ctx.connections.email.clear();
    ctx.clock.set('2026-11-11T07:00:00.000Z');
    expect(await runJobNow(ctx, 'flag_check')).toMatchObject({
      newTopicsFlagged: 0,
      emailsSent: 0,
    });
  });
});
