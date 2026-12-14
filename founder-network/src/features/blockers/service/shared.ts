/**
 * The small private helpers more than one file of the blockers service needs (F1, F3, F4, F11;
 * ASSUMPTIONS I3, B19, G15): who has the network, checking an input against its schema, what the
 * help feature reports by blocker, and the one cut-off for closed blockers.
 *
 * Private to `src/features/blockers/service/`: `./index.ts` passes none of them on.
 */

import 'server-only';

import type { z } from 'zod';

import { checkAccess } from '@/app-context/access';
import type { PersonContext } from '@/app-context/types';
import { summariseHelpOnBlockers } from '@/features/help';
import type { BlockerHelpSummary } from '@/features/help';
import { addMonths } from '@/lib/clock';
import { CLOSED_BLOCKER_KEPT_MONTHS } from '@/lib/limits';
import { err, ok, type Result } from '@/lib/result';

import { invalidInputError } from '../errors';

/** I3: true for a founder the network is switched on for, with the off switch unset. */
export function isFounderWithNetwork(ctx: PersonContext): boolean {
  return checkAccess('founder_with_network', ctx.config.isNetworkEnabled, ctx.person) === null;
}

/**
 * Checks an input against its schema once more (a service can be called by more than its
 * action).
 *
 * @returns the parsed input, or the feature's one `invalid_input` refusal: a request that is not
 *   shaped as its schema asks gets the same answer from every save.
 */
export function parsedInput<Output>(schema: z.ZodType<Output>, input: unknown): Result<Output> {
  const parsed = schema.safeParse(input);
  return parsed.success ? ok(parsed.data) : err(invalidInputError());
}

/** What the help feature reports about several blockers, by blocker id. Facts only (G15). */
export async function helpByBlockerId(
  ctx: PersonContext,
  blockerIds: readonly string[],
): Promise<ReadonlyMap<string, BlockerHelpSummary>> {
  if (blockerIds.length === 0) return new Map();
  const summaries = await summariseHelpOnBlockers(ctx, { blockerIds });
  return new Map(summaries.map((summary) => [summary.blockerId, summary]));
}

/**
 * B19: the earliest close date still kept, 6 calendar months before `now` (the context's clock,
 * read once by the caller). The Past blockers page lists what closed at or after it; the
 * clean-up deletes "No longer a priority" blockers that closed before it. One rule, so the two
 * can never disagree.
 */
export function closedBlockerCutOff(now: Date): Date {
  return addMonths(now, -CLOSED_BLOCKER_KEPT_MONTHS);
}
