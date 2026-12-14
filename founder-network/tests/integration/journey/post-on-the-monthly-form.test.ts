/**
 * The journey, step 1: a founder writes two blockers on the monthly update, "Next", approves the
 * cards, "Submit" (F1, F2, C3; spec 02 A5; spec 08 S1, S4, S6; ASSUMPTIONS B1, B2, B10; Laura 20
 * Nov, L1; privacy rules 1, 2 and 5).
 *
 * Nothing is replaced: the real blockers, tidy, topics, board, help and matching features on a
 * real (in-memory) database, with the rule-based stand-in behind the AI seam. The checks are on
 * what each person can and cannot see once the save is done.
 */

import { randomUUID } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  getAddBlockerPage,
  getBlockersFormSection,
  getMyOpenBlockersSection,
  getNetworkDashboardCard,
  postBlocker,
  previewBlockers,
  submitUpdateWithBlockers,
} from '@/features/blockers';
import {
  shownCards,
  toNewBlockerInputs,
  withCard,
  withKeptAsOne,
  withListedTopic,
  withSharingChoice,
} from '@/features/blockers/card-state';
import { getHelpBoard } from '@/features/board';
import { atlanticMonthOf } from '@/features/matching';

import { asServiceInTest } from '../../support/database';
import {
  insertBeenThereHistory,
  insertCoach,
  insertCompanyWithFounder,
  insertFounder,
  insertStartingTopics,
  insertTeamMember,
  TEST_TOPICS,
} from '../../support/factories';

import {
  asksAbout,
  countRowsOf,
  createJourneyContext,
  finishCards,
  found,
  postThroughMonthlyForm,
  pressNext,
  runJobNow,
  signedInAs,
  withAiUnavailable,
  type JourneyContext,
} from './journey-fixtures';

const BUYER_TEXT =
  'A hospital procurement team has had our enterprise contract for five months. How do we get procurement moving again?';
const RUNWAY_TEXT =
  'We have eleven weeks of runway left and cash flow is tight. What should we cut first?';
const HIRING_TEXT = 'We need to recruit a first engineer and cannot match a big-company salary.';
const GRANT_TEXT = 'Our IRAP grant claim has been stuck in review for two months.';
const FIFTH_TEXT = 'Nobody has paid us yet and we need a first paying customer this quarter.';
const TWO_PROBLEMS_TEXT =
  'We cannot recruit a senior engineer at the salary we can pay. Separately, our runway is down to four months and cash flow is tight.';
const NOT_A_BLOCKER_TEXT = 'Nothing new this month, all good.';

