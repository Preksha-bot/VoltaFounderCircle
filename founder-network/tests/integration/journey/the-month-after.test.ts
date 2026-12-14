/**
 * The journey, the weeks after help was given: the question "Did you and … talk?" as the weekly
 * email and the dashboard card carry it, and the NEXT month's update form, where the open
 * blockers come back for a status (F3, F10, F11, C3, C4; spec 01 B-8, B-9, E-2; spec 04 C21 to
 * C25; ASSUMPTIONS B10, B11, G9, G10; CONTRACTS section 7, positions 7 and 8).
 *
 * Nothing is replaced. Each test is a place where three features must agree: help keeps the
 * count the digest raises and the blockers feature's dashboard card reads; the blockers feature
 * takes "who helped" from the help feature and the database checks it again.
 */

import { randomUUID } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  getBlockersFormSection,
  getMyOpenBlockersSection,
  getNetworkDashboardCard,
  listPastBlockers,
  postBlocker,
  submitUpdateWithBlockers,
  type StatusTapInput,
} from '@/features/blockers';
import {
  closingBlockerIds,
  hasEveryRequiredTap,
  newStatusDraft,
  toStatusTapInputs,
  type StatusDraft,
} from '@/features/blockers/form-state';
import { searchSharedAnswers } from '@/features/board';
import { answerDidYouTalk, recordBookingTap } from '@/features/help';
import { atlanticMonthOf } from '@/features/matching';

import { insertStartingTopics, TEST_TOPICS } from '../../support/factories';

import {
  arriveAtHelpGiven,
  BUYER_HEADLINE,
  countRowsOf,
  createJourneyContext,
  emailsTo,
  finishCards,
  found,
  pathOfLink,
  pressNext,
  runJobNow,
  signedInAs,
  type HelpGiven,
  type JourneyContext,
} from './journey-fixtures';

const RUNWAY_TEXT =
  'We have eleven weeks of runway left and cash flow is tight. What should we cut first?';
const HIRING_TEXT = 'We need to recruit a first engineer and cannot match a big-company salary.';
const GRANT_TEXT = 'Our IRAP grant claim has been stuck in review for two months.';
const NEW_TEXT = 'Nobody has paid us yet and we need a first paying customer this quarter.';
const WHAT_HELPED = 'A one-page summary for their procurement lead.';

