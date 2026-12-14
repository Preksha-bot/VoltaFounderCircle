/**
 * A blocker's own page for the staff role, through its service and against a real (in-memory)
 * database: Volta staff read a reply's words and a call offer's details, and nobody else does
 * (F14; ASSUMPTIONS G15, I1, G5; spec 08 P2, P12; Laura 20 Nov, L2; privacy rule 4).
 *
 * The help feature is the REAL one here, on purpose. The rule under test is the pair of locks
 * that only the two features hold together: the staff service checks the role, and the help
 * feature reads the words as the person, so the row rules decide again in the database. A
 * replaced help feature could show the first lock only. The page's own branching is tested with
 * the help feature replaced, in `blocker-page.test.ts`.
 *
 * The matching feature is the real one too, since 11 Dec: "Who to ask next" (E14) is the same
 * kind of pair. The staff service checks the role, and the matching feature reads the name on
 * the blocker as the person, so the row rule on `network.staff_ask_requests` decides again.
 *
 * The digest feature, which the staff service imports for the flag check, is replaced
 * (`phase2-build-kit/CONTRACTS.md`, section 0, rule 3).
 */

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { PersonContext } from '@/app-context/types';
import {
  clearNamedFounderForBlocker,
  getStaffBlocker,
  getStaffDashboard,
  nameFounderForBlocker,
  type StaffBlockerView,
} from '@/features/staff';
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
  offerCall,
  postBlocker,
  sendReply,
  TEST_TOPICS,
  type TestPerson,
} from '../../support/factories';

import { deleteExpiredWords, tapThisHelped, tapToBookAndAnswer } from './staff-fixtures';

vi.mock('@/features/digest', () => ({ lastDigestDueAt: vi.fn() }));

const NOW = new Date(TEST_NOW);
const HEADLINE = 'Enterprise buyer has gone quiet';
const ORIGINAL_TEXT = 'Harbourline Foods has sat on our pilot contract since June.';
const WORDING = 'A large buyer has sat on our pilot contract for months.';
const REPLY_WORDS = 'We sent their procurement lead a one-page summary. It moved in a week.';
const CALL_NOTE = 'Happy to walk you through how we handled the security review.';
const BOOKING_URL = 'https://booking.example/sam';
const VIDEO_URL = 'https://video.example/sam-room';

let ctx: TestContext;
let staff: TestPerson;
let coach: TestPerson;
let asker: TestPerson;
let coFounder: TestPerson;
let helper: TestPerson;
let secondHelper: TestPerson;
let outsider: TestPerson;
let blockerId: string;
let onlyVoltaBlockerId: string;

function asPersonOf(person: TestPerson): Promise<PersonContext> {
  return personContext(ctx, person.id);
}

/** The view for staff, or a failed test when the service refused. */
async function viewForStaff(id: string): Promise<StaffBlockerView> {
  const result = await getStaffBlocker(await asPersonOf(staff), { blockerId: id });
  if (!result.ok) throw new Error(`Staff were refused: ${result.error.reason}`);
  return result.value;
}

beforeAll(async () => {
  ctx = await createTestContext();
  await insertStartingTopics(ctx);
  staff = await insertStaff(ctx);
  coach = await insertCoach(ctx);
  const askerCompany = await insertCompany(ctx, { name: 'Brightwater AI' });
  asker = await insertFounder(ctx, askerCompany, { fullName: 'Mei Tanaka' });
  coFounder = await insertFounder(ctx, askerCompany, { fullName: 'Ravi Menon' });
  helper = await insertFounder(ctx, await insertCompany(ctx, { name: 'Tidewrack Labs' }), {
    fullName: 'Sam Oduya',
  });
  secondHelper = await insertFounder(ctx, await insertCompany(ctx, { name: 'Kelpline Systems' }), {
    fullName: 'Priya Raman',
  });
  outsider = await insertFounder(ctx, await insertCompany(ctx));

  ctx.clock.set(addDays(NOW, -12));
  ({ blockerId } = await postBlocker(ctx, asker, {
    sharingChoice: 'without_name',
    topicId: TEST_TOPICS.b2bEnterprise.id,
    headline: HEADLINE,
    originalText: ORIGINAL_TEXT,
    wording: WORDING,
  }));
  ({ blockerId: onlyVoltaBlockerId } = await postBlocker(ctx, asker, {
    sharingChoice: 'volta_only',
    headline: 'Co-founder wants to leave',
  }));
  ctx.clock.set(addDays(NOW, -10));
  const replyId = await sendReply(ctx, helper, blockerId, REPLY_WORDS);
  ctx.clock.set(addDays(NOW, -9));
  const callOfferId = await offerCall(ctx, secondHelper, blockerId, {
    bookingUrl: BOOKING_URL,
    videoUrl: VIDEO_URL,
    note: CALL_NOTE,
  });
  ctx.clock.set(addDays(NOW, -8));
  await tapThisHelped(ctx, asker, replyId);
  await tapToBookAndAnswer(ctx, asker, callOfferId, 'yes_it_helped');
  ctx.clock.set(NOW);
});