describe('the journey, step 1: two blockers on the monthly update', () => {
  let ctx: JourneyContext;

  beforeEach(async () => {
    ctx = await createJourneyContext();
    await insertStartingTopics(ctx);
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  it('shows an empty section with four slots, and "Next" makes two cards without saving anything', async () => {
    const { founder: asker } = await insertCompanyWithFounder(ctx);
    const asAsker = await signedInAs(ctx, asker);
    const updateMonth = atlanticMonthOf(ctx.clock.now());

    expect(await getBlockersFormSection(asAsker, { updateMonth })).toEqual({
      updateMonth: '2026-11',
      openBlockers: [],
      slots: { openCount: 0, maxOpen: 4, remaining: 4 },
    });

    const form = await pressNext(asAsker, [BUYER_TEXT, RUNWAY_TEXT]);

    // The rule-based stand-in is "the AI" to everything above the seam (CONTRACTS, position 27).
    expect(form.preview.notABlockerBoxIds).toEqual([]);
    expect(form.preview.slotsForNewBlockers).toBe(4);
    expect(form.preview.cards.map((card) => [card.source, card.asOne.topic])).toMatchObject([
      ['ai', { kind: 'placed', topic: { id: TEST_TOPICS.b2bEnterprise.id } }],
      ['ai', { kind: 'placed', topic: { id: TEST_TOPICS.cashflow.id } }],
    ]);
    expect(form.preview.cards.map((card) => card.asOne.ownWords)).toEqual([
      BUYER_TEXT,
      RUNWAY_TEXT,
    ]);
    // The list behind "Change" is the whole active list, "Something else" last.
    expect(form.preview.topicGroups.at(-1)?.topics.map((topic) => topic.id)).toEqual([
      TEST_TOPICS.somethingElse.id,
    ]);
    // Privacy rule 5: the preview stored nothing, and a card with no choice cannot be sent (B1).
    expect(await countRowsOf(ctx, 'blockers')).toBe(0);
    expect(await countRowsOf(ctx, 'shared_blockers')).toBe(0);
    expect(toNewBlockerInputs(form.cards)).toBeNull();
  });

  it('saves both with the update in one Submit, and each person then sees what they should', async () => {
    const { company, founder: asker } = await insertCompanyWithFounder(ctx);
    const coFounder = await insertFounder(ctx, company);
    const { founder: otherFounder } = await insertCompanyWithFounder(ctx);
    const coach = await insertCoach(ctx);

    const saved = await postThroughMonthlyForm(
      ctx,
      asker,
      [BUYER_TEXT, RUNWAY_TEXT],
      'without_name',
    );

    expect(
      saved.map((blocker) => [blocker.wasNew, blocker.topic.id, blocker.topicWasAdded]),
    ).toEqual([
      [true, TEST_TOPICS.b2bEnterprise.id, false],
      [true, TEST_TOPICS.cashflow.id, false],
    ]);
    const savedIds = saved.map((blocker) => blocker.blockerId);

    // The update itself went in with the same save (spec 08 S6).
    const updates = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ month: string; submitted_by: string }>(
        `select u.month, u.submitted_by from os.monthly_updates u where u.company_id = $1`,
        [company.id],
      ),
    );
    expect(updates).toEqual([{ month: '2026-11', submitted_by: asker.id }]);

    // The asker and their co-founder see the same two cards, newest first (B14).
    for (const person of [asker, coFounder]) {
      const own = await getMyOpenBlockersSection(await signedInAs(ctx, person));
      expect(own.slots).toEqual({ openCount: 2, maxOpen: 4, remaining: 2 });
      expect(own.cards.map((card) => card.blockerId).sort()).toEqual([...savedIds].sort());
      expect(own.cards.map((card) => card.standing)).toEqual([
        { kind: 'waiting' },
        { kind: 'waiting' },
      ]);
    }
    const dashboardCard = await getNetworkDashboardCard(await signedInAs(ctx, asker));
    expect(dashboardCard?.openBlockers.map((line) => line.blockerId).sort()).toEqual(
      [...savedIds].sort(),
    );

    // Another founder sees both on the board, with no name and no company (privacy rule 2).
    const board = await getHelpBoard(await signedInAs(ctx, otherFounder));
    const cards = [...board.beenThere, ...board.rest];
    expect(cards.map((card) => card.blockerId).sort()).toEqual([...savedIds].sort());
    expect(cards.map((card) => card.author)).toEqual([{ kind: 'unnamed' }, { kind: 'unnamed' }]);
    for (const hidden of [asker.fullName, company.name, asker.id, company.id]) {
      expect(JSON.stringify(board)).not.toContain(hidden);
    }
    // Since 11 Dec a board card carries the wording the founder chose to share, for the board's
    // search. Here the card was kept as written, so that wording is the founder's own words.
    expect(cards.map((card) => card.wording).sort()).toEqual([BUYER_TEXT, RUNWAY_TEXT].sort());
    // The asker's own company never sees its own blockers on the board (spec 03 R19).
    const ownBoard = await getHelpBoard(await signedInAs(ctx, coFounder));
    expect([...ownBoard.beenThere, ...ownBoard.rest]).toEqual([]);

    // A coach has no monthly form section and no dashboard card of the network.
    const asCoach = await signedInAs(ctx, coach);
    expect(await getBlockersFormSection(asCoach, { updateMonth: '2026-11' })).toBeNull();
    expect(await getNetworkDashboardCard(asCoach)).toBeNull();
  });

  it('does not save a second copy when Submit is pressed twice', async () => {
    const { founder: asker } = await insertCompanyWithFounder(ctx);
    const asAsker = await signedInAs(ctx, asker);
    const form = await pressNext(asAsker, [BUYER_TEXT, RUNWAY_TEXT]);
    const save = {
      updateMonth: '2026-11',
      updateAnswers: { went_well: 'Two pilots signed.' },
      statusTaps: [],
      newBlockers: finishCards(form, 'with_name'),
    };

    const first = await submitUpdateWithBlockers(asAsker, save);
    const second = await submitUpdateWithBlockers(asAsker, save);

    expect(first).toMatchObject({ ok: true, value: { updateWasRecorded: true } });
    if (!second.ok) throw new Error(`The second press was refused: ${second.error.reason}`);
    expect(second.value.savedBlockers.map((blocker) => blocker.wasNew)).toEqual([false, false]);
    expect(await countRowsOf(ctx, 'blockers')).toBe(2);
  });

  it('refuses a fifth open blocker, at "Next" and at a save sent past the page', async () => {
    const { founder: asker } = await insertCompanyWithFounder(ctx);
    const asAsker = await signedInAs(ctx, asker);
    await postThroughMonthlyForm(ctx, asker, [BUYER_TEXT, RUNWAY_TEXT], 'without_name');

    // Two more during the month, on the add-a-blocker page (spec 01 B-1).
    expect(await getAddBlockerPage(asAsker)).toEqual({
      slots: { openCount: 2, maxOpen: 4, remaining: 2 },
    });
    const more = await pressNext(asAsker, [HIRING_TEXT, GRANT_TEXT]);
    const posted = await postBlocker(asAsker, { blockers: finishCards(more, 'volta_only') });
    expect(posted).toMatchObject({ ok: true });
    expect(await getAddBlockerPage(asAsker)).toEqual({
      slots: { openCount: 4, maxOpen: 4, remaining: 0 },
    });

    // "Next" refuses before the text goes anywhere (B10).
    const fifthPreview = await previewBlockers(asAsker, {
      boxes: [{ boxId: randomUUID(), text: FIFTH_TEXT }],
      closingBlockerIds: [],
    });
    expect(fifthPreview).toMatchObject({
      ok: false,
      error: { code: 'conflict', reason: 'blocker_cap_reached' },
    });

    // A finished card sent straight to either save is refused as well, and nothing is stored.
    const [aFinishedCard] = finishCards(more, 'without_name');
    if (aFinishedCard === undefined) throw new Error('Expected a finished card.');
    const fifthCard = { ...aFinishedCard, id: randomUUID() };
    expect(await postBlocker(asAsker, { blockers: [fifthCard] })).toMatchObject({
      ok: false,
      error: { code: 'conflict', reason: 'blocker_cap_reached' },
    });
    // On the form, the two added during the month first get the tap the form asks for (spec 01
    // B-8), so the refusal is the cap's and not a missing status.
    const section = await getBlockersFormSection(asAsker, { updateMonth: '2026-11' });
    const openOnForm = section?.openBlockers ?? [];
    expect(openOnForm).toHaveLength(4);
    const fifthOnForm = await submitUpdateWithBlockers(asAsker, {
      updateMonth: '2026-11',
      updateAnswers: {},
      statusTaps: openOnForm
        .filter((blocker) => blocker.needsStatusTap)
        .map((blocker) => ({
          blockerId: blocker.blockerId,
          status: 'still_stuck' as const,
          tapId: randomUUID(),
          outcome: null,
        })),
      newBlockers: [fifthCard],
    });
    expect(fifthOnForm).toMatchObject({
      ok: false,
      error: { code: 'conflict', reason: 'blocker_cap_reached' },
    });
    expect(await countRowsOf(ctx, 'blockers')).toBe(4);

    // An Only Volta blocker counts towards the cap and reaches no other founder (privacy rule 1).
    expect(await countRowsOf(ctx, 'shared_blockers')).toBe(2);
  });

  it('makes two cards of a box that holds two problems, saves each under its own topic, and one card when the founder keeps it as one', async () => {
    const { founder: asker } = await insertCompanyWithFounder(ctx);
    const asAsker = await signedInAs(ctx, asker);

    const form = await pressNext(asAsker, [TWO_PROBLEMS_TEXT, NOT_A_BLOCKER_TEXT]);

    // "Nothing to share" gets no card (spec 06 B1); the other box is offered as two (B9).
    expect(form.preview.notABlockerBoxIds).toHaveLength(1);
    expect(form.preview.cards).toHaveLength(1);
    expect(shownCards(form.cards).map((shown) => shown.place)).toEqual(['first', 'second']);
    const asTwo = finishCards(form, 'without_name');
    expect(asTwo.map((card) => card.topic)).toMatchObject([
      { kind: 'listed', topicId: TEST_TOPICS.hiring.id, setBy: 'ai' },
      { kind: 'listed', topicId: TEST_TOPICS.cashflow.id, setBy: 'ai' },
    ]);
    // Each half's own words are a word-for-word part of what was typed.
    for (const card of asTwo) expect(TWO_PROBLEMS_TEXT).toContain(card.originalText);

    // "Keep as one blocker" is one tap, and the one card is the whole box.
    const { boxId } = found(form.cards[0], 'the box with two problems');
    const keptAsOne = withKeptAsOne(form.cards, boxId, true);
    const asOne = finishCards({ ...form, cards: keptAsOne }, 'without_name');
    expect(asOne.map((card) => card.originalText)).toEqual([TWO_PROBLEMS_TEXT]);

    const saved = await submitUpdateWithBlockers(asAsker, {
      updateMonth: '2026-11',
      updateAnswers: {},
      statusTaps: [],
      newBlockers: asTwo,
    });
    if (!saved.ok) throw new Error(`"Submit" was refused: ${saved.error.reason}`);
    expect(saved.value.savedBlockers.map((blocker) => blocker.topic.id)).toEqual([
      TEST_TOPICS.hiring.id,
      TEST_TOPICS.cashflow.id,
    ]);
    expect((await getMyOpenBlockersSection(asAsker)).slots.remaining).toBe(2);
  });

  it('takes known names and contact details out before a card is saved, so none reaches another founder', async () => {
    const { company, founder: asker } = await insertCompanyWithFounder(ctx);
    const teammate = await insertTeamMember(ctx, company, 'Dana Whitlock');
    const { founder: otherFounder } = await insertCompanyWithFounder(ctx);
    const typed = `${teammate} at ${company.name} keeps losing enterprise deals in procurement. Email me at ${asker.email} or call 902-555-0199.`;

    const [saved] = await postThroughMonthlyForm(ctx, asker, [typed], 'without_name');

    expect(saved).toMatchObject({ topic: { id: TEST_TOPICS.b2bEnterprise.id } });
    const board = JSON.stringify(await getHelpBoard(await signedInAs(ctx, otherFounder)));
    expect(board).toContain(found(saved, 'the saved blocker').blockerId);
    for (const hidden of [teammate, 'Whitlock', company.name, asker.email, '902-555-0199']) {
      expect(board).not.toContain(hidden);
    }
  });

  it('still posts, and still gets asked about, a blocker written while the AI seam is down: the founder picks the topic the word rules guessed', async () => {
    const { founder: asker } = await insertCompanyWithFounder(ctx);
    const { founder: helper } = await insertCompanyWithFounder(ctx);
    await insertBeenThereHistory(ctx, helper, TEST_TOPICS.b2bEnterprise.id, {
      source: 'solved',
      at: new Date('2026-03-14T12:00:00.000Z'),
    });
    const asAsker = await signedInAs(withAiUnavailable(ctx), asker);

    const form = await pressNext(asAsker, [BUYER_TEXT]);

    // C8: the fallback card. "Topic: pick one", with the word rules' guesses.
    expect(form.preview.cards).toMatchObject([
      {
        source: 'fallback',
        split: null,
        asOne: {
          ownWords: BUYER_TEXT,
          anonymity: 'not_checked',
          showsRecognitionWarning: true,
          topicCertainty: 'picked',
          topic: {
            kind: 'not_sure',
            reason: 'no_verdict',
            guessedBy: 'rules',
            guesses: [{ id: TEST_TOPICS.b2bEnterprise.id }],
          },
        },
      },
    ]);
    // A who-sees-it choice alone does not finish the card: the topic is the founder's to pick.
    let cards = [...form.cards];
    for (const shown of shownCards(cards)) {
      cards = withCard(cards, shown.card.id, (card) => withSharingChoice(card, 'without_name'));
    }
    expect(toNewBlockerInputs(cards)).toBeNull();
    for (const shown of shownCards(cards)) {
      cards = withCard(cards, shown.card.id, (card) =>
        withListedTopic(card, TEST_TOPICS.b2bEnterprise.id),
      );
    }
    const finished = toNewBlockerInputs(cards);
    expect(finished).toMatchObject([
      { topic: { kind: 'listed', topicId: TEST_TOPICS.b2bEnterprise.id, setBy: 'rules' } },
    ]);

    const posted = await postBlocker(asAsker, { blockers: finished ?? [] });
    if (!posted.ok) throw new Error(`The save was refused: ${posted.error.reason}`);
    const { blockerId } = found(posted.value[0], 'the saved blocker');

    // A topic the founder picked is a topic: the weekly job asks about it (E7).
    ctx.clock.set('2026-11-03T13:00:00.000Z');
    expect(await runJobNow(ctx, 'weekly_digest')).toMatchObject({ asksSent: 1 });
    expect((await asksAbout(ctx, blockerId)).map((ask) => ask.helperId)).toEqual([helper.id]);
  });
});
