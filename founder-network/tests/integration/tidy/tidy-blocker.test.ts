/**
 * The tidy step against a real (in-memory) database and a scripted AI seam (F2; spec 05 A1 to
 * A5, D1 to D3; spec 06 C8, C12, C13, C16; ASSUMPTIONS C2 to C8; CONTRACTS section 5, tidy).
 *
 * What only this level can show: that layer 1 works from the names the OS holds for the founder
 * who is asking (read as that person, through the connection's views), that the request carries
 * this one blocker and the live topic list and nothing else, that a slow, failing or wrong
 * answer ends in the fallback card, and that nothing is saved and nothing of the text is logged.
 * The rules of each layer, case by case, are unit-tested in `tests/unit/features/tidy/`.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PLACEHOLDERS, readMarkedOffBlockerText } from '@/connections/ai/word-rules';
import type { TidyProvider, TidyProviderRequest } from '@/connections/types';
import { tidyBlocker, tidyBlockers, type TidiedBlocker, type TidyOutcome } from '@/features/tidy';
import { MAX_BLOCKER_TEXT_LENGTH } from '@/lib/limits';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import {
  insertCoach,
  insertCompany,
  insertFounder,
  insertTeamMember,
  insertTopic,
} from '../../support/factories';

import {
  blockerAnswer,
  cardAnswer,
  CO_FOUNDER_NAME,
  COMPANY_NAME,
  countSavedRows,
  FOUNDER_NAME,
  insertTidyPeople,
  newTopicAnswer,
  personContextWithLog,
  TEAM_MEMBER_NAME,
  type TidyPeople,
} from './tidy-fixtures';

/** A blocker that names the founder, both teammates and the company, with all three contacts. */
const TYPED_WITH_NAMES =
  'Mei Tanaka here from Tidewrack Labs. Sam and I cannot agree on hiring our first salesperson, ' +
  'and Priya Raman thinks we should wait. Reach me at mei@tidewrack.example, 902-555-0142 or ' +
  'https://cal.example.com/mei.';

/** The same blocker as the AI seam must be sent it (C6). */
const SENT_WITHOUT_NAMES =
  '[name] here from [company]. [name] and I cannot agree on hiring our first salesperson, ' +
  'and [name] thinks we should wait. Reach me at [email], [phone] or [link].';

/**
 * The same blocker as a card shows it when the founder's own words are kept (the fallback, C8):
 * what was taken out is said in plain words, never as a placeholder.
 */
const SHOWN_WITHOUT_NAMES =
  'A colleague here from our company. A colleague and I cannot agree on hiring our first ' +
  'salesperson, and a colleague thinks we should wait. Reach me at an email address, a phone ' +
  'number or a link.';

/** A blocker with nothing to take out, which the word rules place under "Hiring". */
const TYPED_PLAIN =
  'Hiring our first salesperson. I do not know who to look for or how to pay them.';

/** How long the tidy step waits for the AI seam in these tests (C8). */
const AI_TIMEOUT_MS = 60;

function cardOf(outcome: TidyOutcome): TidiedBlocker {
  if (outcome.kind !== 'blocker') throw new Error('Expected a card, got "nothing to share".');
  return outcome.asOne;
}

function sentTextOf(request: TidyProviderRequest | undefined): string {
  if (request === undefined) throw new Error('No request reached the AI seam.');
  return readMarkedOffBlockerText(request.blockerText);
}

