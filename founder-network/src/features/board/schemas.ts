/**
 * Zod schemas for the board's inputs: one for each input type in `types.ts`, with the same shape.
 *
 * Two kinds:
 * - The three WRITES (`tapBeenThereInputSchema`, `removeBeenThereInputSchema`,
 *   `markAnswerHelpfulInputSchema`) refuse anything that is not shaped as it should be. Their
 *   Server Actions hand them to `action()`.
 * - The three READS never refuse: a read of the board cannot fail for a reason a person causes
 *   (CONTRACTS section 0, rule 4). Their schemas TIDY instead. An id that cannot be an id is
 *   dropped, and search words are trimmed, so the words of a web address (`?topic=`, `?q=`)
 *   reach the database only as a topic id that looks like one and as plain search words.
 */

import { z } from 'zod';

import { topicIdSchema } from '@/features/topics';

import { MAX_SEARCH_WORDS_LENGTH } from './topic-search';
import type {
  BestAnswersInput,
  MarkAnswerHelpfulInput,
  RemoveBeenThereInput,
  SearchSharedAnswersInput,
  SharedBlockersForJobInput,
  TapBeenThereInput,
} from './types';

// Defined beside the browser's search (it is client-safe there; this file is not), and named
// here too for the search schema below and its callers.
export { MAX_SEARCH_WORDS_LENGTH };

/**
 * A blocker id: anything Postgres reads as a uuid. `z.guid()` and not `z.uuid()`, which also
 * checks the version digit: the database accepts every blocker id that is not time-ordered
 * (`blockers_id_is_not_time_ordered`), and a fixed id in seeded data need not be a version 4.
 */
const blockerIdSchema = z.guid();

/** Keeps the values that pass `schema`, each once, in the order they first appear. */
function distinctValid(values: readonly string[], schema: z.ZodType<string>): string[] {
  return [...new Set(values)].filter((value) => schema.safeParse(value).success);
}

/**
 * Tidies search words: every run of spaces, tabs and line breaks becomes one space, the ends are
 * trimmed, and the result is cut to the limit. Blank words are no words.
 */
function tidySearchWords(words: string | null): string | null {
  const tidied = (words ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_SEARCH_WORDS_LENGTH).trim();
  return tidied === '' ? null : tidied;
}

/** "I've been through this" on one board card: the card's blocker id, a uuid. */
export const tapBeenThereInputSchema: z.ZodType<TapBeenThereInput> = z.object({
  blockerId: blockerIdSchema,
});

/** Take one topic off my been-there list: a topic id (a slug). */
export const removeBeenThereInputSchema: z.ZodType<RemoveBeenThereInput> = z.object({
  topicId: topicIdSchema,
});

/**
 * "This helped" on one answer (F7): the answer's id, a uuid (an outcome's id, so `z.guid()` as
 * for a blocker), and the state the founder wants as a boolean. There is no "toggle".
 */
export const markAnswerHelpfulInputSchema: z.ZodType<MarkAnswerHelpfulInput> = z.object({
  answerId: z.guid(),
  isHelpful: z.boolean(),
});

/**
 * The Find help search. Gives back the words tidied (or null for none) and the topic id only
 * when it has the shape of one; whether such a topic is on the list is the service's check.
 */
export const searchSharedAnswersInputSchema: z.ZodType<SearchSharedAnswersInput> = z.object({
  query: z.string().nullable().transform(tidySearchWords),
  topicId: z
    .string()
    .nullable()
    .transform((topicId) => (topicIdSchema.safeParse(topicId).success ? topicId : null)),
});

/** The topics to find the best two answers for: each id once, ids of another shape dropped. */
export const bestAnswersInputSchema: z.ZodType<BestAnswersInput> = z.object({
  topicIds: z.array(z.string()).transform((topicIds) => distinctValid(topicIds, topicIdSchema)),
});

/**
 * The shared blockers a job asks for: each id once, anything that is not a uuid dropped. The ids
 * come back in lower case, the way Postgres writes a uuid, so the same blocker given in two
 * spellings is still asked for once and can be matched to the row that comes back.
 */
export const sharedBlockersForJobInputSchema: z.ZodType<SharedBlockersForJobInput> = z.object({
  blockerIds: z.array(z.string()).transform((blockerIds) =>
    distinctValid(
      blockerIds.map((blockerId) => blockerId.toLowerCase()),
      blockerIdSchema,
    ),
  ),
});
