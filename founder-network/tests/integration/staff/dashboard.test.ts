/**
 * The staff dashboard's service against a real (in-memory) database: what Volta can read of
 * every blocker, who may read it, and what it must never carry (F14; spec 01 L-1, L-3, L-5; spec
 * 08 P3, P6; ASSUMPTIONS I1, I2, B14).
 *
 * The features the staff service imports for the flag check and for a blocker's page are replaced
 * (`phase2-build-kit/CONTRACTS.md`, section 0, rule 3); the dashboard itself calls none of them.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { getStaffDashboard, type StaffBlockerRow, type StaffDashboardView } from '@/features/staff';
import { addDays } from '@/lib/clock';

import {
  createTestContext,
  personContext,
  TEST_NOW,
  type TestContext,
} from '../../support/context';
import {
  closeBlocker,
  insertAsk,
  insertCoach,
  insertCompany,
  insertCompanyWithFounder,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  insertWaitingTopic,
  offerCall,
  postBlocker,
  sendReply,
  TEST_TOPICS,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

import { tapThisHelped, tapToBookAndAnswer } from './staff-fixtures';

vi.mock('@/features/digest', () => ({ lastDigestDueAt: vi.fn() }));
vi.mock('@/features/matching', () => ({ isoWeekOf: vi.fn() }));
vi.mock('@/features/help', () => ({ getHelpInFullForStaff: vi.fn() }));

const NOW = new Date(TEST_NOW);
const ORIGINAL_TEXT = 'Harbourline Foods has sat on our pilot contract since June.';
const WORDING = 'A large buyer has sat on our pilot contract for months.';
const REPLY_TEXT = 'We sent their procurement lead a one-page summary. It moved in a week.';
const CALL_NOTE = 'Happy to walk you through how we handled the security review.';
const WHAT_HELPED = 'We split the grant into two smaller applications.';

interface Scenario {
  readonly staff: TestPerson;
  readonly coach: TestPerson;
  readonly askerCompany: TestCompany;
  readonly asker: TestPerson;
  readonly helperCompany: TestCompany;
  readonly helper: TestPerson;
  readonly secondHelper: TestPerson;
  readonly founderOffThePilot: TestPerson;
  /** Open, shared with a name, 40 days old, with one reply and one call offer. */
  readonly oldSharedBlockerId: string;
  /** Open, Only Volta, 10 days old, no help. */
  readonly onlyVoltaBlockerId: string;
  /** Closed after 5 days as "Solved with a founder's help", with a shared "What helped?" line. */
  readonly solvedWithHelpBlockerId: string;
  /** Closed after 1 day as "No longer a priority". */
  readonly droppedBlockerId: string;
  readonly addedTopicId: string;
}

let ctx: TestContext;
let scenario: Scenario;

async function buildScenario(): Promise<Scenario> {
  const staff = await insertStaff(ctx);
  const coach = await insertCoach(ctx);
  const { company: askerCompany, founder: asker } = await insertCompanyWithFounder(ctx);
  const { company: helperCompany, founder: helper } = await insertCompanyWithFounder(ctx);
  const { founder: secondHelper } = await insertCompanyWithFounder(ctx);
  const founderOffThePilot = await insertFounder(ctx, await insertCompany(ctx), {
    onPilotList: false,
  });

  ctx.clock.set(addDays(NOW, -40));
  const { blockerId: oldSharedBlockerId } = await postBlocker(ctx, asker, {
    sharingChoice: 'with_name',
    topicId: TEST_TOPICS.b2bEnterprise.id,
    headline: 'Enterprise buyer has gone quiet',
    originalText: ORIGINAL_TEXT,
    wording: WORDING,
  });
  ctx.clock.set(addDays(NOW, -37));
  await insertAsk(ctx, oldSharedBlockerId, helper);
  await insertAsk(ctx, oldSharedBlockerId, secondHelper);
  ctx.clock.set(addDays(NOW, -35));
  const replyId = await sendReply(ctx, helper, oldSharedBlockerId, REPLY_TEXT);
  ctx.clock.set(addDays(NOW, -34));
  const callOfferId = await offerCall(ctx, secondHelper, oldSharedBlockerId, { note: CALL_NOTE });
  ctx.clock.set(addDays(NOW, -33));
  await tapThisHelped(ctx, asker, replyId);
  await tapToBookAndAnswer(ctx, asker, callOfferId, 'yes_it_helped');

  ctx.clock.set(addDays(NOW, -20));
  const { blockerId: solvedWithHelpBlockerId } = await postBlocker(ctx, helper, {
    topicId: TEST_TOPICS.grants.id,
    headline: 'Grant application keeps bouncing',
  });
  ctx.clock.set(addDays(NOW, -18));
  await sendReply(ctx, asker, solvedWithHelpBlockerId, 'Split it in two. That worked for us.');
  ctx.clock.set(addDays(NOW, -15));
  await closeBlocker(ctx, helper, solvedWithHelpBlockerId, {
    status: 'solved_with_help',
    helpedByPersonId: asker.id,
    whatHelped: WHAT_HELPED,
    shareWhatHelped: true,
  });

  ctx.clock.set(addDays(NOW, -10));
  const { blockerId: onlyVoltaBlockerId } = await postBlocker(ctx, asker, {
    sharingChoice: 'volta_only',
    topicId: TEST_TOPICS.hiring.id,
    headline: 'First engineer hire is stalling',
  });

  ctx.clock.set(addDays(NOW, -5));
  const { blockerId: droppedBlockerId } = await postBlocker(ctx, helper, {
    topicId: TEST_TOPICS.cashflow.id,
    headline: 'Two customers are paying late',
  });
  ctx.clock.set(addDays(NOW, -4));
  await closeBlocker(ctx, helper, droppedBlockerId, { status: 'no_longer_priority' });

  ctx.clock.set(addDays(NOW, -3));
  const addedTopicId = await insertWaitingTopic(ctx, {
    id: 'hr-payroll-benefits',
    broadName: 'Talent and team',
    specificName: 'HR, payroll and benefits',
  });

  ctx.clock.set(NOW);
  return {
    staff,
    coach,
    askerCompany,
    asker,
    helperCompany,
    helper,
    secondHelper,
    founderOffThePilot,
    oldSharedBlockerId,
    onlyVoltaBlockerId,
    solvedWithHelpBlockerId,
    droppedBlockerId,
    addedTopicId,
  };
}

