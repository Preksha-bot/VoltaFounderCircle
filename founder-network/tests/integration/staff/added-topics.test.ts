/**
 * Topics and subtopics waiting off Laura's main list, through the staff service and against a
 * real (in-memory) database: the review for staff ("New topics" and "Subtopic pile"), adding to
 * the list, the rename and the merge (F14; ASSUMPTIONS D2 to D6, B12; Laura 20 Nov, L5; Laura's
 * main list, 30 Nov).
 *
 * Adding to the list, the rename and the merge go through the database's own functions as the
 * person, so every refusal below is the database's, translated. The features the staff service imports for the
 * flag check and for a blocker's page are replaced (`phase2-build-kit/CONTRACTS.md`, section 0,
 * rule 3); the topics feature is the real one.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { PersonContext } from '@/app-context/types';
import {
  getAddedTopicsReview,
  getStaffDashboard,
  listAddedTopic,
  mergeAddedTopic,
  renameAddedTopic,
  type AddedTopicForReview,
  type AddedTopicsReview,
} from '@/features/staff';
import { listActiveTopics } from '@/features/topics';
import { addDays } from '@/lib/clock';

import {
  createTestContext,
  personContext,
  TEST_NOW,
  type TestContext,
} from '../../support/context';
import {
  closeBlocker,
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  insertWaitingTopic,
  postBlocker,
  TEST_TOPICS,
  type TestPerson,
} from '../../support/factories';

import { countTopicChanges, readBlockerTopics, readTopic } from './staff-fixtures';

vi.mock('@/features/digest', () => ({ lastDigestDueAt: vi.fn() }));
vi.mock('@/features/matching', () => ({ isoWeekOf: vi.fn() }));
vi.mock('@/features/help', () => ({ getHelpInFullForStaff: vi.fn() }));

const NOW = new Date(TEST_NOW);
/** A topic of the main list: what a founder types under it waits in the subtopic pile. */
const BROAD = 'Talent and team';
/**
 * A topic no row of the main list has: what a founder types under it is a new topic. A fresh one
 * per test, so a test that adds one to the list changes nothing for another.
 */
function aNewTopicName(): string {
  newTopicNamesMade += 1;
  return `Robotics ${newTopicNamesMade}`;
}
const NOTHING_TO_REVIEW: AddedTopicsReview = { newTopics: [], subtopicPile: [], changes: [] };

let ctx: TestContext;
let staff: TestPerson;
let coach: TestPerson;
let founder: TestPerson;
let secondFounder: TestPerson;
let topicsMade = 0;
let newTopicNamesMade = 0;

function asPersonOf(person: TestPerson): Promise<PersonContext> {
  return personContext(ctx, person.id);
}

/**
 * A subtopic a founder adds with a blocker, as the app's save does it: under `broadName`, a topic
 * of the main list by default, so it waits in the pile. Returns both ids.
 */
async function topicAddedWithBlocker(
  poster: TestPerson,
  headline: string,
  broadName: string = BROAD,
): Promise<{ readonly topicId: string; readonly blockerId: string; readonly name: string }> {
  topicsMade += 1;
  const name = `Made-up topic ${topicsMade}`;
  const posted = await postBlocker(ctx, poster, {
    newTopic: { broadName, specificName: name },
    headline,
  });
  return { topicId: posted.topicId, blockerId: posted.blockerId, name };
}

/** Every waiting row the review shows, new topics first, then the pile. */
function entriesOf(review: AddedTopicsReview): AddedTopicForReview[] {
  return [...review.newTopics, ...review.subtopicPile.flatMap((group) => group.subtopics)];
}

/** The review's entry for one row, in whichever section it is. */
function entryFor(review: AddedTopicsReview, topicId: string): AddedTopicForReview | undefined {
  return entriesOf(review).find((entry) => entry.topic.id === topicId);
}

/** Which section the review puts a row in, and under which topic for the pile. */
function sectionOf(review: AddedTopicsReview, topicId: string): string {
  if (review.newTopics.some((entry) => entry.topic.id === topicId)) return 'new topics';
  const group = review.subtopicPile.find((candidate) =>
    candidate.subtopics.some((entry) => entry.topic.id === topicId),
  );
  return group === undefined ? 'neither' : `pile, under ${group.broadName}`;
}

/** A founder of a new company: a company may hold only four open blockers. */
async function newFounder(): Promise<TestPerson> {
  return insertFounder(ctx, await insertCompany(ctx));
}

