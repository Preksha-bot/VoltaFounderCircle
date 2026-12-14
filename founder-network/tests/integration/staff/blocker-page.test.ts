/**
 * A blocker's own page, `/staff/blockers/<blockerId>`, against a real (in-memory) database: who
 * gets it, what staff read on it, and what everyone else is shown instead (F14; connection C7;
 * spec 07 A1.5; spec 08 P2; CONTRACTS section 0 rule 7 and section 4; ASSUMPTIONS G5, G15, I1;
 * Laura 20 Nov, L2; privacy rule 4), and, since 11 Dec, what staff can do from it: "Who to ask
 * next" (E14), "Mark as closed" and "Take down" (I5), as the page shows them before anything is
 * pressed. What each press does is tested through the Server Actions, in
 * `blocker-controls.test.ts` and `ask-next-actions.test.ts`.
 *
 * The page is called as Next.js calls it and its result is rendered to markup. Replaced: the
 * page guard, rebuilt over the test context (there is no Next.js request), and the other
 * features the staff service imports (CONTRACTS section 0, rule 3). The help feature's one
 * function for the staff role is given plain data of its contract's types; that it reads the
 * words as the person, with the row rules applied, is tested with the real one in
 * `staff-blocker.test.ts`.
 */

import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import StaffBlockerPage from '@/app/(os)/staff/blockers/[blockerId]/page';
import type * as PageModule from '@/app-context/page';
import { runAs } from '@/db/actor';
import { getHelpInFullForStaff, type HelpInFull } from '@/features/help';
import {
  getStaffAskRequest,
  listStaffAskCandidates,
  type StaffAskNotSent,
  type StaffAskRequest,
} from '@/features/matching';
import { ok } from '@/lib/result';

import {
  createTestContext,
  redirectTargetOf,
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
  postBlocker,
  sendReply,
  type TestPerson,
} from '../../support/factories';

const contexts = vi.hoisted(() => ({
  current: null as TestContext | null,
}));

vi.mock('@/app-context/page', async (importOriginal) => {
  const original = await importOriginal<typeof PageModule>();
  const { resolvePersonContext } = await import('@/app-context/current-person');
  const guards = original.createPageGuards(() => {
    if (contexts.current === null) throw new Error('The test has not set its context yet.');
    return resolvePersonContext(contexts.current);
  });
  return { ...original, requireStaffOrCoach: guards.requireStaffOrCoach };
});

vi.mock('@/features/staff/actions', () => ({
  setPilotMembershipAction: vi.fn(),
  renameAddedTopicAction: vi.fn(),
  mergeAddedTopicAction: vi.fn(),
  closeStaffBlockerAction: vi.fn(),
  takeDownStaffBlockerAction: vi.fn(),
  nameFounderForBlockerAction: vi.fn(),
  clearNamedFounderForBlockerAction: vi.fn(),
}));
vi.mock('@/features/digest', () => ({ lastDigestDueAt: vi.fn() }));
// "Who to ask next" (E14): the name on the blocker and who can be named are the matching
// feature's to give, as ids. Each test says what it gives; by default no name and one founder.
vi.mock('@/features/matching', () => ({
  isoWeekOf: vi.fn(),
  getStaffAskRequest: vi.fn(),
  listStaffAskCandidates: vi.fn(),
}));
vi.mock('@/features/help', () => ({ getHelpInFullForStaff: vi.fn() }));

const NOW = new Date(TEST_NOW);
const HEADLINE = 'Enterprise buyer has gone quiet';
const ORIGINAL_TEXT = 'Harbourline Foods has sat on our pilot contract since June.';
const WORDING = 'A large buyer has sat on our pilot contract for months.';
const REPLY_WORDS = 'We sent their procurement lead a one-page summary.\nIt moved in a week.';
const CALL_NOTE = 'Happy to walk you through how we handled the security review.';
const UNKNOWN_BLOCKER_ID = '8f2d1c5e-3a47-4b0d-9e61-7c4a2b9d0f13';
/** The digest Next.js puts on the signal that `notFound()` throws. */
const NOT_FOUND_DIGEST = 'NEXT_HTTP_ERROR_FALLBACK;404';