async function dashboardFor(person: TestPerson): Promise<StaffDashboardView> {
  return getStaffDashboard(await personContext(ctx, person.id));
}

function rowOf(view: StaffDashboardView, blockerId: string): StaffBlockerRow {
  const row = view.blockers.find((candidate) => candidate.blockerId === blockerId);
  if (row === undefined) throw new Error('The dashboard has no row for that blocker.');
  return row;
}

beforeAll(async () => {
  ctx = await createTestContext();
  await insertStartingTopics(ctx);
  scenario = await buildScenario();
});

afterAll(async () => {
  await ctx.db.close();
});

describe('who may read the dashboard (I1)', () => {
  it('shows Volta staff every blocker of the programme, Only Volta ones included', async () => {
    const view = await dashboardFor(scenario.staff);

    expect(view.blockers.map((row) => row.blockerId).sort()).toEqual(
      [
        scenario.oldSharedBlockerId,
        scenario.onlyVoltaBlockerId,
        scenario.solvedWithHelpBlockerId,
        scenario.droppedBlockerId,
      ].sort(),
    );
    expect(rowOf(view, scenario.onlyVoltaBlockerId).sharingChoice).toBe('volta_only');
  });

  it('shows a coach the same dashboard as staff', async () => {
    const forCoach = await dashboardFor(scenario.coach);
    const forStaff = await dashboardFor(scenario.staff);

    expect(forCoach).toEqual(forStaff);
  });

  it('shows a founder nothing: a founder cannot open the dashboard service', async () => {
    const view = await dashboardFor(scenario.asker);

    expect(view.blockers).toEqual([]);
    expect(view.addedTopics).toEqual([]);
    expect(view.totals).toEqual({
      openBlockers: 0,
      openSharedBlockers: 0,
      openTooLong: 0,
      openWithoutHelp: 0,
      closedBlockers: 0,
      closedWithFoundersHelp: 0,
      repliesSent: 0,
      callOffersSent: 0,
      sharedAnswers: 0,
    });
  });

  it('shows a founder who is not on the pilot list nothing either', async () => {
    const view = await dashboardFor(scenario.founderOffThePilot);

    expect(view.blockers).toEqual([]);
  });
});