beforeAll(async () => {
  ctx = await createTestContext();
  await insertStartingTopics(ctx);
  staff = await insertStaff(ctx, 'Laura Okafor');
  coach = await insertCoach(ctx);
  founder = await insertFounder(ctx, await insertCompany(ctx, { name: 'Brightwater AI' }), {
    fullName: 'Mei Tanaka',
  });
  secondFounder = await newFounder();
});

afterAll(async () => {
  await ctx.db.close();
});

describe('the review of topics waiting off the main list (D4, D5; L5; 30 Nov)', () => {
  it('lists each waiting row with the blocker it came from: the earliest under it', async () => {
    ctx.clock.set(addDays(NOW, -3));
    const added = await topicAddedWithBlocker(founder, 'Payroll provider dropped us');
    ctx.clock.set(addDays(NOW, -1));
    await postBlocker(ctx, secondFounder, {
      topicId: added.topicId,
      headline: 'A later blocker under the same topic',
    });
    ctx.clock.set(NOW);

    const review = await getAddedTopicsReview(await asPersonOf(staff));

    expect(entryFor(review, added.topicId)).toEqual({
      topic: { id: added.topicId, broadName: BROAD, specificName: added.name },
      addedOn: '2026-11-17',
      cameFrom: {
        blockerId: added.blockerId,
        headline: 'Payroll provider dropped us',
        asker: { personId: founder.id, fullName: 'Mei Tanaka', companyName: 'Brightwater AI' },
        sharingChoice: 'without_name',
        postedAt: addDays(NOW, -3),
      },
      blockerCount: 2,
    });
  });

  it('counts closed blockers under a topic too: a merge would move them', async () => {
    const poster = await newFounder();
    const added = await topicAddedWithBlocker(poster, 'Benefits broker went quiet');
    await closeBlocker(ctx, poster, added.blockerId);

    const review = await getAddedTopicsReview(await asPersonOf(staff));

    expect(entryFor(review, added.topicId)).toMatchObject({
      cameFrom: { blockerId: added.blockerId },
      blockerCount: 1,
    });
  });

  it('shows a topic with no blocker under it as having come from none', async () => {
    const topicId = await insertWaitingTopic(ctx, {
      id: 'seeded-added-topic',
      broadName: BROAD,
      specificName: 'Seeded as added',
    });

    const review = await getAddedTopicsReview(await asPersonOf(staff));

    expect(entryFor(review, topicId)).toMatchObject({
      cameFrom: null,
      blockerCount: 0,
    });
  });

  it('never lists a topic of the starting list', async () => {
    const review = await getAddedTopicsReview(await asPersonOf(staff));

    const ids = entriesOf(review).map((entry) => entry.topic.id);
    expect(ids).not.toContain(TEST_TOPICS.firstCustomer.id);
    expect(ids).not.toContain(TEST_TOPICS.somethingElse.id);
  });

  it('gives a coach and a founder nothing: no topic, no source blocker, no change', async () => {
    await topicAddedWithBlocker(await newFounder(), 'Only staff see where this came from');

    expect(await getAddedTopicsReview(await asPersonOf(coach))).toEqual(NOTHING_TO_REVIEW);
    expect(await getAddedTopicsReview(await asPersonOf(founder))).toEqual(NOTHING_TO_REVIEW);
  });

  it('puts a typed topic in "New topics" and a subtopic of a main-list topic in the pile, under that topic', async () => {
    const typed = await topicAddedWithBlocker(
      await newFounder(),
      'Arm keeps drifting',
      aNewTopicName(),
    );
    const subtopic = await topicAddedWithBlocker(await newFounder(), 'Payroll in two provinces');

    const review = await getAddedTopicsReview(await asPersonOf(staff));

    expect(sectionOf(review, typed.topicId)).toBe('new topics');
    expect(sectionOf(review, subtopic.topicId)).toBe(`pile, under ${BROAD}`);
  });

  it('puts a subtopic typed with the topic’s name in other capitals in the pile, under the list’s spelling', async () => {
    const subtopic = await topicAddedWithBlocker(
      await newFounder(),
      'Equity for a first hire',
      '  talent AND team ',
    );

    const review = await getAddedTopicsReview(await asPersonOf(staff));

    expect(sectionOf(review, subtopic.topicId)).toBe(`pile, under ${BROAD}`);
    expect(entryFor(review, subtopic.topicId)?.topic.broadName).toBe(BROAD);
  });

  it('lists new topics oldest first', async () => {
    const topicName = aNewTopicName();
    ctx.clock.set(addDays(NOW, -5));
    const older = await topicAddedWithBlocker(await newFounder(), 'Older new topic', topicName);
    ctx.clock.set(addDays(NOW, -1));
    const newer = await topicAddedWithBlocker(await newFounder(), 'Newer new topic', topicName);
    ctx.clock.set(NOW);

    const review = await getAddedTopicsReview(await asPersonOf(staff));

    const ids = review.newTopics.map((entry) => entry.topic.id);
    expect(ids.indexOf(older.topicId)).toBeLessThan(ids.indexOf(newer.topicId));
  });

  it('puts the most used subtopics of a topic first in the pile', async () => {
    const once = await topicAddedWithBlocker(await newFounder(), 'Used once');
    const twice = await topicAddedWithBlocker(await newFounder(), 'Used twice');
    await postBlocker(ctx, await newFounder(), { topicId: twice.topicId });

    const review = await getAddedTopicsReview(await asPersonOf(staff));

    const ids = (
      review.subtopicPile.find((group) => group.broadName === BROAD)?.subtopics ?? []
    ).map((entry) => entry.topic.id);
    expect(ids.indexOf(twice.topicId)).toBeLessThan(ids.indexOf(once.topicId));
  });

  it('leaves a row on the main list out of both sections', async () => {
    const added = await topicAddedWithBlocker(await newFounder(), 'Soon on the main list');
    const staffCtx = await asPersonOf(staff);
    await listAddedTopic(staffCtx, { topicId: added.topicId });

    const review = await getAddedTopicsReview(staffCtx);

    expect(sectionOf(review, added.topicId)).toBe('neither');
  });
});

