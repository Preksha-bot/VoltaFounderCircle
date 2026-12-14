/**
 * `readNewTopicOffer`: the proof that the tidy step offered exactly this new topic to exactly
 * this founder (F2; CONTRACTS section 0 rule 8, section 5 tidy, section 7 position 6; spec 02
 * A3.9; spec 06 C14; ASSUMPTIONS D2).
 *
 * A new topic is the one part of a card that every other founder will see, and nothing of a
 * preview is stored (privacy rule 5), so the page sends the offer back with the save. These
 * tests make a real offer through `tidyBlocker`, then try to use it as the wrong person, too
 * late, changed, and with a code made for another purpose.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { readNewTopicOffer, tidyBlocker } from '@/features/tidy';
import { addDays } from '@/lib/clock';
import type { AppError } from '@/lib/errors';
import type { Result } from '@/lib/result';

import {
  createTestContext,
  personContext,
  TEST_NOW,
  type TestContext,
} from '../../support/context';
import { insertCoach } from '../../support/factories';

import {
  blockerAnswer,
  cardAnswer,
  countSavedRows,
  insertTidyPeople,
  newTopicAnswer,
  personContextWithLog,
  type TidyPeople,
} from './tidy-fixtures';

/** The new topic the scripted AI suggests. */
const OFFERED_TOPIC = {
  broadName: 'Talent and team',
  specificName: 'HR, payroll and benefits',
  example: 'Payroll, HR software and staff benefits as the team grows',
};

function errorOf(result: Result<unknown>): AppError {
  if (result.ok) throw new Error('Expected the offer to be refused, but it was accepted.');
  return result.error;
}

