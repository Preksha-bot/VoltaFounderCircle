/**
 * The dataset run accepts any new topic a provider may offer, by the app's own rules
 * (`./tidy-dataset.ts`, `acceptNewTopic`; D2, D3; migration 0011, `resolve_blocker_topic`).
 *
 * A real provider names topics freely. A name whose id would be longer than the database allows,
 * or two names whose ids clash, once stopped a whole run of the AI service test with a database
 * error. Here a provider offers both: the run must finish, with each topic added as the app would
 * add it.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createRulesTidyProvider } from '@/connections/ai/standin-rules';
import type { TidyProvider } from '@/connections/types';

import { rowOf, runTidyDataset, type TidyDatasetRun } from './tidy-dataset';

/** 79 characters: its id, made by the app, is cut to 60 (the database allows 64). */
const LONG_NAME =
  'Payroll, benefits and contractor classification for small remote teams in Canada';
/** Another name whose id, cut to 60, is the same as LONG_NAME's: the app adds "-2". */
const CLASHING_NAME =
  'Payroll, benefits and contractor classification for small remote teams in Europe';

/** Which request, counted from 0 in file order, offers which name: B10 and B14. */
const OFFERS: ReadonlyMap<number, string> = new Map([
  [9, LONG_NAME],
  [13, CLASHING_NAME],
]);

/** The stand-in, except that two requests offer the names above as new topics. */
function providerOfferingLongNames(): TidyProvider {
  const standin = createRulesTidyProvider();
  let requestIndex = 0;
  return {
    name: 'standin-with-long-names',
    async complete(request) {
      const name = OFFERS.get(requestIndex);
      requestIndex += 1;
      const answer = await standin.complete(request);
      if (name === undefined) return answer;
      // The stand-in's answer, with the whole-box card's topic swapped for a new one.
      const { blocker, ...rest } = answer as { blocker: Record<string, unknown> };
      return {
        ...rest,
        split: null,
        blocker: {
          ...blocker,
          topic: {
            verdict: 'nothing_fits',
            closest_topic_id: null,
            closest_fit: 'none',
            new_topic: { broad_name: 'Talent and team', specific_name: name, example: null },
          },
        },
      };
    },
  };
}

describe('accepting a new topic in a dataset run', () => {
  let run: TidyDatasetRun;

  beforeAll(async () => {
    run = await runTidyDataset({ provider: providerOfferingLongNames() });
  });

  afterAll(async () => {
    await run.close();
  });

  it('finishes the run when a name is too long to be an id, or two ids clash', () => {
    expect(LONG_NAME.length).toBeLessThanOrEqual(80);
    expect(run.rows).toHaveLength(57);
  });

  it('adds each name as its own topic, as the app would', () => {
    expect(run.addedTopicNames).toContain(LONG_NAME);
    expect(run.addedTopicNames).toContain(CLASHING_NAME);
    expect(rowOf(run, 'B10').postedTopics).toEqual([
      { specificName: LONG_NAME, startingTopicId: null, isAddedTopic: true },
    ]);
    expect(rowOf(run, 'B14').postedTopics).toEqual([
      { specificName: CLASHING_NAME, startingTopicId: null, isAddedTopic: true },
    ]);
  });
});
