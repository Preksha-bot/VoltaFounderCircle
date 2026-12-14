/**
 * The tidy step with the rule-based stand-in (C9) after Volta staff renamed or merged a topic a
 * founder added (F2; ASSUMPTIONS D3, D5, D6; Laura 20 Nov, L5; spec 06 C17, D3).
 *
 * A real provider reads the whole current list with every request, so a renamed topic is just a
 * topic to it. The stand-in suggests new topics from a short made-up list and has to recognise
 * its own topic on the list again. These tests go through the real service and the database's
 * own `network.rename_topic` and `network.merge_topic`, as a member of staff:
 * - after a rename the topic keeps its id and its one-line example, the stand-in places the next
 *   blocker into it, and no second topic is offered beside it;
 * - after a merge the topic has left the list, and the stand-in offers its old name again. That
 *   is its known limit (the header of `src/connections/ai/standin-rules.ts`), pinned here.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createRulesTidyProvider } from '@/connections/ai/standin-rules';
import type { PersonContext } from '@/app-context/types';
import { readNewTopicOffer, tidyBlocker, type TidyTopicResult } from '@/features/tidy';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import {
  insertStaff,
  insertTopic,
  mergeTopic,
  renameTopic,
  type TestPerson,
} from '../../support/factories';

import { insertTidyPeople, type TidyPeople } from './tidy-fixtures';

/** Two blockers the stand-in's made-up list puts under "HR, payroll and benefits". */
const FIRST_HR_BLOCKER =
  'We still run payroll on spreadsheets and need group benefits for 14 staff. Which HR platform fits?';
const NEXT_HR_BLOCKER =
  'Our HR software cannot handle payroll in two provinces, and staff benefits are a mess.';

/** A blocker the made-up list puts under "Office and leases". */
const LEASE_BLOCKER = 'Our office lease is up in January and the landlord wants a five year term.';

/** The id the save would give the added topic: a slug of its first name. */
const ADDED_TOPIC_ID = 'hr-payroll-and-benefits';

describe('the rule-based stand-in after staff renamed or merged an added topic (Laura 20 Nov, L5)', () => {
  let ctx: TestContext;
  let people: TidyPeople;
  let staff: TestPerson;

  beforeAll(async () => {
    ctx = await createTestContext();
    people = await insertTidyPeople(ctx);
    staff = await insertStaff(ctx);
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  /** The founder's context with the rule-based stand-in filling the AI seam, as the app has it. */
  async function asFounderWithStandin(): Promise<PersonContext> {
    const asFounder = await personContext(ctx, people.founder.id);
    return {
      ...asFounder,
      connections: { ...asFounder.connections, ai: createRulesTidyProvider() },
    };
  }

  async function topicFor(text: string): Promise<TidyTopicResult> {
    const outcome = await tidyBlocker(await asFounderWithStandin(), { text });
    if (outcome.kind !== 'blocker') throw new Error('Expected a card, got "nothing to share".');
    return outcome.asOne.topic;
  }

  it('offers a new topic, places the next blocker into it once added, and still does after a rename', async () => {
    const offered = await topicFor(FIRST_HR_BLOCKER);
    if (offered.kind !== 'nothing_fits') throw new Error('Expected a new topic to be offered.');
    const offer = await readNewTopicOffer(await asFounderWithStandin(), {
      offerToken: offered.offerToken,
    });
    if (!offer.ok) throw new Error('Expected the offer to verify.');
    expect(offer.value.specificName).toBe('HR, payroll and benefits');

    // The founder accepts: the topic is added with the names and the example of the offer.
    await insertTopic(ctx, { id: ADDED_TOPIC_ID, ...offer.value, origin: 'added' });
    expect(await topicFor(NEXT_HR_BLOCKER)).toMatchObject({
      kind: 'placed',
      topic: { id: ADDED_TOPIC_ID, specificName: 'HR, payroll and benefits' },
    });

    const wasRenamed = await renameTopic(ctx, staff, ADDED_TOPIC_ID, {
      broadName: 'Talent and team',
      specificName: 'People operations',
    });
    expect(wasRenamed).toBe(true);

    // Not a second topic under the old name: the renamed one, by its id.
    expect(await topicFor(NEXT_HR_BLOCKER)).toMatchObject({
      kind: 'placed',
      topic: { id: ADDED_TOPIC_ID, specificName: 'People operations' },
    });
  });

  it('offers nothing new once the topic was merged away and its topic left the main list: the card asks to pick one', async () => {
    // Another topic of the made-up list, so this test stands on its own.
    await insertTopic(ctx, {
      id: 'office-and-leases',
      broadName: 'Running the company',
      specificName: 'Office and leases',
      example: 'Space, landlords and how long to sign for',
      origin: 'added',
    });
    expect(await topicFor(LEASE_BLOCKER)).toMatchObject({
      kind: 'placed',
      topic: { id: 'office-and-leases' },
    });

    const merged = await mergeTopic(ctx, staff, 'office-and-leases', 'cashflow');
    expect(merged.wasMerged).toBe(true);

    // The stand-in knows only the list it is sent, so it offers the old name again, under
    // "Running the company". Since 30 Nov that topic is no longer on the main list (its one
    // subtopic was merged away), and the AI step may not offer a topic of its own: the card asks
    // the founder to pick one. (A new subtopic under a main topic would still be offered.)
    expect(await topicFor(LEASE_BLOCKER)).toMatchObject({ kind: 'not_sure', reason: 'no_verdict' });
  });
});