describe('the signed offer of a new topic', () => {
  let ctx: TestContext;
  let people: TidyPeople;

  beforeAll(async () => {
    ctx = await createTestContext();
    people = await insertTidyPeople(ctx);
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  beforeEach(() => {
    ctx.clock.set(TEST_NOW);
  });

  /** Makes a preview for the founder in which the AI suggests `OFFERED_TOPIC`, and returns its offer. */
  async function previewWithOffer(): Promise<string> {
    ctx.connections.ai.queueAnswer(
      blockerAnswer(
        cardAnswer({
          topic: newTopicAnswer({
            broad_name: OFFERED_TOPIC.broadName,
            specific_name: OFFERED_TOPIC.specificName,
            example: OFFERED_TOPIC.example,
          }),
        }),
      ),
    );
    const outcome = await tidyBlocker(await personContext(ctx, people.founder.id), {
      text: 'We still run payroll on spreadsheets with 14 staff. Which platform should we move to?',
    });
    if (outcome.kind !== 'blocker' || outcome.asOne.topic.kind !== 'nothing_fits') {
      throw new Error('Expected the preview to offer a new topic.');
    }
    return outcome.asOne.topic.offerToken;
  }

  it('gives back the topic exactly as it was offered, to the founder it was offered to', async () => {
    const offerToken = await previewWithOffer();

    const result = await readNewTopicOffer(await personContext(ctx, people.founder.id), {
      offerToken,
    });

    expect(result).toEqual({ ok: true, value: OFFERED_TOPIC });
  });

  it('can be read again: checking an offer uses nothing up and saves nothing', async () => {
    const offerToken = await previewWithOffer();
    const asFounder = await personContext(ctx, people.founder.id);
    const before = await countSavedRows(ctx);

    await readNewTopicOffer(asFounder, { offerToken });
    const again = await readNewTopicOffer(asFounder, { offerToken });

    expect(again.ok).toBe(true);
    expect(await countSavedRows(ctx)).toEqual(before);
  });

  it('refuses an offer made to another founder', async () => {
    const offerToken = await previewWithOffer();

    const result = await readNewTopicOffer(await personContext(ctx, people.otherFounder.id), {
      offerToken,
    });

    expect(errorOf(result)).toMatchObject({
      code: 'invalid_input',
      reason: 'new_topic_offer_invalid',
    });
  });

  it("refuses it for the founder's own co-founder and for a coach: an offer is one person's", async () => {
    const offerToken = await previewWithOffer();
    const coach = await insertCoach(ctx);

    const asCoFounder = await readNewTopicOffer(await personContext(ctx, people.coFounder.id), {
      offerToken,
    });
    const asCoach = await readNewTopicOffer(await personContext(ctx, coach.id), { offerToken });

    expect(errorOf(asCoFounder).reason).toBe('new_topic_offer_invalid');
    expect(errorOf(asCoach).reason).toBe('new_topic_offer_invalid');
  });

  it('works for 7 days from the preview and is refused as expired after that', async () => {
    const offerToken = await previewWithOffer();
    const asFounder = await personContext(ctx, people.founder.id);

    ctx.clock.set(addDays(new Date(TEST_NOW), 6));
    const onDaySix = await readNewTopicOffer(asFounder, { offerToken });
    ctx.clock.set(addDays(new Date(TEST_NOW), 8));
    const onDayEight = await readNewTopicOffer(asFounder, { offerToken });

    expect(onDaySix.ok).toBe(true);
    expect(errorOf(onDayEight)).toMatchObject({
      code: 'conflict',
      reason: 'new_topic_offer_expired',
    });
  });

  it('tells a founder whose offer is too old to press "Next" again, never "Submit" (Laura 20 Nov, L1)', async () => {
    const offerToken = await previewWithOffer();
    ctx.clock.set(addDays(new Date(TEST_NOW), 8));

    const refused = errorOf(
      await readNewTopicOffer(await personContext(ctx, people.founder.id), { offerToken }),
    );

    // "Submit" is the last button, under the cards: pressing it again would send the same offer.
    expect(refused.message).toBe(
      'That new topic was suggested too long ago. Pick a topic from the list, or go back and press Next again.',
    );
  });

  it('counts the 7 days from when the preview was made, by the app clock', async () => {
    ctx.clock.set(addDays(new Date(TEST_NOW), 30));
    const offerToken = await previewWithOffer();
    const asFounder = await personContext(ctx, people.founder.id);

    ctx.clock.set(addDays(new Date(TEST_NOW), 36));
    const sixDaysLater = await readNewTopicOffer(asFounder, { offerToken });

    expect(sixDaysLater.ok).toBe(true);
  });

  it('refuses an offer whose topic was changed after it was signed', async () => {
    const offerToken = await previewWithOffer();
    const [version, body = '', signature] = offerToken.split('.');
    const changedBody = Buffer.from(
      Buffer.from(body, 'base64url')
        .toString('utf8')
        .replace(OFFERED_TOPIC.specificName, 'A topic the tidy step never offered'),
    ).toString('base64url');

    const result = await readNewTopicOffer(await personContext(ctx, people.founder.id), {
      offerToken: `${version}.${changedBody}.${signature}`,
    });

    expect(changedBody).not.toBe(body);
    expect(errorOf(result).reason).toBe('new_topic_offer_invalid');
  });

  it("refuses a weekly email's link, although our own signer made it (CONTRACTS rule 8)", async () => {
    const emailLink = ctx.linkSigner.sign(
      { purpose: 'email_link', action: 'stop', personId: people.founder.id },
      addDays(new Date(TEST_NOW), 90),
    );

    const result = await readNewTopicOffer(await personContext(ctx, people.founder.id), {
      offerToken: emailLink,
    });

    expect(errorOf(result).reason).toBe('new_topic_offer_invalid');
  });

  it('refuses a code signed for this founder that carries a topic no founder may add: one with no name', async () => {
    const offerWithoutAName = ctx.linkSigner.sign(
      {
        purpose: 'new_topic_offer',
        personId: people.founder.id,
        proposal: { broadName: 'Sales', specificName: '   ', example: null },
      },
      addDays(new Date(TEST_NOW), 7),
    );

    const result = await readNewTopicOffer(await personContext(ctx, people.founder.id), {
      offerToken: offerWithoutAName,
    });

    expect(errorOf(result).reason).toBe('new_topic_offer_invalid');
  });

  it.each([
    ['an empty code', ''],
    ['text that is not a code of ours', 'HR, payroll and benefits'],
    ['a code far longer than any real one', 'x'.repeat(5000)],
  ])('refuses %s', async (_what, offerToken) => {
    const result = await readNewTopicOffer(await personContext(ctx, people.founder.id), {
      offerToken,
    });

    expect(errorOf(result)).toMatchObject({
      code: 'invalid_input',
      reason: 'new_topic_offer_invalid',
    });
  });

  it('says why in words safe to show, and logs neither the code nor the topic in it', async () => {
    const offerToken = await previewWithOffer();
    const { asPerson, log } = await personContextWithLog(ctx, people.otherFounder.id);

    const refused = errorOf(await readNewTopicOffer(asPerson, { offerToken }));

    expect(refused.message).toBe(
      'That new topic can no longer be used. Pick a topic from the list.',
    );
    expect(refused.message).not.toContain(OFFERED_TOPIC.specificName);
    expect(JSON.stringify(log.lines)).not.toContain(offerToken);
    expect(JSON.stringify(log.lines)).not.toContain(OFFERED_TOPIC.specificName);
  });
});