describe('the tidy step', () => {
  let ctx: TestContext;
  let people: TidyPeople;

  beforeAll(async () => {
    ctx = await createTestContext({ config: { aiTimeoutMs: AI_TIMEOUT_MS } });
    people = await insertTidyPeople(ctx);
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  /** The requests this test made: the scripted provider keeps every request of the file. */
  let requestsBefore = 0;
  beforeEach(() => {
    requestsBefore = ctx.connections.ai.requests.length;
  });
  function requestsOfThisTest(): readonly TidyProviderRequest[] {
    return ctx.connections.ai.requests.slice(requestsBefore);
  }

  describe('layer 1: before anything leaves (spec 05 A3.1; C4, C6)', () => {
    it("replaces the founder's own name, their teammates', their company's and every contact detail", async () => {
      ctx.connections.ai.queueAnswer(blockerAnswer());

      await tidyBlocker(await personContext(ctx, people.founder.id), { text: TYPED_WITH_NAMES });

      expect(sentTextOf(requestsOfThisTest()[0])).toBe(SENT_WITHOUT_NAMES);
    });

    it('knows a co-founder who can sign in and a team member who cannot (spec 05 C2)', async () => {
      ctx.connections.ai.queueAnswer(blockerAnswer());

      await tidyBlocker(await personContext(ctx, people.founder.id), {
        text: `${CO_FOUNDER_NAME} and ${TEAM_MEMBER_NAME} disagree about our pricing page.`,
      });

      expect(sentTextOf(requestsOfThisTest()[0])).toBe(
        '[name] and [name] disagree about our pricing page.',
      );
    });

    it('takes out only the names the OS holds for THIS founder: another company stays (spec 05 A3.11)', async () => {
      ctx.connections.ai.queueAnswer(blockerAnswer());
      const text = `${FOUNDER_NAME} of ${COMPANY_NAME} mentioned that hiring is hard everywhere.`;

      await tidyBlocker(await personContext(ctx, people.otherFounder.id), { text });

      expect(sentTextOf(requestsOfThisTest()[0])).toBe(text);
    });

    it('takes an everyday-word name out at the start of a sentence too, once the text shows it is a name: the request and the fallback card agree', async () => {
      const company = await insertCompany(ctx, { name: 'Brackenfold Systems' });
      const founder = await insertFounder(ctx, company, { fullName: 'Nora Lindqvist' });
      await insertTeamMember(ctx, company, 'Will Sharpe');
      const asFounder = await personContext(ctx, founder.id);
      const text = 'Will is right about pricing. I told Will so, and nobody will pay monthly.';
      ctx.connections.ai.queueAnswer(blockerAnswer());
      ctx.connections.ai.failNext();

      await tidyBlocker(asFounder, { text });
      const fallback = await tidyBlocker(asFounder, { text });

      expect(sentTextOf(requestsOfThisTest()[0])).toBe(
        '[name] is right about pricing. I told [name] so, and nobody will pay monthly.',
      );
      expect(fallback).toMatchObject({ kind: 'blocker', source: 'fallback' });
      expect(cardOf(fallback).wording).toBe(
        'A colleague is right about pricing. I told a colleague so, and nobody will pay monthly.',
      );
      expect(cardOf(fallback).ownWords).toBe(text);
    });

    it('knows only their own name for a person without a company', async () => {
      const coach = await insertCoach(ctx, 'Elena Petrova');
      ctx.connections.ai.queueAnswer(blockerAnswer());

      await tidyBlocker(await personContext(ctx, coach.id), {
        text: `Elena here. ${COMPANY_NAME} asked me about hiring a salesperson.`,
      });

      expect(sentTextOf(requestsOfThisTest()[0])).toBe(
        `[name] here. ${COMPANY_NAME} asked me about hiring a salesperson.`,
      );
    });
  });

  describe('layer 2: the one request (spec 05 A3.4 to A3.6; C2)', () => {
    it('carries this one blocker as marked-off text and nothing about the founder', async () => {
      ctx.connections.ai.queueAnswer(blockerAnswer());

      await tidyBlocker(await personContext(ctx, people.founder.id), { text: TYPED_WITH_NAMES });

      const [request] = requestsOfThisTest();
      const everythingSent = JSON.stringify({ ...request, signal: undefined });
      expect(request?.blockerText).toBe(`<founder_text>\n${SENT_WITHOUT_NAMES}\n</founder_text>`);
      for (const secret of [
        'Mei',
        'Tanaka',
        'Tidewrack',
        'Sam',
        'Priya',
        'Raman',
        'tidewrack.example',
        '902-555-0142',
        'cal.example.com',
        people.founder.id,
        people.founder.companyId ?? 'no company',
      ]) {
        expect(everythingSent, secret).not.toContain(secret);
      }
    });

    it('sends the active topic list in its fixed order, and never a topic that was switched off (spec 06 C8, C17)', async () => {
      await insertTopic(ctx, {
        id: 'switched-off',
        broadName: 'Sales',
        specificName: 'A topic no longer offered',
        isActive: false,
        origin: 'starting_list',
      });
      ctx.connections.ai.queueAnswer(blockerAnswer());

      await tidyBlocker(await personContext(ctx, people.founder.id), { text: TYPED_PLAIN });

      const [request] = requestsOfThisTest();
      expect(request?.topicOptions.map((option) => option.id)).toEqual([
        'first-customer',
        'b2b-enterprise',
        'hiring',
        'grants',
        'cashflow',
        'other',
      ]);
      expect(request?.topicOptions[0]).toEqual({
        id: 'first-customer',
        broadName: 'Sales',
        specificName: 'First paying customer',
        example: 'Getting someone to pay you for the first time',
      });
    });

    it('makes one request per box, at the same time, and gives the cards in the order of the boxes (spec 06 C16)', async () => {
      // The first box never gets an answer; the second is answered at once. Had the requests
      // been made one after the other, the second would only have been made once the wait for
      // the first had run out, which aborts the first request's signal. So each request notes,
      // as it arrives, whether every request before it is still being waited for. No test
      // clock is watched: the order of events alone shows it.
      ctx.connections.ai.hangNext();
      ctx.connections.ai.queueAnswer(
        blockerAnswer(cardAnswer({ topic: { verdict: 'placed', topic_id: 'grants' } })),
      );
      const asFounder = await personContext(ctx, people.founder.id);
      const earlierOnesStillWaitedFor: boolean[] = [];
      const watchedAi: TidyProvider = {
        name: ctx.connections.ai.name,
        complete(request) {
          earlierOnesStillWaitedFor.push(
            requestsOfThisTest().every((earlier) => !earlier.signal.aborted),
          );
          return ctx.connections.ai.complete(request);
        },
      };

      const outcomes = await tidyBlockers(
        { ...asFounder, connections: { ...asFounder.connections, ai: watchedAi } },
        { texts: [TYPED_PLAIN, 'Applying for our first grant and the project plan is unclear.'] },
      );

      expect(earlierOnesStillWaitedFor).toEqual([true, true]);
      expect(requestsOfThisTest().map(sentTextOf)).toEqual([
        TYPED_PLAIN,
        'Applying for our first grant and the project plan is unclear.',
      ]);
      expect(outcomes.map((outcome) => outcome.kind === 'blocker' && outcome.source)).toEqual([
        'fallback',
        'ai',
      ]);
      expect(outcomes.map((outcome) => cardOf(outcome).ownWords)).toEqual([
        TYPED_PLAIN,
        'Applying for our first grant and the project plan is unclear.',
      ]);
    });
  });

  describe('layer 3: the answer is checked before it is shown (spec 05 A3.7; C3, C5)', () => {
    it('makes the card from an answer that passes, with the topic read from the live list', async () => {
      ctx.connections.ai.queueAnswer(
        blockerAnswer(
          cardAnswer({ identifying: ["a customer's name"], would_help: 'An intro to a recruiter' }),
        ),
      );

      const outcome = await tidyBlocker(await personContext(ctx, people.founder.id), {
        text: TYPED_WITH_NAMES,
      });

      expect(outcome).toMatchObject({ kind: 'blocker', source: 'ai', split: null });
      expect(cardOf(outcome)).toMatchObject({
        ownWords: TYPED_WITH_NAMES,
        headline: 'Hiring a first salesperson',
        wording: 'We cannot agree on hiring our first salesperson.',
        wouldHelp: 'An intro to a recruiter',
        anonymity: 'yes',
        showsRecognitionWarning: false,
        topicCertainty: 'placed',
        topic: { kind: 'placed', topic: { id: 'hiring', specificName: 'Hiring' } },
      });
    });

    it('lists what our server took out and what the AI listed, as kinds of thing (C7)', async () => {
      ctx.connections.ai.queueAnswer(
        blockerAnswer(cardAnswer({ identifying: ["a customer's name", 'Your company name.'] })),
      );

      const outcome = await tidyBlocker(await personContext(ctx, people.founder.id), {
        text: TYPED_WITH_NAMES,
      });

      expect(cardOf(outcome).tookOut).toEqual([
        'your name',
        'your company name',
        "a teammate's name",
        'an email address',
        'a phone number',
        'a link',
        "a customer's name",
      ]);
    });

    it('replaces a known name the AI wrote back into the headline, the wording or "Would help"', async () => {
      ctx.connections.ai.queueAnswer(
        blockerAnswer(
          cardAnswer({
            headline: 'Sam and I disagree on a first sales hire',
            wording: 'At Tidewrack Labs we cannot agree on hiring. Write to mei@tidewrack.example.',
            would_help: 'A word with Priya Raman',
          }),
        ),
      );

      const card = cardOf(
        await tidyBlocker(await personContext(ctx, people.founder.id), { text: TYPED_WITH_NAMES }),
      );

      expect(card.headline).toBe('A colleague and I disagree on a first sales hire');
      expect(card.wording).toBe(
        'At our company we cannot agree on hiring. Write to an email address.',
      );
      expect(card.wouldHelp).toBe('A word with a colleague');
    });

    it('says "Topic: pick one" for a topic id that is not on the list (spec 06 C8)', async () => {
      ctx.connections.ai.queueAnswer(
        blockerAnswer(cardAnswer({ topic: { verdict: 'placed', topic_id: 'switched-off' } })),
      );

      const card = cardOf(
        await tidyBlocker(await personContext(ctx, people.founder.id), { text: TYPED_PLAIN }),
      );

      expect(card.topic).toEqual({
        kind: 'not_sure',
        reason: 'no_verdict',
        guesses: [],
        guessedBy: 'ai',
      });
      expect(card.topicCertainty).toBe('picked');
    });

    it('shows no card when the AI says the text is not a blocker', async () => {
      ctx.connections.ai.queueAnswer({ is_blocker: false, blocker: null, split: null });

      const outcome = await tidyBlocker(await personContext(ctx, people.founder.id), {
        text: 'Nothing this month.',
      });

      expect(outcome).toEqual({ kind: 'not_a_blocker', source: 'ai' });
    });

    it('carries no anonymity verdict as "not checked", with the recognition warning (C11, B4)', async () => {
      ctx.connections.ai.queueAnswer(blockerAnswer(cardAnswer({ anonymity: null })));

      const card = cardOf(
        await tidyBlocker(await personContext(ctx, people.founder.id), { text: TYPED_PLAIN }),
      );

      expect(card).toMatchObject({ anonymity: 'not_checked', showsRecognitionWarning: true });
    });
  });

  describe('the fallback card (C8; spec 05 A3.8; spec 06 C9, C12)', () => {
    /** What every fallback card for `TYPED_WITH_NAMES` must be. */
    const FALLBACK_CARD = {
      ownWords: TYPED_WITH_NAMES,
      wording: SHOWN_WITHOUT_NAMES,
      headline: 'A colleague here from our company',
      tookOut: [
        'your name',
        'your company name',
        "a teammate's name",
        'an email address',
        'a phone number',
        'a link',
      ],
      wouldHelp: null,
      anonymity: 'not_checked',
      showsRecognitionWarning: true,
      isPersonal: false,
      topicCertainty: 'picked',
    };

    it('is shown when the AI service fails: own words still scrubbed, a headline cut, "pick one" with the word rules\' guesses', async () => {
      ctx.connections.ai.failNext();
      const { asPerson, log } = await personContextWithLog(ctx, people.founder.id);

      const outcome = await tidyBlocker(asPerson, { text: TYPED_WITH_NAMES });

      expect(outcome).toMatchObject({ kind: 'blocker', source: 'fallback', split: null });
      expect(cardOf(outcome)).toMatchObject(FALLBACK_CARD);
      expect(cardOf(outcome).topic).toMatchObject({
        kind: 'not_sure',
        reason: 'no_verdict',
        guessedBy: 'rules',
        guesses: [{ id: 'hiring' }],
      });
      expect(log.lines).toEqual([
        {
          level: 'warn',
          event: 'tidy.fallback',
          fields: { provider: 'test-scripted', step: 'provider_failed', errorKind: 'Error' },
        },
      ]);
    });

    it('is shown when the AI service is slower than the configured wait, and the request is dropped', async () => {
      ctx.connections.ai.hangNext();
      const { asPerson, log } = await personContextWithLog(ctx, people.founder.id);
      const startedAt = performance.now();

      const outcome = await tidyBlocker(asPerson, { text: TYPED_WITH_NAMES });

      expect(performance.now() - startedAt).toBeLessThan(AI_TIMEOUT_MS * 20);
      expect(outcome).toMatchObject({ kind: 'blocker', source: 'fallback' });
      expect(cardOf(outcome)).toMatchObject(FALLBACK_CARD);
      expect(requestsOfThisTest()[0]?.signal.aborted).toBe(true);
      expect(log.lines.map((line) => line.fields.step)).toEqual(['timed_out']);
    });

    it('is shown when the answer is not in the fixed shape (spec 05 D3.1)', async () => {
      ctx.connections.ai.queueAnswer('Sure! Here is your tidied blocker.');
      const { asPerson, log } = await personContextWithLog(ctx, people.founder.id);

      const outcome = await tidyBlocker(asPerson, { text: TYPED_WITH_NAMES });

      expect(cardOf(outcome)).toMatchObject(FALLBACK_CARD);
      expect(log.lines.map((line) => line.fields)).toEqual([
        { provider: 'test-scripted', step: 'answer_check_failed', failedCheck: 'shape' },
      ]);
    });

    it('is shown when a suggested new topic holds a known name (spec 06 C14)', async () => {
      ctx.connections.ai.queueAnswer(
        blockerAnswer(
          cardAnswer({
            topic: newTopicAnswer({
              broad_name: 'Talent and team',
              specific_name: 'Hiring at Tidewrack Labs',
              example: null,
            }),
          }),
        ),
      );
      const { asPerson, log } = await personContextWithLog(ctx, people.founder.id);

      const outcome = await tidyBlocker(asPerson, { text: TYPED_WITH_NAMES });

      expect(outcome).toMatchObject({ kind: 'blocker', source: 'fallback' });
      expect(cardOf(outcome).topic.kind).toBe('not_sure');
      expect(log.lines.map((line) => line.fields.failedCheck)).toEqual(['new_topic_identifies']);
    });

    it('is shown when a check of the answer throws, and the other boxes of the press keep their cards', async () => {
      const newSubtopic = newTopicAnswer({
        broad_name: 'Talent and team',
        specific_name: 'HR, payroll and benefits',
        example: 'Payroll, HR software and staff benefits',
      });
      ctx.connections.ai.queueAnswer(blockerAnswer(cardAnswer({ topic: newSubtopic })));
      ctx.connections.ai.queueAnswer(blockerAnswer());
      const { asPerson, log } = await personContextWithLog(ctx, people.founder.id);
      // Signing the offer of a new subtopic is the one step of the checks that leaves this
      // feature. Its error quotes the answer, as an unexpected one could.
      const signerThatFails: typeof asPerson.linkSigner = {
        sign: () => {
          throw new TypeError(`Could not sign the offer of "HR, payroll and benefits".`);
        },
        verify: asPerson.linkSigner.verify.bind(asPerson.linkSigner),
      };

      const outcomes = await tidyBlockers(
        { ...asPerson, linkSigner: signerThatFails },
        { texts: [TYPED_WITH_NAMES, TYPED_PLAIN] },
      );

      expect(outcomes.map((outcome) => outcome.kind === 'blocker' && outcome.source)).toEqual([
        'fallback',
        'ai',
      ]);
      expect(cardOf(outcomes[0] ?? { kind: 'not_a_blocker', source: 'ai' })).toMatchObject(
        FALLBACK_CARD,
      );
      expect(log.lines).toEqual([
        {
          level: 'warn',
          event: 'tidy.fallback',
          fields: { provider: 'test-scripted', step: 'answer_check_threw', errorKind: 'TypeError' },
        },
      ]);
    });

    it('asks the AI service once: no retry after a failure (C8)', async () => {
      ctx.connections.ai.failNext();

      const outcome = await tidyBlocker(await personContext(ctx, people.founder.id), {
        text: TYPED_PLAIN,
      });

      // A second request would be on record here, whatever it had been answered with.
      expect(requestsOfThisTest()).toHaveLength(1);
      expect(outcome).toMatchObject({ source: 'fallback' });
    });

    it('never offers a new topic and never says "nothing to share", whatever the text (spec 06 C12, C15)', async () => {
      ctx.connections.ai.failNext();
      ctx.connections.ai.failNext();

      const outcomes = await tidyBlockers(await personContext(ctx, people.founder.id), {
        texts: ['Nothing this month.', 'We need group benefits and payroll software for staff.'],
      });

      expect(outcomes.map((outcome) => outcome.kind)).toEqual(['blocker', 'blocker']);
      expect(outcomes.map((outcome) => cardOf(outcome).topic.kind)).toEqual([
        'not_sure',
        'not_sure',
      ]);
    });

    it('lets one box fall back without touching the others', async () => {
      ctx.connections.ai.queueAnswer(blockerAnswer());
      ctx.connections.ai.failNext();
      ctx.connections.ai.queueAnswer(
        blockerAnswer(cardAnswer({ topic: { verdict: 'placed', topic_id: 'cashflow' } })),
      );

      const outcomes = await tidyBlockers(await personContext(ctx, people.founder.id), {
        texts: [TYPED_PLAIN, TYPED_WITH_NAMES, 'We have four months of runway left.'],
      });

      expect(outcomes.map((outcome) => outcome.kind === 'blocker' && outcome.source)).toEqual([
        'ai',
        'fallback',
        'ai',
      ]);
    });
  });

  describe('nothing is saved and nothing of the text is logged (privacy rules 5 and 6)', () => {
    it('writes nothing to the database: not the text, not the card, not an offered topic', async () => {
      const before = await countSavedRows(ctx);
      ctx.connections.ai.queueAnswer(
        blockerAnswer(
          cardAnswer({
            topic: newTopicAnswer({
              broad_name: 'Talent and team',
              specific_name: 'HR, payroll and benefits',
              example: 'Payroll, HR software and staff benefits',
            }),
          }),
        ),
      );
      ctx.connections.ai.failNext();

      const outcomes = await tidyBlockers(await personContext(ctx, people.founder.id), {
        texts: [TYPED_WITH_NAMES, TYPED_PLAIN],
      });

      expect(cardOf(outcomes[0] ?? { kind: 'not_a_blocker', source: 'ai' }).topic.kind).toBe(
        'nothing_fits',
      );
      expect(await countSavedRows(ctx)).toEqual(before);
      expect(before.blockers).toBe(0);
    });

    it('keeps no answer for a text it saw before: a retyped blocker is sent again (spec 05 A1.5)', async () => {
      ctx.connections.ai.queueAnswer(blockerAnswer());
      ctx.connections.ai.queueAnswer(
        blockerAnswer(cardAnswer({ headline: 'Who to hire first for sales' })),
      );
      const asFounder = await personContext(ctx, people.founder.id);

      const first = await tidyBlocker(asFounder, { text: TYPED_PLAIN });
      const second = await tidyBlocker(asFounder, { text: TYPED_PLAIN });

      expect(requestsOfThisTest()).toHaveLength(2);
      expect(cardOf(first).headline).toBe('Hiring a first salesperson');
      expect(cardOf(second).headline).toBe('Who to hire first for sales');
    });

    it('logs the provider and the step that failed, and never a word of the blocker or the answer', async () => {
      const { asPerson, log } = await personContextWithLog(ctx, people.founder.id);
      ctx.connections.ai.failNext(new Error(`The provider could not read: ${TYPED_WITH_NAMES}`));
      ctx.connections.ai.queueAnswer({ unexpected: TYPED_WITH_NAMES });
      ctx.connections.ai.queueAnswer(
        blockerAnswer(
          cardAnswer({
            topic: newTopicAnswer({
              broad_name: 'Talent and team',
              specific_name: 'Working with Sam Oduya',
              example: null,
            }),
          }),
        ),
      );
      ctx.connections.ai.queueAnswer(blockerAnswer());

      await tidyBlockers(asPerson, {
        texts: [TYPED_WITH_NAMES, TYPED_WITH_NAMES, TYPED_WITH_NAMES, TYPED_WITH_NAMES],
      });

      const everythingLogged = JSON.stringify(log.lines);
      expect(log.lines.map((line) => line.fields.step)).toEqual([
        'provider_failed',
        'answer_check_failed',
        'answer_check_failed',
      ]);
      for (const secret of [
        'Mei',
        'Tanaka',
        'Tidewrack',
        'Sam',
        'Oduya',
        'Priya',
        'salesperson',
        'tidewrack.example',
        '902-555-0142',
        'cal.example.com',
        PLACEHOLDERS.name,
      ]) {
        expect(everythingLogged, secret).not.toContain(secret);
      }
    });
  });

  describe('input the caller promised to have checked (B8, B10)', () => {
    it.each([
      ['no text at all', []],
      ['an empty text', ['']],
      ['a text over 2,000 characters', ['x'.repeat(MAX_BLOCKER_TEXT_LENGTH + 1)]],
      ['five texts', ['one', 'two', 'three', 'four', 'five']],
    ])(
      'refuses %s with an error that carries nothing of the text, before any request',
      async (_what, texts) => {
        const asFounder = await personContext(ctx, people.founder.id);

        await expect(tidyBlockers(asFounder, { texts })).rejects.toThrow(
          'The tidy step needs 1 to 4 texts of 1 to 2,000 characters each.',
        );
        expect(requestsOfThisTest()).toHaveLength(0);
      },
    );

    it('accepts a text of exactly 2,000 characters', async () => {
      ctx.connections.ai.failNext();

      const outcome = await tidyBlocker(await personContext(ctx, people.founder.id), {
        text: 'hiring '.repeat(300).slice(0, MAX_BLOCKER_TEXT_LENGTH),
      });

      expect(cardOf(outcome).ownWords).toHaveLength(MAX_BLOCKER_TEXT_LENGTH);
      expect(cardOf(outcome).wording.length).toBeLessThanOrEqual(MAX_BLOCKER_TEXT_LENGTH);
    });
  });
});