describe('a blocker’s own page, for the staff role', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let staff: TestPerson;
  let coach: TestPerson;
  let asker: TestPerson;
  let helper: TestPerson;
  let blockerId: string;

  /** What the help feature hands the staff role for this blocker, as its contract shapes it. */
  function helpInFull(): HelpInFull {
    const sam = { personId: helper.id, fullName: 'Sam Oduya', companyName: 'Tidewrack Labs' };
    return {
      blockerId,
      replies: [
        {
          replyId: 'reply-kept',
          helper: sam,
          sentAt: NOW,
          text: { kind: 'available', text: REPLY_WORDS },
          helpedAt: NOW,
          talkMoreAt: null,
        },
        {
          replyId: 'reply-deleted',
          helper: sam,
          sentAt: NOW,
          text: { kind: 'deleted', deletedAt: new Date('2026-12-24T15:00:00.000Z') },
          helpedAt: null,
          talkMoreAt: NOW,
        },
        {
          replyId: 'reply-missing',
          helper: sam,
          sentAt: NOW,
          text: { kind: 'missing' },
          helpedAt: null,
          talkMoreAt: null,
        },
      ],
      callOffers: [
        {
          offerId: 'offer-with-link',
          helper: sam,
          sentAt: NOW,
          content: {
            kind: 'available',
            booking: { bookingUrl: 'https://booking.example/sam', times: [] },
            videoUrl: 'https://video.example/sam-room',
            note: { kind: 'available', text: CALL_NOTE },
          },
          bookingTappedAt: NOW,
          didTalkAnswer: 'not_yet',
        },
        {
          offerId: 'offer-with-times',
          helper: sam,
          sentAt: NOW,
          content: {
            kind: 'available',
            booking: { bookingUrl: null, times: ['Tue 2 pm', 'Wed 10 am'] },
            videoUrl: null,
            note: null,
          },
          bookingTappedAt: null,
          didTalkAnswer: null,
        },
        {
          offerId: 'offer-with-link-and-times',
          helper: sam,
          sentAt: NOW,
          content: {
            kind: 'available',
            booking: {
              bookingUrl: 'https://booking.example/sam-2',
              times: ['Mondays, 2:00–3:30 pm'],
            },
            videoUrl: null,
            note: null,
          },
          bookingTappedAt: null,
          didTalkAnswer: null,
        },
        {
          offerId: 'offer-deleted',
          helper: sam,
          sentAt: NOW,
          content: { kind: 'deleted', deletedAt: new Date('2026-12-24T15:00:00.000Z') },
          bookingTappedAt: null,
          didTalkAnswer: 'did_not_happen',
        },
        {
          // On record with no details although none were deleted: it should not happen.
          offerId: 'offer-missing',
          helper: sam,
          sentAt: NOW,
          content: { kind: 'missing' },
          bookingTappedAt: null,
          didTalkAnswer: null,
        },
      ],
      retention: { keptDaysAfterClose: 30, backupRetentionDays: 7 },
    };
  }

  /** The page's markup with the quotes and apostrophes React escapes turned back into text. */
  async function renderPage(id: string = blockerId): Promise<string> {
    const page: ReactElement = await StaffBlockerPage({
      params: Promise.resolve({ blockerId: id }),
    });
    return renderToStaticMarkup(page)
      .replaceAll('&#x27;', "'")
      .replaceAll('&quot;', '"')
      .replaceAll('&amp;', '&');
  }

  /** What the page ends in when it does not render: the digest of the signal it throws. */
  async function digestThrownBy(id: string): Promise<unknown> {
    try {
      await renderPage(id);
    } catch (error) {
      return typeof error === 'object' && error !== null && 'digest' in error
        ? error.digest
        : error;
    }
    return 'The page rendered.';
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    await insertStartingTopics(ctx);
    staff = await insertStaff(ctx);
    coach = await insertCoach(ctx);
    asker = await insertFounder(ctx, await insertCompany(ctx, { name: 'Brightwater AI' }), {
      fullName: 'Mei Tanaka',
    });
    helper = await insertFounder(ctx, await insertCompany(ctx, { name: 'Tidewrack Labs' }), {
      fullName: 'Sam Oduya',
    });
    ({ blockerId } = await postBlocker(ctx, asker, {
      headline: HEADLINE,
      sharingChoice: 'without_name',
      originalText: ORIGINAL_TEXT,
      wording: WORDING,
    }));
    await sendReply(ctx, helper, blockerId, REPLY_WORDS);
  });

  beforeEach(() => {
    contexts.current = ctx;
    ctx.connections.session.signOut();
    offCtx.connections.session.signOut();
    vi.mocked(getHelpInFullForStaff).mockReset().mockResolvedValue(ok(helpInFull()));
    vi.mocked(getStaffAskRequest).mockReset().mockResolvedValue(null);
    vi.mocked(listStaffAskCandidates)
      .mockReset()
      .mockResolvedValue([{ personId: helper.id, companyId: helper.companyId ?? '' }]);
  });

  /** The name staff left on the blocker, as the matching feature gives it: ids and dates. */
  function waitingName(lastNotSent: StaffAskNotSent | null = null): StaffAskRequest {
    return {
      blockerId,
      helperId: helper.id,
      requestedByPersonId: staff.id,
      requestedAt: NOW,
      state: 'waiting',
      lastNotSent,
    };
  }

  afterAll(async () => {
    await ctx.db.close();
  });

  it('sends a signed-out visitor to sign-in, and back to this blocker’s page afterwards', async () => {
    const target = await redirectTargetOf(renderPage());

    expect(target).toBe(`/sign-in?returnTo=${encodeURIComponent(`/staff/blockers/${blockerId}`)}`);
    expect(getHelpInFullForStaff).not.toHaveBeenCalled();
  });

  it('shows staff the blocker’s facts under its headline, with the way back to the dashboard', async () => {
    ctx.connections.session.signIn(staff.id);

    const markup = await renderPage();

    expect(markup.match(/<h1/g)).toHaveLength(1);
    expect(markup).toMatch(new RegExp(`<h1[^>]*>${HEADLINE}</h1>`));
    expect(markup).toMatch(/<a[^>]*href="\/staff\/dashboard"[^>]*>.*Back to the dashboard/s);
    expect(markup).toContain('Mei Tanaka, Brightwater AI');
    expect(markup).toContain('First paying customer');
    expect(markup).toContain('Founders, without a name');
    expect(markup).toContain('Still open');
    expect(markup).toContain('for Volta staff only. Coaches do not see this page.');
  });

  it('shows staff the words of a reply, who sent it and what the asker tapped', async () => {
    ctx.connections.session.signIn(staff.id);

    const markup = await renderPage();

    expect(markup).toMatch(/<h2[^>]*>Replies<\/h2>/);
    expect(markup).toContain('Sam Oduya (Tidewrack Labs), 20 Nov 2026');
    expect(markup).toContain(REPLY_WORDS);
    expect(markup).toContain('This helped');
    expect(markup).toContain('Talk more');
    expect(getHelpInFullForStaff).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ person: expect.objectContaining({ personId: staff.id }) }),
      { blockerId },
    );
  });

  it('shows staff what a call offer says: the link, the times or both, and an older offer’s video link and line', async () => {
    ctx.connections.session.signIn(staff.id);

    const markup = await renderPage();

    expect(markup).toMatch(/<h2[^>]*>Call offers<\/h2>/);
    expect(markup).toContain('https://booking.example/sam');
    expect(markup).toContain('https://video.example/sam-room');
    expect(markup).toContain(CALL_NOTE);
    expect(markup).toContain('Tue 2 pm · Wed 10 am');
    expect(markup).toContain('https://booking.example/sam-2');
    expect(markup).toContain('Mondays, 2:00–3:30 pm');
    // Only the offer that has a video link and a line shows those two rows.
    expect(markup.match(/>Video link</g)).toHaveLength(1);
    expect(markup.match(/>Note</g)).toHaveLength(1);
    expect(markup).not.toContain('None given');
    expect(markup).not.toContain('None written');
    expect(markup).toContain('Tapped to book');
    expect(markup).toContain('Did you talk? Not yet');
    expect(markup).toContain("Did you talk? It didn't happen");
  });

  it('writes a booking link and a video link out as text: staff are not invited to the call', async () => {
    ctx.connections.session.signIn(staff.id);

    const markup = await renderPage();

    expect(markup).not.toContain('href="https://booking.example/sam"');
    expect(markup).not.toContain('href="https://video.example/sam-room"');
  });

  it('says of deleted words that they were deleted, when, and the drafts’ two-date wording', async () => {
    ctx.connections.session.signIn(staff.id);

    const markup = await renderPage();

    const deletedLine =
      'Deleted on 24 Dec 2026. Deleted from the OS 30 days after this blocker closes. Backup copies are gone within 7 days after that.';
    expect(markup.split(deletedLine)).toHaveLength(3);
    expect(markup).toContain('The words of this message are missing.');
  });

  it('says of a call offer on record with no details that they are missing, as of a reply with no words', async () => {
    ctx.connections.session.signIn(staff.id);

    const markup = await renderPage();

    // Once for the reply with no words, once for the call offer with no details.
    expect(markup.split('The words of this message are missing.')).toHaveLength(3);
    expect(markup).not.toContain('Invalid Date');
  });

  it('offers staff "Mark as closed" with the three final statuses, and "Take down", on an open blocker (I5)', async () => {
    ctx.connections.session.signIn(staff.id);

    const markup = await renderPage();

    expect(markup).toMatch(/<h2[^>]*>Close or take down<\/h2>/);
    expect(markup).toContain('Mark as closed');
    const statuses = [...markup.matchAll(/role="radio"[^>]*>.*?_label[^>]*>([^<]+)</g)].map(
      (match) => match[1],
    );
    expect(statuses).toEqual(['Solved', "Solved with a founder's help", 'No longer a priority']);
    // None is picked when the page opens, and nothing is saved by picking one.
    expect(markup).not.toContain('aria-checked="true"');
    expect(markup).toMatch(/<button[^>]*>Take down<\/button>/);
  });

  it('shows no warning until a control is pressed: the two warnings are the page’s own state', async () => {
    ctx.connections.session.signIn(staff.id);

    const markup = await renderPage();

    expect(markup).not.toContain('Take this blocker down?');
    expect(markup).not.toContain('This cannot be undone.');
    expect(markup).not.toContain('Close blocker');
  });

  it('offers only "Take down" on a blocker that is closed, and says when Volta’s team closed it (I5)', async () => {
    const { blockerId: closedId } = await postBlocker(ctx, asker, { headline: 'Closed by staff' });
    await runAs(ctx.db, { kind: 'person', personId: staff.id }, (sql) =>
      sql.query(`select network.close_blocker_as_staff($1::uuid, 'solved', $2::timestamptz)`, [
        closedId,
        NOW.toISOString(),
      ]),
    );
    ctx.connections.session.signIn(staff.id);

    const markup = await renderPage(closedId);

    expect(markup).toContain("Closed by Volta's team");
    // Staff say how it ended and nothing more: the cell does not ask after a "What helped?" line.
    expect(markup).not.toContain('No line written');
    expect(markup).toMatch(/<h2[^>]*>Take down<\/h2>/);
    expect(markup).not.toContain('Mark as closed');
    expect(markup).not.toContain('role="radio"');
    expect(markup).toMatch(/<button[^>]*>Take down<\/button>/);
  });

  describe('"Who to ask next" (E14)', () => {
    it('explains what naming a founder does, and lists who can be named with the button', async () => {
      ctx.connections.session.signIn(staff.id);

      const markup = await renderPage();

      expect(markup).toMatch(/<h2[^>]*>Who to ask next<\/h2>/);
      expect(markup).toContain(
        'They will be asked about this blocker in the next weekly email, in place of the automatic match.',
      );
      expect(markup).toMatch(/<label[^>]*>Founder to ask<\/label>/);
      expect(markup).toContain('<option value="" selected="">Pick a founder</option>');
      expect(markup).toContain(`<option value="${helper.id}">Sam Oduya, Tidewrack Labs</option>`);
      expect(markup).toMatch(/<button[^>]*type="submit"[^>]*>Ask in the next weekly email</);
      expect(getStaffAskRequest).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ person: expect.objectContaining({ personId: staff.id }) }),
        { blockerId },
      );
    });

    it('lists the founders by company, then by name, whatever order they come in', async () => {
      const kelpline = await insertCompany(ctx, { name: 'Kelpline Systems' });
      const priya = await insertFounder(ctx, kelpline, { fullName: 'Priya Raman' });
      const aiko = await insertFounder(ctx, kelpline, { fullName: 'Aiko Mori' });
      vi.mocked(listStaffAskCandidates).mockResolvedValue(
        [helper, priya, aiko].map((each) => ({
          personId: each.id,
          companyId: each.companyId ?? '',
        })),
      );
      ctx.connections.session.signIn(staff.id);

      const markup = await renderPage();

      const founders = [...markup.matchAll(/<option value="[0-9a-f-]{36}"[^>]*>([^<]+)</g)].map(
        (match) => match[1],
      );
      expect(founders).toEqual([
        'Aiko Mori, Kelpline Systems',
        'Priya Raman, Kelpline Systems',
        'Sam Oduya, Tidewrack Labs',
      ]);
    });

    it('shows no name and no "Clear" while nobody is named', async () => {
      ctx.connections.session.signIn(staff.id);

      const markup = await renderPage();

      expect(markup).not.toContain('will be asked in the next weekly email.');
      expect(markup).not.toMatch(/<button[^>]*>Clear<\/button>/);
    });

    it('shows the name that is waiting: who, named by whom and when, with "Clear"', async () => {
      vi.mocked(getStaffAskRequest).mockResolvedValue(waitingName());
      ctx.connections.session.signIn(staff.id);

      const markup = await renderPage();

      expect(markup).toContain(
        'Sam Oduya (Tidewrack Labs) will be asked in the next weekly email.',
      );
      expect(markup).toContain(`Named by ${staff.fullName} on 20 Nov 2026.`);
      expect(markup).toContain('Until then nobody else is asked about this blocker.');
      expect(markup).toMatch(/<button[^>]*aria-label="Clear Sam Oduya"[^>]*>Clear<\/button>/);
      expect(markup).not.toContain('Not asked on');
    });

    it('says in plain words why the last weekly email could not ask the named founder', async () => {
      vi.mocked(getStaffAskRequest).mockResolvedValue(
        waitingName({ reason: 'asks_switched_off', at: new Date('2026-11-24T13:00:00.000Z') }),
      );
      ctx.connections.session.signIn(staff.id);

      const markup = await renderPage();

      expect(markup).toContain(
        'Not asked on 24 Nov 2026. They have switched off the weekly email, or the asks in it.',
      );
      expect(markup).toContain('The name keeps waiting for the next weekly email.');
      // The reason is a sentence, never the database's word for it.
      expect(markup).not.toContain('asks_switched_off');
    });

    it('shows a name whose ask went out as used up, with no "Clear"', async () => {
      vi.mocked(getStaffAskRequest).mockResolvedValue({
        blockerId,
        helperId: helper.id,
        requestedByPersonId: staff.id,
        requestedAt: NOW,
        state: 'sent',
        sentAt: new Date('2026-11-24T13:00:00.000Z'),
      });
      ctx.connections.session.signIn(staff.id);

      const markup = await renderPage();

      expect(markup).toContain('Sam Oduya (Tidewrack Labs) was asked on 24 Nov 2026.');
      expect(markup).toContain('That name is used up, and the automatic match is on again.');
      expect(markup).not.toMatch(/<button[^>]*>Clear<\/button>/);
      expect(markup).toMatch(/<button[^>]*type="submit"[^>]*>Ask in the next weekly email</);
    });

    it('says so when there is nobody to name, and shows no list', async () => {
      vi.mocked(listStaffAskCandidates).mockResolvedValue([]);
      ctx.connections.session.signIn(staff.id);

      const markup = await renderPage();

      expect(markup).toContain('There is no founder to name yet.');
      expect(markup).not.toContain('<select');
    });

    it('says why nobody can be named for an Only Volta blocker, and asks for no name or list', async () => {
      const { blockerId: onlyVoltaId } = await postBlocker(ctx, asker, {
        headline: 'Only for Volta',
        sharingChoice: 'volta_only',
      });
      ctx.connections.session.signIn(staff.id);

      const markup = await renderPage(onlyVoltaId);

      expect(markup).toMatch(/<h2[^>]*>Who to ask next<\/h2>/);
      expect(markup).toContain(
        'This blocker is shared with Volta only, so no founder is asked about it and nobody can be named.',
      );
      expect(markup).not.toContain('<select');
      expect(markup).not.toContain('Ask in the next weekly email');
      expect(getStaffAskRequest).not.toHaveBeenCalled();
      expect(listStaffAskCandidates).not.toHaveBeenCalled();
    });

    it('says why nobody can be named for a closed blocker', async () => {
      const { blockerId: closedId } = await postBlocker(ctx, asker, { headline: 'Closed since' });
      await closeBlocker(ctx, asker, closedId, { status: 'no_longer_priority' });
      ctx.connections.session.signIn(staff.id);

      const markup = await renderPage(closedId);

      expect(markup).toContain('This blocker is closed, so nobody is asked about it any more.');
      expect(markup).not.toContain('<select');
      expect(getStaffAskRequest).not.toHaveBeenCalled();
    });

    it('shows a coach nothing of it: not the section, not who is named, not who could be', async () => {
      vi.mocked(getStaffAskRequest).mockResolvedValue(waitingName());
      ctx.connections.session.signIn(coach.id);

      const markup = await renderPage();

      expect(markup).not.toContain('Who to ask next');
      expect(markup).not.toContain('Sam Oduya');
      expect(markup).not.toContain('<select');
      expect(getStaffAskRequest).not.toHaveBeenCalled();
      expect(listStaffAskCandidates).not.toHaveBeenCalled();
    });
  });

  it('has no text box: nothing on the page changes a word of the blocker (B12)', async () => {
    ctx.connections.session.signIn(staff.id);

    const markup = await renderPage();

    expect(markup).not.toContain('<textarea');
    expect(markup).not.toContain('<input');
  });

  it('never shows the blocker’s original text or its wording, even to staff', async () => {
    ctx.connections.session.signIn(staff.id);

    const markup = await renderPage();

    expect(markup).not.toContain(ORIGINAL_TEXT);
    expect(markup).not.toContain('Harbourline');
    expect(markup).not.toContain(WORDING);
  });

  it('says so when no reply and no call offer has been sent', async () => {
    vi.mocked(getHelpInFullForStaff).mockResolvedValue(
      ok({ ...helpInFull(), replies: [], callOffers: [] }),
    );
    ctx.connections.session.signIn(staff.id);

    const markup = await renderPage();

    expect(markup).toContain('No reply has been sent on this blocker.');
    expect(markup).toContain('No call offer has been sent on this blocker.');
  });

  it('shows a coach the one notice and nothing of the blocker, and asks for no words (privacy rule 4)', async () => {
    ctx.connections.session.signIn(coach.id);

    const markup = await renderPage();

    expect(markup).toContain('This is not available for your account.');
    expect(markup).not.toContain(HEADLINE);
    expect(markup).not.toContain('Mei Tanaka');
    expect(markup).not.toContain('Sam Oduya');
    expect(markup).not.toContain(REPLY_WORDS);
    expect(markup).not.toContain(CALL_NOTE);
    expect(markup).not.toContain('booking.example');
    expect(getHelpInFullForStaff).not.toHaveBeenCalled();
  });

  it.each([
    ['the founder who asked', () => asker],
    ['the founder who replied', () => helper],
  ])('shows %s the one notice and nothing of the blocker', async (_who, person) => {
    ctx.connections.session.signIn(person().id);

    const markup = await renderPage();

    expect(markup).toContain('This is not available for your account.');
    expect(markup).not.toContain(HEADLINE);
    expect(markup).not.toContain(REPLY_WORDS);
    expect(getHelpInFullForStaff).not.toHaveBeenCalled();
  });

  it('shows staff the one notice while the off switch is set', async () => {
    offCtx.connections.session.signIn(staff.id);
    contexts.current = offCtx;

    const markup = await renderPage();

    expect(markup).toContain('The Founders Circle is not available right now.');
    expect(markup).not.toContain(HEADLINE);
    expect(getHelpInFullForStaff).not.toHaveBeenCalled();
  });

  it('ends in "not found" for a blocker that does not exist, and for an address that is not an id', async () => {
    ctx.connections.session.signIn(staff.id);

    expect(await digestThrownBy(UNKNOWN_BLOCKER_ID)).toBe(NOT_FOUND_DIGEST);
    expect(await digestThrownBy('not-a-blocker')).toBe(NOT_FOUND_DIGEST);
    expect(getHelpInFullForStaff).not.toHaveBeenCalled();
  });

  it('gives a coach the same notice for a blocker that does not exist: nothing to learn from it', async () => {
    ctx.connections.session.signIn(coach.id);

    const markup = await renderPage(UNKNOWN_BLOCKER_ID);

    expect(markup).toContain('This is not available for your account.');
  });
});