describe('adding a waiting topic to the main list (30 Nov)', () => {
  it('adds it to the main list, which founders and the AI step are offered, and logs who and when', async () => {
    const topicName = aNewTopicName();
    const added = await topicAddedWithBlocker(
      await newFounder(),
      'Lab will not certify',
      topicName,
    );
    const staffCtx = await asPersonOf(staff);
    ctx.clock.set(addDays(NOW, 1));

    const result = await listAddedTopic(staffCtx, { topicId: added.topicId });
    const review = await getAddedTopicsReview(staffCtx);
    const mainList = await listActiveTopics(await asPersonOf(founder));
    ctx.clock.set(NOW);

    expect(result).toEqual({ ok: true, value: { topicId: added.topicId, wasListed: true } });
    expect(await readTopic(ctx, added.topicId)).toMatchObject({ is_listed: true, is_active: true });
    expect(mainList.map((topic) => topic.id)).toContain(added.topicId);
    expect(review.changes.find((change) => change.topicId === added.topicId)).toEqual({
      kind: 'listed',
      topicId: added.topicId,
      topic: { broadName: topicName, specificName: added.name },
      changedByName: 'Laura Okafor',
      changedAt: addDays(NOW, 1),
    });
    expect(await readBlockerTopics(ctx, [added.blockerId])).toEqual({
      [added.blockerId]: added.topicId,
    });
  });

  it('changes nothing and logs nothing on a second press', async () => {
    const added = await topicAddedWithBlocker(await newFounder(), 'Pressed twice', aNewTopicName());
    const staffCtx = await asPersonOf(staff);

    const first = await listAddedTopic(staffCtx, { topicId: added.topicId });
    const changesAfterFirst = await countTopicChanges(ctx);
    const second = await listAddedTopic(staffCtx, { topicId: added.topicId });

    expect(first).toEqual({ ok: true, value: { topicId: added.topicId, wasListed: true } });
    expect(second).toEqual({ ok: true, value: { topicId: added.topicId, wasListed: false } });
    expect(await countTopicChanges(ctx)).toBe(changesAfterFirst);
  });

  it('moves the other rows waiting under a new topic to the pile once it is on the list', async () => {
    const topicName = aNewTopicName();
    const first = await topicAddedWithBlocker(await newFounder(), 'Airspace permit', topicName);
    const sibling = await topicAddedWithBlocker(await newFounder(), 'Battery shipping', topicName);
    const staffCtx = await asPersonOf(staff);
    const before = await getAddedTopicsReview(staffCtx);

    await listAddedTopic(staffCtx, { topicId: first.topicId });

    const after = await getAddedTopicsReview(staffCtx);
    expect(sectionOf(before, sibling.topicId)).toBe('new topics');
    expect(sectionOf(after, sibling.topicId)).toBe(`pile, under ${topicName}`);
    expect(sectionOf(after, first.topicId)).toBe('neither');
  });

  it('says a topic of the starting list is on the list already, and logs nothing', async () => {
    const changesBefore = await countTopicChanges(ctx);

    const result = await listAddedTopic(await asPersonOf(staff), {
      topicId: TEST_TOPICS.firstCustomer.id,
    });

    expect(result).toEqual({
      ok: true,
      value: { topicId: TEST_TOPICS.firstCustomer.id, wasListed: false },
    });
    expect(await countTopicChanges(ctx)).toBe(changesBefore);
  });

  it('refuses a row that was merged away as no longer in use', async () => {
    const added = await topicAddedWithBlocker(await newFounder(), 'Merged before listing');
    const staffCtx = await asPersonOf(staff);
    await mergeAddedTopic(staffCtx, { topicId: added.topicId, intoTopicId: TEST_TOPICS.hiring.id });

    const result = await listAddedTopic(staffCtx, { topicId: added.topicId });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'conflict', reason: 'topic_not_active' },
    });
    expect(await readTopic(ctx, added.topicId)).toMatchObject({ is_listed: false });
  });

  it('refuses an unknown topic id, and one that is not a topic id, as not found', async () => {
    const staffCtx = await asPersonOf(staff);

    const unknown = await listAddedTopic(staffCtx, { topicId: 'no-such-topic' });
    const notAnId = await listAddedTopic(staffCtx, { topicId: 'Not A Slug!' });

    for (const result of [unknown, notAnId]) {
      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_found', reason: 'topic_not_found' },
      });
    }
  });

  it('refuses a coach and a founder with "staff only", and lists nothing', async () => {
    const added = await topicAddedWithBlocker(await newFounder(), 'Staff only may list this');
    const changesBefore = await countTopicChanges(ctx);

    const asCoach = await listAddedTopic(await asPersonOf(coach), { topicId: added.topicId });
    const asFounder = await listAddedTopic(await asPersonOf(founder), { topicId: added.topicId });

    for (const result of [asCoach, asFounder]) {
      expect(result).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'staff_only' },
      });
    }
    expect(await readTopic(ctx, added.topicId)).toMatchObject({ is_listed: false });
    expect(await countTopicChanges(ctx)).toBe(changesBefore);
  });

  it('is refused by the database too when the context wrongly says "staff" (spec 08 H6)', async () => {
    const added = await topicAddedWithBlocker(await newFounder(), 'The database checks the role');
    const coachCtx = await asPersonOf(coach);
    const forged: PersonContext = { ...coachCtx, person: { ...coachCtx.person, role: 'staff' } };

    const result = await listAddedTopic(forged, { topicId: added.topicId });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'not_allowed', reason: 'staff_only' },
    });
    expect(await readTopic(ctx, added.topicId)).toMatchObject({ is_listed: false });
  });
});