afterAll(async () => {
  await ctx.db.close();
});

describe('what Volta staff read on a blocker’s own page (L2)', () => {
  it('gives staff the blocker’s facts exactly as its dashboard row has them', async () => {
    const view = await viewForStaff(blockerId);
    const dashboard = await getStaffDashboard(await asPersonOf(staff));

    expect(view.asOf).toEqual(NOW);
    expect(view.blocker).toEqual(dashboard.blockers.find((row) => row.blockerId === blockerId));
    expect(view.blocker).toMatchObject({
      headline: HEADLINE,
      asker: { personId: asker.id, fullName: 'Mei Tanaka', companyName: 'Brightwater AI' },
      sharingChoice: 'without_name',
      status: 'open',
      daysOpen: 12,
    });
  });

  it('gives staff the words of each reply, with who sent it and the asker’s taps', async () => {
    const view = await viewForStaff(blockerId);

    expect(view.replies).toHaveLength(1);
    expect(view.replies[0]).toMatchObject({
      helper: { personId: helper.id, fullName: 'Sam Oduya', companyName: 'Tidewrack Labs' },
      sentAt: addDays(NOW, -10),
      text: { kind: 'available', text: REPLY_WORDS },
      helpedAt: addDays(NOW, -8),
      talkMoreAt: null,
    });
  });

  it('gives staff what each call offer says: the booking link, the video link and the line', async () => {
    const view = await viewForStaff(blockerId);

    expect(view.callOffers).toHaveLength(1);
    expect(view.callOffers[0]).toMatchObject({
      helper: { personId: secondHelper.id, fullName: 'Priya Raman' },
      content: {
        kind: 'available',
        booking: { bookingUrl: BOOKING_URL, times: [] },
        videoUrl: VIDEO_URL,
        note: { kind: 'available', text: CALL_NOTE },
      },
      bookingTappedAt: addDays(NOW, -8),
      didTalkAnswer: 'yes_it_helped',
    });
  });

  it('carries the two numbers of the deletion wording', async () => {
    const view = await viewForStaff(blockerId);

    expect(view.retention).toEqual({
      keptDaysAfterClose: 30,
      backupRetentionDays: ctx.config.backupRetentionDays,
    });
  });

  it('opens a blocker kept with Only Volta too, with no reply and no call offer on it', async () => {
    const view = await viewForStaff(onlyVoltaBlockerId);

    expect(view.blocker.sharingChoice).toBe('volta_only');
    expect(view.replies).toEqual([]);
    expect(view.callOffers).toEqual([]);
  });

  it('never carries the blocker’s original text or its wording, even for staff', async () => {
    const everything = JSON.stringify(await viewForStaff(blockerId));

    expect(everything).not.toContain(ORIGINAL_TEXT);
    expect(everything).not.toContain('Harbourline');
    expect(everything).not.toContain(WORDING);
  });

  it('answers "not found" for a blocker that does not exist, and for an id that is not an id', async () => {
    const staffCtx = await asPersonOf(staff);

    const unknown = await getStaffBlocker(staffCtx, {
      blockerId: '8f2d1c5e-3a47-4b0d-9e61-7c4a2b9d0f13',
    });
    const notAnId = await getStaffBlocker(staffCtx, { blockerId: 'enterprise-buyer' });

    expect(unknown).toMatchObject({
      ok: false,
      error: { code: 'not_found', reason: 'blocker_not_found' },
    });
    expect(notAnId).toMatchObject({
      ok: false,
      error: { code: 'not_found', reason: 'blocker_not_found' },
    });
  });
});

