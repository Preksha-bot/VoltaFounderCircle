/**
 * Zod schemas for the topic list's inputs (ASSUMPTIONS D2; spec 06 D3).
 *
 * The naming limits are the database's own (`topics_broad_name_length`,
 * `topics_specific_name_length`, `topics_example_length`), taken from `src/lib/limits.ts`.
 */

import { z } from 'zod';

import { MAX_TOPIC_EXAMPLE_LENGTH, MAX_TOPIC_NAME_LENGTH } from '@/lib/limits';

import { collapseSpaces } from './topic-names';
import type { NewTopicProposal } from './types';

/** A topic's id: a lower-case slug such as `finding-interviews` (`topics_id_is_a_slug`). */
export const topicIdSchema = z
  .string()
  .max(64)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

/** A broad or specific topic name: tidied first, then 1 to 80 characters. */
export const topicNameSchema = z
  .string()
  .transform(collapseSpaces)
  .pipe(z.string().min(1).max(MAX_TOPIC_NAME_LENGTH));

/** The optional one-line example: tidied; blank or missing becomes null; up to 200 characters. */
const topicExampleSchema = z
  .string()
  .nullish()
  .transform((example) => {
    const tidied = collapseSpaces(example ?? '');
    return tidied === '' ? null : tidied;
  })
  .pipe(z.string().max(MAX_TOPIC_EXAMPLE_LENGTH).nullable());

/**
 * One row of the starting topic list file (`supabase/starting-topics.csv`; D1, D7), keyed by
 * its column names. Names are tidied the way the database tidies them; an example is required,
 * because the AI step places a blocker by it (spec 06 C17). The limits are the table's own.
 */
export const startingTopicRowSchema = z.object({
  broad_topic: topicNameSchema,
  /** `yes`: a row of the list. `catch-all`: "Something else". `no`: left out. */
  in_starting_list: z.enum(['yes', 'no', 'catch-all']),
  topic: topicIdSchema,
  topic_name: topicNameSchema,
  example: z
    .string()
    .transform(collapseSpaces)
    .pipe(z.string().min(1).max(MAX_TOPIC_EXAMPLE_LENGTH)),
});

/**
 * A new topic as proposed on a preview card (D2). Accepts `{ broadName, specificName, example? }`
 * and gives back a `NewTopicProposal` with the names tidied the way the database will tidy them.
 *
 * It checks the shape and the lengths only. Whether the name gives away who wrote the blocker
 * (spec 02 A4.13) and whether such a topic already exists (D3) are checked by the tidy step and
 * by the database's save.
 */
export const newTopicProposalSchema: z.ZodType<NewTopicProposal> = z.object({
  broadName: topicNameSchema,
  specificName: topicNameSchema,
  example: topicExampleSchema,
});