describe('what a row says (spec 01 L-1)', () => {
  it('lists open blockers first, then newest first', async () => {
    const view = await dashboardFor(scenario.staff);

    expect(view.blockers.map((row) => row.blockerId)).toEqual([
      scenario.onlyVoltaBlockerId,
      scenario.oldSharedBlockerId,
      scenario.droppedBlockerId,
      scenario.solvedWithHelpBlockerId,
    ]);
  });

  it('says who asked, the topic, the sharing choice, the status and how long it has been open', async () => {
    const row = rowOf(await dashboardFor(scenario.staff), scenario.oldSharedBlockerId);

    expect(row).toMatchObject({
      asker: {
        personId: scenario.asker.id,
        fullName: scenario.asker.fullName,
        companyName: scenario.askerCompany.name,
      },
      topic: {
        id: TEST_TOPICS.b2bEnterprise.id,
        broadName: 'Sales',
        specificName: 'B2B and enterprise sales',
      },
      headline: 'Enterprise buyer has gone quiet',
      sharingChoice: 'with_name',
      status: 'open',
      postedAt: addDays(NOW, -40),
      closedAt: null,
      daysOpen: 40,
      isOpenTooLong: true,
      outcome: null,
    });
  });

  it('counts the founders who were asked from the blocker itself', async () => {
    const view = await dashboardFor(scenario.staff);

    expect(rowOf(view, scenario.oldSharedBlockerId).asksSentCount).toBe(2);
    expect(rowOf(view, scenario.onlyVoltaBlockerId).asksSentCount).toBe(0);
  });

  it('says who helped, when, and the taps that followed, oldest first', async () => {
    const row = rowOf(await dashboardFor(scenario.staff), scenario.oldSharedBlockerId);

    expect(row.help).toEqual([
      {
        kind: 'reply',
        helper: {
          personId: scenario.helper.id,
          fullName: scenario.helper.fullName,
          companyName: scenario.helperCompany.name,
        },
        sentAt: addDays(NOW, -35),
        helpedAt: addDays(NOW, -33),
        talkMoreAt: null,
      },
      {
        kind: 'call_offer',
        helper: expect.objectContaining({ personId: scenario.secondHelper.id }) as unknown,
        sentAt: addDays(NOW, -34),
        bookingTappedAt: addDays(NOW, -33),
        didTalkAnswer: 'yes_it_helped',
      },
    ]);
    expect(row.firstHelpAt).toEqual(addDays(NOW, -35));
  });

  it('says how a closed blocker ended, who was named as helping and what helped', async () => {
    const row = rowOf(await dashboardFor(scenario.staff), scenario.solvedWithHelpBlockerId);

    expect(row).toMatchObject({
      status: 'solved_with_help',
      closedAt: addDays(NOW, -15),
      daysOpen: 5,
      isOpenTooLong: false,
      outcome: {
        finalStatus: 'solved_with_help',
        closedAt: addDays(NOW, -15),
        helpedByName: scenario.asker.fullName,
        whatHelped: WHAT_HELPED,
        isWhatHelpedShared: true,
      },
    });
  });

  it('does not mark a blocker as open too long one day before 30 days', async () => {
    ctx.clock.set(addDays(NOW, 19));
    const before = rowOf(await dashboardFor(scenario.staff), scenario.onlyVoltaBlockerId);
    ctx.clock.set(addDays(NOW, 20));
    const atThirtyDays = rowOf(await dashboardFor(scenario.staff), scenario.onlyVoltaBlockerId);
    ctx.clock.set(NOW);

    expect(before).toMatchObject({ daysOpen: 29, isOpenTooLong: false });
    expect(atThirtyDays).toMatchObject({ daysOpen: 30, isOpenTooLong: true });
  });
});

describe('the numbers at the top', () => {
  it('counts open, shared, open too long, without help, closed, replies, call offers and shared answers', async () => {
    const view = await dashboardFor(scenario.staff);

    expect(view.asOf).toEqual(NOW);
    expect(view.totals).toEqual({
      openBlockers: 2,
      openSharedBlockers: 1,
      openTooLong: 1,
      openWithoutHelp: 0,
      closedBlockers: 2,
      closedWithFoundersHelp: 1,
      repliesSent: 2,
      callOffersSent: 1,
      sharedAnswers: 1,
    });
  });

  it('lists the topics waiting off the main list, with the day and nothing about who (30 Nov)', async () => {
    const view = await dashboardFor(scenario.staff);

    expect(view.addedTopics).toEqual([
      {
        topic: {
          id: scenario.addedTopicId,
          broadName: 'Talent and team',
          specificName: 'HR, payroll and benefits',
        },
        addedOn: '2026-11-17',
      },
    ]);
  });
});

describe('what the dashboard never carries (privacy rule 4; spec 01 L-5; spec 08 P3, P6)', () => {
  it('never carries a reply, a call offer’s line, a founder’s original text or a blocker’s wording', async () => {
    const everything = JSON.stringify(await dashboardFor(scenario.staff));

    expect(everything).toContain('Enterprise buyer has gone quiet');
    expect(everything).not.toContain(REPLY_TEXT);
    expect(everything).not.toContain('one-page summary');
    expect(everything).not.toContain(CALL_NOTE);
    expect(everything).not.toContain('Tue 2 pm');
    expect(everything).not.toContain('video.example');
    expect(everything).not.toContain(ORIGINAL_TEXT);
    expect(everything).not.toContain('Harbourline');
    expect(everything).not.toContain(WORDING);
  });

  it('has a repository that names neither table of words, nor a blocker’s text beyond the headline', () => {
    const source = readFileSync(
      join(process.cwd(), 'src', 'features', 'staff', 'repository.ts'),
      'utf8',
    );

    expect(source).not.toMatch(/reply_texts/i);
    expect(source).not.toMatch(/call_offer_details/i);
    expect(source).not.toMatch(/encrypted/i);
    expect(source).not.toMatch(/original_text/i);
    expect(source).not.toMatch(/\bwording\b/i);
    expect(source).not.toMatch(/would_help/i);
    expect(source).not.toMatch(/select\s+\*/i);
    expect(source).not.toMatch(/\.\*/);
  });
});