describe('"Who to ask next" on a blocker’s own page (E14)', () => {
  it('lists every founder who can be named, by company then name: never the asker’s own company', async () => {
    const view = await viewForStaff(blockerId);

    if (view.askNext.kind !== 'available') throw new Error('Expected a founder could be named.');
    const listed = view.askNext.candidates.map((each) => `${each.fullName}, ${each.companyName}`);
    // The founder of the unnamed company sorts wherever its made-up name falls: checked apart.
    expect(listed.filter((line) => !line.startsWith(outsider.fullName))).toEqual([
      'Priya Raman, Kelpline Systems',
      'Sam Oduya, Tidewrack Labs',
    ]);
    expect(view.askNext.candidates.map((each) => each.personId)).toContain(outsider.id);
    expect(listed.join()).not.toContain('Mei Tanaka');
    expect(listed.join()).not.toContain('Ravi Menon');
    expect(view.askNext.named).toBeNull();
  });

  it('says no founder can be named for an Only Volta blocker (E9)', async () => {
    const view = await viewForStaff(onlyVoltaBlockerId);

    expect(view.askNext).toEqual({ kind: 'not_available', reason: 'only_volta' });
  });

  it('shows the name staff left, with who named them and when, and clears it again', async () => {
    const staffCtx = await asPersonOf(staff);
    const named = await nameFounderForBlocker(staffCtx, { blockerId, helperId: outsider.id });

    const withName = await viewForStaff(blockerId);
    const cleared = await clearNamedFounderForBlocker(staffCtx, { blockerId });
    const withoutName = await viewForStaff(blockerId);

    expect(named).toMatchObject({ ok: true, value: { changed: true } });
    expect(withName.askNext).toMatchObject({
      kind: 'available',
      named: {
        state: 'waiting',
        founder: { personId: outsider.id, fullName: outsider.fullName },
        namedByName: staff.fullName,
        namedAt: NOW,
        lastNotSent: null,
      },
    });
    expect(cleared).toMatchObject({ ok: true, value: { cleared: true } });
    expect(withoutName.askNext).toMatchObject({ kind: 'available', named: null });
  });

  it('refuses a coach and a founder who try to name someone or clear a name', async () => {
    for (const person of [coach, asker, helper]) {
      const personCtx = await asPersonOf(person);

      const named = await nameFounderForBlocker(personCtx, { blockerId, helperId: outsider.id });
      const cleared = await clearNamedFounderForBlocker(personCtx, { blockerId });

      expect(named).toMatchObject({ ok: false, error: { reason: 'staff_only' } });
      expect(cleared).toMatchObject({ ok: false, error: { reason: 'staff_only' } });
    }
  });
});

describe('who is refused a blocker’s own page (privacy rule 4)', () => {
  it('refuses a coach with "staff only", and returns nothing of the blocker', async () => {
    const result = await getStaffBlocker(await asPersonOf(coach), { blockerId });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'not_allowed', reason: 'staff_only' },
    });
    expect(JSON.stringify(result)).not.toContain(HEADLINE);
    expect(JSON.stringify(result)).not.toContain(REPLY_WORDS);
  });

  it.each([
    ['the founder who asked', () => asker],
    ['a co-founder of the asker', () => coFounder],
    ['the founder who replied', () => helper],
    ['an unrelated founder', () => outsider],
  ])('refuses %s with "staff only"', async (_who, person) => {
    const result = await getStaffBlocker(await asPersonOf(person()), { blockerId });

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'not_allowed', reason: 'staff_only' },
    });
    expect(JSON.stringify(result)).not.toContain(REPLY_WORDS);
  });

  it('does not tell a coach whether a blocker exists: the refusal is the same for an unknown id', async () => {
    const coachCtx = await asPersonOf(coach);

    const real = await getStaffBlocker(coachCtx, { blockerId });
    const unknown = await getStaffBlocker(coachCtx, {
      blockerId: '8f2d1c5e-3a47-4b0d-9e61-7c4a2b9d0f13',
    });

    expect(real).toEqual(unknown);
  });

  it('gives a coach no words even when the context wrongly says "staff": the database refuses too', async () => {
    const coachCtx = await asPersonOf(coach);
    const forged: PersonContext = { ...coachCtx, person: { ...coachCtx.person, role: 'staff' } };

    // The database does not know this person as staff, so the request is refused as a Result,
    // never with a throw, and nothing of the words comes back.
    const result = await getStaffBlocker(forged, { blockerId });
    const everything = JSON.stringify(result);

    expect(result.ok).toBe(false);
    expect(result.ok ? null : result.error.code).toBe('not_allowed');

    expect(everything).not.toContain(REPLY_WORDS);
    expect(everything).not.toContain('one-page summary');
    expect(everything).not.toContain(CALL_NOTE);
    expect(everything).not.toContain(BOOKING_URL);
    expect(everything).not.toContain(VIDEO_URL);
  });

  it('leaves the coach’s dashboard without the words after staff opened the blocker', async () => {
    await viewForStaff(blockerId);

    const everything = JSON.stringify(await getStaffDashboard(await asPersonOf(coach)));

    expect(everything).toContain(HEADLINE);
    expect(everything).not.toContain(REPLY_WORDS);
    expect(everything).not.toContain('one-page summary');
    expect(everything).not.toContain(CALL_NOTE);
    expect(everything).not.toContain(BOOKING_URL);
    expect(everything).not.toContain(VIDEO_URL);
  });

  it('leaves the staff member’s own dashboard without the words too', async () => {
    const everything = JSON.stringify(await getStaffDashboard(await asPersonOf(staff)));

    expect(everything).not.toContain(REPLY_WORDS);
    expect(everything).not.toContain(CALL_NOTE);
    expect(everything).not.toContain(BOOKING_URL);
  });
});