describe('renaming an added topic (D2, D3, D6; L5)', () => {
  it('renames the topic, keeps its id, and logs who changed it and when', async () => {
    const added = await topicAddedWithBlocker(await newFounder(), 'Contractor or employee?');
    ctx.clock.set(addDays(NOW, 1));

    const result = await renameAddedTopic(await asPersonOf(staff), {
      topicId: added.topicId,
      broadName: 'Legal',
      specificName: 'Contractors and employees',
    });
    const review = await getAddedTopicsReview(await asPersonOf(staff));
    ctx.clock.set(NOW);

    expect(result).toEqual({
      ok: true,
      value: {
        topic: { id: added.topicId, broadName: 'Legal', specificName: 'Contractors and employees' },
        changed: true,
      },
    });
    expect(await readBlockerTopics(ctx, [added.blockerId])).toEqual({
      [added.blockerId]: added.topicId,
    });
    expect(entryFor(review, added.topicId)?.topic).toEqual({
      id: added.topicId,
      broadName: 'Legal',
      specificName: 'Contractors and employees',
    });
    // 'Legal' is no topic of the main list: renamed under it, the row is a new topic, still waiting.
    expect(sectionOf(review, added.topicId)).toBe('new topics');
    expect(await readTopic(ctx, added.topicId)).toMatchObject({ is_listed: false });
    // Other tests in this file write changes too, some dated later: find this topic's own.
    expect(review.changes.find((change) => change.topicId === added.topicId)).toEqual({
      kind: 'renamed',
      topicId: added.topicId,
      from: { broadName: BROAD, specificName: added.name },
      to: { broadName: 'Legal', specificName: 'Contractors and employees' },
      changedByName: 'Laura Okafor',
      changedAt: addDays(NOW, 1),
    });
  });

  it('tidies the names: trimmed, spaces collapsed, the broad name spelt as the list spells it', async () => {
    const added = await topicAddedWithBlocker(await newFounder(), 'Visa for a first hire');

    const result = await renameAddedTopic(await asPersonOf(staff), {
      topicId: added.topicId,
      broadName: '  talent AND team ',
      specificName: '  Work   permits ',
    });

    expect(result).toMatchObject({
      ok: true,
      value: { topic: { broadName: BROAD, specificName: 'Work permits' }, changed: true },
    });
  });

  it('changes nothing and logs nothing on a second press', async () => {
    const added = await topicAddedWithBlocker(await newFounder(), 'Equity for early staff');
    const staffCtx = await asPersonOf(staff);
    const names = { topicId: added.topicId, broadName: BROAD, specificName: 'Equity for staff' };

    const first = await renameAddedTopic(staffCtx, names);
    const changesAfterFirst = await countTopicChanges(ctx);
    const second = await renameAddedTopic(staffCtx, names);

    expect(first).toMatchObject({ ok: true, value: { changed: true } });
    expect(second).toEqual({
      ok: true,
      value: {
        topic: { id: added.topicId, broadName: BROAD, specificName: 'Equity for staff' },
        changed: false,
      },
    });
    expect(await countTopicChanges(ctx)).toBe(changesAfterFirst);
  });

  it('refuses a name another topic has, whatever its capitals and spacing', async () => {
    const added = await topicAddedWithBlocker(await newFounder(), 'Our first enterprise deal');

    const result = await renameAddedTopic(await asPersonOf(staff), {
      topicId: added.topicId,
      broadName: 'Sales',
      specificName: `  ${TEST_TOPICS.firstCustomer.specificName.toUpperCase()} `,
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'conflict', reason: 'topic_name_taken' },
    });
    expect(await readTopic(ctx, added.topicId)).toMatchObject({ specific_name: added.name });
  });

  it('refuses a name a merged topic still holds, without saying it is on the list', async () => {
    const merged = await topicAddedWithBlocker(await newFounder(), 'Merged away first');
    const kept = await topicAddedWithBlocker(await newFounder(), 'Kept on the list');
    const staffCtx = await asPersonOf(staff);
    await mergeAddedTopic(staffCtx, {
      topicId: merged.topicId,
      intoTopicId: TEST_TOPICS.firstCustomer.id,
    });

    const result = await renameAddedTopic(staffCtx, {
      topicId: kept.topicId,
      broadName: BROAD,
      specificName: merged.name,
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'conflict', reason: 'topic_name_taken' },
    });
    expect(result.ok ? '' : result.error.message).not.toMatch(/on the list/i);
  });

  it.each([
    ['an empty name', { broadName: BROAD, specificName: '   ' }],
    ['an empty broad name', { broadName: '', specificName: 'Something' }],
    ['a name longer than 80 characters', { broadName: BROAD, specificName: 'x'.repeat(81) }],
  ])('refuses %s as "name invalid"', async (_what, names) => {
    const added = await topicAddedWithBlocker(await newFounder(), 'A blocker with a new topic');

    const result = await renameAddedTopic(await asPersonOf(staff), {
      topicId: added.topicId,
      ...names,
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'invalid_input', reason: 'topic_name_invalid' },
    });
  });

  it('refuses a topic id that is not a topic id as "name invalid", and an unknown one as "not found"', async () => {
    const staffCtx = await asPersonOf(staff);
    const names = { broadName: BROAD, specificName: 'Anything' };

    const notAnId = await renameAddedTopic(staffCtx, { topicId: 'Not A Slug!', ...names });
    const unknown = await renameAddedTopic(staffCtx, { topicId: 'no-such-topic', ...names });

    expect(notAnId).toMatchObject({ ok: false, error: { reason: 'topic_name_invalid' } });
    expect(unknown).toMatchObject({
      ok: false,
      error: { code: 'not_found', reason: 'topic_not_found' },
    });
  });

  it('refuses to rename a topic of the starting list, and "Something else"', async () => {
    const staffCtx = await asPersonOf(staff);
    const names = { broadName: 'Sales', specificName: 'Renamed by mistake' };

    const starting = await renameAddedTopic(staffCtx, {
      topicId: TEST_TOPICS.firstCustomer.id,
      ...names,
    });
    const catchAll = await renameAddedTopic(staffCtx, {
      topicId: TEST_TOPICS.somethingElse.id,
      ...names,
    });

    expect(starting).toMatchObject({
      ok: false,
      error: { code: 'conflict', reason: 'starting_topic_is_fixed' },
    });
    expect(catchAll).toMatchObject({ ok: false, error: { reason: 'starting_topic_is_fixed' } });
    expect(await readTopic(ctx, TEST_TOPICS.firstCustomer.id)).toMatchObject({
      specific_name: TEST_TOPICS.firstCustomer.specificName,
    });
  });

  it('refuses a coach and a founder with "staff only", and changes nothing', async () => {
    const added = await topicAddedWithBlocker(await newFounder(), 'Staff only may rename this');
    const input = { topicId: added.topicId, broadName: BROAD, specificName: 'Renamed by a coach' };
    const changesBefore = await countTopicChanges(ctx);

    const asCoach = await renameAddedTopic(await asPersonOf(coach), input);
    const asFounder = await renameAddedTopic(await asPersonOf(founder), input);

    expect(asCoach).toMatchObject({
      ok: false,
      error: { code: 'not_allowed', reason: 'staff_only' },
    });
    expect(asFounder).toMatchObject({
      ok: false,
      error: { code: 'not_allowed', reason: 'staff_only' },
    });
    expect(await readTopic(ctx, added.topicId)).toMatchObject({ specific_name: added.name });
    expect(await countTopicChanges(ctx)).toBe(changesBefore);
  });

  it('is refused by the database too when the context wrongly says "staff" (spec 08 H6)', async () => {
    const added = await topicAddedWithBlocker(await newFounder(), 'The database checks the role');
    const coachCtx = await asPersonOf(coach);
    const forged: PersonContext = { ...coachCtx, person: { ...coachCtx.person, role: 'staff' } };

    const result = await renameAddedTopic(forged, {
      topicId: added.topicId,
      broadName: BROAD,
      specificName: 'Renamed with a forged role',
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'not_allowed', reason: 'staff_only' },
    });
    expect(await readTopic(ctx, added.topicId)).toMatchObject({ specific_name: added.name });
  });
});