describe('the journey, the weeks and the month after help was given', () => {
  let ctx: JourneyContext;
  let world: HelpGiven;

  beforeEach(async () => {
    ctx = await createJourneyContext();
    await insertStartingTopics(ctx);
    world = await arriveAtHelpGiven(ctx);
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  it('asks "Did you and … talk?" again after "Not yet", in the email and on the dashboard, and stops after the email has asked twice (G10)', async () => {
    const { asker, offerId, secondHelper } = world;
    const asAsker = await signedInAs(ctx, asker);
    const [helperFirstName = ''] = secondHelper.fullName.split(' ');
    const question = `Did you and ${helperFirstName} talk?`;
    ctx.clock.set('2026-11-06T10:00:00.000Z');
    expect(await recordBookingTap(asAsker, { offerId })).toMatchObject({ ok: true });

    /** Runs the week's email and says whether the asker was asked, by email and on the card. */
    async function askedInWeekOf(run: string): Promise<{ byEmail: boolean; onTheCard: boolean }> {
      ctx.connections.email.clear();
      ctx.clock.set(run);
      await runJobNow(ctx, 'weekly_digest');
      const card = await getNetworkDashboardCard(asAsker);
      return {
        byEmail: emailsTo(ctx, asker).some((email) => email.textBody.includes(question)),
        onTheCard: (card?.didYouTalkQuestions ?? []).some((each) => each.offerId === offerId),
      };
    }

    // Week 1: asked by email, and it waits on the card.
    expect(await askedInWeekOf('2026-11-10T13:00:00.000Z')).toEqual({
      byEmail: true,
      onTheCard: true,
    });
    expect(await answerDidYouTalk(asAsker, { offerId, answer: 'not_yet' })).toEqual({
      ok: true,
      value: 'not_yet',
    });
    expect((await getNetworkDashboardCard(asAsker))?.didYouTalkQuestions).toMatchObject([
      { offerId, currentAnswer: 'not_yet' },
    ]);

    // Week 2: asked once more. After that it is dropped, from the email and from the card.
    expect(await askedInWeekOf('2026-11-17T13:00:00.000Z')).toEqual({
      byEmail: true,
      onTheCard: false,
    });
    expect(await askedInWeekOf('2026-11-24T13:00:00.000Z')).toEqual({
      byEmail: false,
      onTheCard: false,
    });
    // The helper was never thanked for a call that has not happened.
    expect(emailsTo(ctx, secondHelper)).toEqual([]);
  });

  it('reminds the asker each week of the new month that the blocker waits for a status, with a link to its page', async () => {
    const { asker, coFounder, blockerId } = world;

    // Still November: the blocker was posted this month, so nothing is asked.
    ctx.connections.email.clear();
    ctx.clock.set('2026-11-24T13:00:00.000Z');
    await runJobNow(ctx, 'weekly_digest');
    expect(
      emailsTo(ctx, asker).filter((email) => email.textBody.includes('waiting for a status')),
    ).toEqual([]);

    ctx.connections.email.clear();
    ctx.clock.set('2026-12-01T13:00:00.000Z');
    await runJobNow(ctx, 'weekly_digest');
    const [reminder] = emailsTo(ctx, asker);
    const { textBody } = found(reminder, 'the December email to the asker');
    expect(textBody).toContain(`Still waiting for a status: "${BUYER_HEADLINE}" (since Nov)`);
    expect(pathOfLink(textBody, 'Set a status')).toBe(`/network/blockers/${blockerId}`);
    // The founder who posted it is reminded, never their co-founder (G15).
    expect(emailsTo(ctx, coFounder)).toEqual([]);
  });

  it("lists the open blockers on the next month's form with who helped, wants a status for each, and one Submit closes one and posts a new one in the freed slot", async () => {
    const { asker, coFounder, blockerId, firstHelper, secondHelper, outsider } = world;
    const asAsker = await signedInAs(ctx, asker);
    // Three more during November, on the add-a-blocker page: the company is at its cap of four.
    const more = await pressNext(asAsker, [RUNWAY_TEXT, HIRING_TEXT, GRANT_TEXT]);
    expect(await postBlocker(asAsker, { blockers: finishCards(more, 'volta_only') })).toMatchObject(
      { ok: true },
    );

    // December: either founder of the company opens the form (B14).
    ctx.clock.set('2026-12-02T12:00:00.000Z');
    const updateMonth = atlanticMonthOf(ctx.clock.now());
    const asCoFounder = await signedInAs(ctx, coFounder);
    const section = found(
      await getBlockersFormSection(asCoFounder, { updateMonth }),
      'the blocker section of the December form',
    );
    expect(section.updateMonth).toBe('2026-12');
    expect(section.slots).toEqual({ openCount: 4, maxOpen: 4, remaining: 0 });
    expect(section.openBlockers.map((blocker) => blocker.needsStatusTap)).toEqual([
      true,
      true,
      true,
      true,
    ]);
    // Oldest first, and the "Who helped?" choices are the two founders who helped (F11).
    const [buyer, ...others] = section.openBlockers;
    expect(buyer).toMatchObject({ blockerId, headline: BUYER_HEADLINE });
    expect(
      found(buyer, 'the buyer blocker')
        .helpers.map((helper) => helper.personId)
        .sort(),
    ).toEqual([firstHelper.id, secondHelper.id].sort());
    expect(others.flatMap((blocker) => blocker.helpers)).toEqual([]);

    // The form's own state: "Solved with a founder's help" on one, "Still stuck" on the rest.
    const stillStuck: StatusDraft[] = others.map((blocker) => ({
      ...newStatusDraft(blocker.blockerId, randomUUID),
      status: 'still_stuck',
    }));
    const solved: StatusDraft = {
      ...newStatusDraft(blockerId, randomUUID),
      status: 'solved_with_help',
      whatHelped: WHAT_HELPED,
      share: 'share',
      helpedByPersonId: firstHelper.id,
    };
    expect(hasEveryRequiredTap(section.openBlockers, stillStuck)).toBe(false);
    const drafts = [solved, ...stillStuck];
    expect(hasEveryRequiredTap(section.openBlockers, drafts)).toBe(true);

    // "Next": the blocker being closed frees the one slot the new blocker needs (B10).
    const form = await pressNext(asCoFounder, [NEW_TEXT], closingBlockerIds(drafts));
    expect(form.preview.slotsForNewBlockers).toBe(1);
    const newBlockers = finishCards(form, 'with_name');
    const save = (statusTaps: readonly StatusTapInput[]) =>
      submitUpdateWithBlockers(asCoFounder, {
        updateMonth,
        updateAnswers: { went_well: 'Closed the hospital contract.' },
        statusTaps,
        newBlockers,
      });

    // A status left out, or "who helped" naming a founder who did not help: refused whole.
    expect(await save(toStatusTapInputs(stillStuck))).toMatchObject({
      ok: false,
      error: { code: 'invalid_input', reason: 'status_tap_missing' },
    });
    const namingAStranger = toStatusTapInputs([
      { ...solved, helpedByPersonId: outsider.id },
      ...stillStuck,
    ]);
    expect(await save(namingAStranger)).toMatchObject({
      ok: false,
      error: { code: 'invalid_input', reason: 'helped_by_not_a_helper' },
    });
    expect(await countRowsOf(ctx, 'blockers')).toBe(4);
    expect((await getMyOpenBlockersSection(asAsker)).slots.openCount).toBe(4);

    // The one Submit: four status taps, one new blocker, the update.
    const submitted = await save(toStatusTapInputs(drafts));
    if (!submitted.ok) throw new Error(`"Submit" was refused: ${submitted.error.reason}`);
    expect(submitted.value).toMatchObject({
      statusTapsApplied: 4,
      updateWasRecorded: true,
      savedBlockers: [{ wasNew: true, topic: { id: TEST_TOPICS.firstCustomer.id } }],
    });

    // Afterwards: four open again, the closed one in the past with who helped, its answer
    // shared, and nothing on the form left waiting for a status this month.
    const open = await getMyOpenBlockersSection(asAsker);
    expect(open.slots).toEqual({ openCount: 4, maxOpen: 4, remaining: 0 });
    expect(open.cards.map((card) => card.blockerId)).not.toContain(blockerId);
    expect(await listPastBlockers(asAsker)).toMatchObject([
      {
        blockerId,
        outcome: {
          finalStatus: 'solved_with_help',
          helpedByName: firstHelper.fullName,
          whatHelped: WHAT_HELPED,
          isWhatHelpedShared: true,
        },
      },
    ]);
    const shared = await searchSharedAnswers(await signedInAs(ctx, outsider), {
      query: null,
      topicId: TEST_TOPICS.b2bEnterprise.id,
    });
    expect(shared.answers.map((answer) => answer.whatHelped)).toEqual([WHAT_HELPED]);
    const after = await getBlockersFormSection(asAsker, { updateMonth });
    expect(after?.openBlockers.map((blocker) => blocker.needsStatusTap)).toEqual([
      false,
      false,
      false,
      false,
    ]);
    // No reminder next week: every open blocker had its status this month.
    ctx.connections.email.clear();
    ctx.clock.set('2026-12-08T13:00:00.000Z');
    await runJobNow(ctx, 'weekly_digest');
    for (const founder of [asker, coFounder]) {
      expect(
        emailsTo(ctx, founder).filter((email) => email.textBody.includes('waiting for a status')),
      ).toEqual([]);
    }
  });
});