describe('a blocker whose id is not a version 4 uuid (a seeded or imported row)', () => {
  it('has its own page for Volta staff, as the dashboard’s link to it promises', async () => {
    // A valid uuid for Postgres, not an RFC version 4, and not time-ordered (the database
    // refuses that for a blocker).
    const seededId = '22222222-2222-2222-2222-222222222222';
    const seeded = await createTestContext();
    try {
      await insertStartingTopics(seeded);
      const seededStaff = await insertStaff(seeded);
      const poster = await insertFounder(seeded, await insertCompany(seeded));
      await postBlocker(seeded, poster, { id: seededId, headline: HEADLINE });
      const staffCtx = await personContext(seeded, seededStaff.id);

      const dashboard = await getStaffDashboard(staffCtx);
      const page = await getStaffBlocker(staffCtx, { blockerId: seededId });

      expect(dashboard.blockers.map((row) => row.blockerId)).toEqual([seededId]);
      expect(page.ok && page.value.blocker).toMatchObject({
        blockerId: seededId,
        headline: HEADLINE,
      });
    } finally {
      await seeded.db.close();
    }
  });
});

describe('words the 30-day clean-up removed (spec 08 P2; G5)', () => {
  it('shows staff a closed blocker’s words until they are deleted, then that they were deleted and when', async () => {
    const closing = await createTestContext();
    try {
      await insertStartingTopics(closing);
      const closingStaff = await insertStaff(closing);
      const poster = await insertFounder(closing, await insertCompany(closing));
      const replier = await insertFounder(closing, await insertCompany(closing));
      const posted = await postBlocker(closing, poster, { sharingChoice: 'with_name' });
      await sendReply(closing, replier, posted.blockerId, REPLY_WORDS);
      await offerCall(closing, replier, posted.blockerId, { note: CALL_NOTE });
      closing.clock.advance(2);
      await closeBlocker(closing, poster, posted.blockerId);
      const staffCtx = await personContext(closing, closingStaff.id);

      closing.clock.advance(29);
      await deleteExpiredWords(closing);
      const before = await getStaffBlocker(staffCtx, { blockerId: posted.blockerId });

      closing.clock.advance(1);
      const deletedAt = closing.clock.now();
      await deleteExpiredWords(closing);
      const after = await getStaffBlocker(staffCtx, { blockerId: posted.blockerId });

      expect(before.ok && before.value.replies[0]?.text).toEqual({
        kind: 'available',
        text: REPLY_WORDS,
      });
      expect(after.ok && after.value.blocker.status).toBe('solved');
      expect(after.ok && after.value.replies[0]?.text).toEqual({ kind: 'deleted', deletedAt });
      expect(after.ok && after.value.callOffers[0]?.content).toEqual({
        kind: 'deleted',
        deletedAt,
      });
      expect(JSON.stringify(after)).not.toContain(REPLY_WORDS);
      expect(JSON.stringify(after)).not.toContain(CALL_NOTE);
    } finally {
      await closing.db.close();
    }
  });
});