describe('merging an added topic into another (D5, D6; B12; L5)', () => {
  it('moves what the counts say, makes the merged topic inactive and logs the merge', async () => {
    const poster = await newFounder();
    const added = await topicAddedWithBlocker(poster, 'Open blocker under the new topic');
    const second = await postBlocker(ctx, await newFounder(), { topicId: added.topicId });
    const closedPoster = await newFounder();
    const closed = await postBlocker(ctx, closedPoster, { topicId: added.topicId });
    await closeBlocker(ctx, closedPoster, closed.blockerId, {
      whatHelped: 'We asked two founders who had done it.',
      shareWhatHelped: true,
    });
    const staffCtx = await asPersonOf(staff);
    const into = TEST_TOPICS.hiring;

    const result = await mergeAddedTopic(staffCtx, {
      topicId: added.topicId,
      intoTopicId: into.id,
    });

    expect(result).toEqual({
      ok: true,
      value: {
        topicId: added.topicId,
        intoTopicId: into.id,
        wasMerged: true,
        blockersMoved: 3,
        sharedAnswersMoved: 1,
        // The closed blocker left its poster a "solved" been-there record under the topic.
        beenThereMoved: 1,
        beenThereDropped: 0,
      },
    });
    expect(
      await readBlockerTopics(ctx, [added.blockerId, second.blockerId, closed.blockerId]),
    ).toEqual({
      [added.blockerId]: into.id,
      [second.blockerId]: into.id,
      [closed.blockerId]: into.id,
    });
    expect(await readTopic(ctx, added.topicId)).toMatchObject({
      is_active: false,
      merged_into_topic_id: into.id,
    });
    const review = await getAddedTopicsReview(staffCtx);
    expect(review.changes.find((change) => change.topicId === added.topicId)).toMatchObject({
      kind: 'merged',
      topicId: added.topicId,
      from: { broadName: BROAD, specificName: added.name },
      intoTopicId: into.id,
      into: { broadName: into.broadName, specificName: into.specificName },
      changedByName: 'Laura Okafor',
    });
  });

  it('takes the merged topic off the review, the dashboard’s waiting topics and the pick list', async () => {
    const added = await topicAddedWithBlocker(await newFounder(), 'This topic will leave the list');
    const staffCtx = await asPersonOf(staff);
    const before = await getStaffDashboard(staffCtx);

    await mergeAddedTopic(staffCtx, {
      topicId: added.topicId,
      intoTopicId: TEST_TOPICS.hiring.id,
    });

    const after = await getStaffDashboard(staffCtx);
    const review = await getAddedTopicsReview(staffCtx);
    const active = await listActiveTopics(staffCtx);
    expect(before.addedTopics.map((entry) => entry.topic.id)).toContain(added.topicId);
    expect(after.addedTopics.map((entry) => entry.topic.id)).not.toContain(added.topicId);
    expect(entriesOf(review).map((entry) => entry.topic.id)).not.toContain(added.topicId);
    expect(active.map((topic) => topic.id)).not.toContain(added.topicId);
    expect(after.blockers.find((row) => row.blockerId === added.blockerId)?.topic).toEqual({
      id: TEST_TOPICS.hiring.id,
      broadName: TEST_TOPICS.hiring.broadName,
      specificName: TEST_TOPICS.hiring.specificName,
    });
  });

  it('moves nothing and logs nothing on a second press', async () => {
    const added = await topicAddedWithBlocker(await newFounder(), 'Merged once, pressed twice');
    const staffCtx = await asPersonOf(staff);
    const input = { topicId: added.topicId, intoTopicId: TEST_TOPICS.hiring.id };

    const first = await mergeAddedTopic(staffCtx, input);
    const changesAfterFirst = await countTopicChanges(ctx);
    const second = await mergeAddedTopic(staffCtx, input);

    expect(first).toMatchObject({ ok: true, value: { wasMerged: true, blockersMoved: 1 } });
    expect(second).toEqual({
      ok: true,
      value: {
        ...input,
        wasMerged: false,
        blockersMoved: 0,
        sharedAnswersMoved: 0,
        beenThereMoved: 0,
        beenThereDropped: 0,
      },
    });
    expect(await countTopicChanges(ctx)).toBe(changesAfterFirst);
  });

  it('merges into another added topic and into "Something else"', async () => {
    const first = await topicAddedWithBlocker(await newFounder(), 'Goes into an added topic');
    const second = await topicAddedWithBlocker(await newFounder(), 'Takes the first, then goes on');
    const staffCtx = await asPersonOf(staff);

    const intoAdded = await mergeAddedTopic(staffCtx, {
      topicId: first.topicId,
      intoTopicId: second.topicId,
    });
    const intoCatchAll = await mergeAddedTopic(staffCtx, {
      topicId: second.topicId,
      intoTopicId: TEST_TOPICS.somethingElse.id,
    });

    expect(intoAdded).toMatchObject({ ok: true, value: { wasMerged: true, blockersMoved: 1 } });
    expect(intoCatchAll).toMatchObject({ ok: true, value: { wasMerged: true, blockersMoved: 2 } });
    expect(await readBlockerTopics(ctx, [first.blockerId, second.blockerId])).toEqual({
      [first.blockerId]: TEST_TOPICS.somethingElse.id,
      [second.blockerId]: TEST_TOPICS.somethingElse.id,
    });
  });

  it('shows, after a topic was merged INTO an added topic, the earliest blocker now under it: the known limit', async () => {
    ctx.clock.set(addDays(NOW, -6));
    const older = await topicAddedWithBlocker(await newFounder(), 'Arrives with the merge');
    ctx.clock.set(addDays(NOW, -2));
    const kept = await topicAddedWithBlocker(await newFounder(), 'The kept topic’s own blocker');
    ctx.clock.set(NOW);
    const staffCtx = await asPersonOf(staff);

    await mergeAddedTopic(staffCtx, { topicId: older.topicId, intoTopicId: kept.topicId });

    const review = await getAddedTopicsReview(staffCtx);
    // `docs/database.md`, section 8: "came from" is worked out, never stored, so the blocker
    // that arrived with the merge is now the earliest under the kept topic. The screen says so.
    expect(entryFor(review, kept.topicId)).toMatchObject({
      cameFrom: { blockerId: older.blockerId, headline: 'Arrives with the merge' },
      blockerCount: 2,
    });
    expect(entriesOf(review).map((entry) => entry.topic.id)).not.toContain(older.topicId);
  });

  it('refuses to merge a topic into itself, and an id that is not a topic id', async () => {
    const added = await topicAddedWithBlocker(await newFounder(), 'Cannot merge into itself');
    const staffCtx = await asPersonOf(staff);

    const intoItself = await mergeAddedTopic(staffCtx, {
      topicId: added.topicId,
      intoTopicId: added.topicId,
    });
    const notAnId = await mergeAddedTopic(staffCtx, {
      topicId: added.topicId,
      intoTopicId: 'Not A Slug!',
    });

    expect(intoItself).toMatchObject({
      ok: false,
      error: { code: 'invalid_input', reason: 'topic_merge_needs_two_topics' },
    });
    expect(notAnId).toMatchObject({
      ok: false,
      error: { code: 'invalid_input', reason: 'topic_merge_needs_two_topics' },
    });
    expect(await readTopic(ctx, added.topicId)).toMatchObject({ is_active: true });
  });

  it('refuses to merge away a topic of the starting list, or into a topic that does not exist', async () => {
    const added = await topicAddedWithBlocker(await newFounder(), 'Nowhere to merge into');
    const staffCtx = await asPersonOf(staff);

    const startingAway = await mergeAddedTopic(staffCtx, {
      topicId: TEST_TOPICS.firstCustomer.id,
      intoTopicId: added.topicId,
    });
    const intoNothing = await mergeAddedTopic(staffCtx, {
      topicId: added.topicId,
      intoTopicId: 'no-such-topic',
    });

    expect(startingAway).toMatchObject({
      ok: false,
      error: { code: 'conflict', reason: 'starting_topic_is_fixed' },
    });
    expect(intoNothing).toMatchObject({
      ok: false,
      error: { code: 'not_found', reason: 'topic_not_found' },
    });
    expect(await readTopic(ctx, TEST_TOPICS.firstCustomer.id)).toMatchObject({ is_active: true });
  });

  it('refuses to merge into a topic that was itself merged away, and to rename it', async () => {
    const gone = await topicAddedWithBlocker(await newFounder(), 'Merged away already');
    const other = await topicAddedWithBlocker(await newFounder(), 'Still on the list');
    const staffCtx = await asPersonOf(staff);
    await mergeAddedTopic(staffCtx, {
      topicId: gone.topicId,
      intoTopicId: TEST_TOPICS.hiring.id,
    });

    const intoGone = await mergeAddedTopic(staffCtx, {
      topicId: other.topicId,
      intoTopicId: gone.topicId,
    });
    const renameGone = await renameAddedTopic(staffCtx, {
      topicId: gone.topicId,
      broadName: BROAD,
      specificName: 'Back from the dead',
    });

    expect(intoGone).toMatchObject({
      ok: false,
      error: { code: 'conflict', reason: 'topic_not_active' },
    });
    expect(renameGone).toMatchObject({
      ok: false,
      error: { code: 'conflict', reason: 'topic_not_active' },
    });
    expect(await readBlockerTopics(ctx, [other.blockerId])).toEqual({
      [other.blockerId]: other.topicId,
    });
  });

  it('refuses a coach and a founder with "staff only", and moves nothing', async () => {
    const added = await topicAddedWithBlocker(await newFounder(), 'Staff only may merge this');
    const input = { topicId: added.topicId, intoTopicId: TEST_TOPICS.hiring.id };

    const asCoach = await mergeAddedTopic(await asPersonOf(coach), input);
    const asFounder = await mergeAddedTopic(await asPersonOf(founder), input);

    expect(asCoach).toMatchObject({
      ok: false,
      error: { code: 'not_allowed', reason: 'staff_only' },
    });
    expect(asFounder).toMatchObject({
      ok: false,
      error: { code: 'not_allowed', reason: 'staff_only' },
    });
    expect(await readTopic(ctx, added.topicId)).toMatchObject({ is_active: true });
    expect(await readBlockerTopics(ctx, [added.blockerId])).toEqual({
      [added.blockerId]: added.topicId,
    });
  });

  it('is refused by the database too when the context wrongly says "staff" (spec 08 H6)', async () => {
    const added = await topicAddedWithBlocker(await newFounder(), 'The database checks this too');
    const founderCtx = await asPersonOf(founder);
    const forged: PersonContext = {
      ...founderCtx,
      person: { ...founderCtx.person, role: 'staff' },
    };

    const result = await mergeAddedTopic(forged, {
      topicId: added.topicId,
      intoTopicId: TEST_TOPICS.hiring.id,
    });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'not_allowed', reason: 'staff_only' },
    });
    expect(await readTopic(ctx, added.topicId)).toMatchObject({ is_active: true });
  });
});
