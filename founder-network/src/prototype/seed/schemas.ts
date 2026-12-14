/**
 * PROTOTYPE ONLY. Zod schemas for the rows of the made-up dataset the seed reads (spec 09 Part C,
 * "Files and formats"). A file is a boundary like any other: a row is checked before it is used,
 * so a dataset that has changed shape stops the seed instead of half-filling the database.
 *
 * Only the columns the seed uses are named. The expected-result columns of `test-blockers.csv`
 * belong to the dataset tests (`tests/dataset/`), except the few that say whether a row is
 * "clean" (ASSUMPTIONS J4) and which new topic a row outside the starting list would add.
 */

import { z } from 'zod';

const YES_OR_NO = ['yes', 'no'] as const;

/** A topic's short id, as the dataset and `network.topics.id` write it. */
const topicSlugSchema = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const founderIdSchema = z.string().regex(/^F\d{2}$/);
const companyIdSchema = z.string().regex(/^C\d{2}$/);
const blockerIdSchema = z.string().regex(/^B\d{2}$/);
const requiredText = z.string().trim().min(1);

/** One row of `test-founders.csv`: a founder, their company, and their teammates by name. */
export const founderRowSchema = z.object({
  founder_id: founderIdSchema,
  name: requiredText,
  company_id: companyIdSchema,
  company: requiredText,
  what_the_company_does: requiredText,
  stage: requiredText,
  team_size: z.coerce.number().int().min(1),
  location: requiredText,
  /** Names joined by "; ". Empty for a founder who works alone. */
  teammates: z.string(),
  email: z.email(),
});

/** One row of `test-topics.csv`. */
export const topicRowSchema = z.object({
  broad_topic: requiredText,
  /** `yes`: in the starting list (D1). `no`: a reference answer only. `catch-all`: D7. */
  in_starting_list: z.enum(['yes', 'no', 'catch-all']),
  topic: topicSlugSchema,
  topic_name: requiredText,
  example: requiredText,
});

/** One row of `test-been-there.csv`. */
export const beenThereRowSchema = z.object({
  founder_id: founderIdSchema,
  topic: topicSlugSchema,
  topic_in_starting_list: z.enum(YES_OR_NO),
  how_we_know: z.enum(['solved', 'replied', 'tapped']),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
});

/** One row of `test-blockers.csv`: the text as typed, and the columns that say if it is clean. */
export const blockerRowSchema = z.object({
  blocker_id: blockerIdSchema,
  founder_id: founderIdSchema,
  text_as_typed: requiredText,
  /** Case numbers 1 to 18 joined by ";". */
  case_types: z.string(),
  is_a_blocker: z.enum(YES_OR_NO),
  /** Empty for a row that is not a blocker or is too vague to place. */
  expected_topic: z.string(),
  /**
   * `yes`, `no`, `close enough`, a split form, or empty. `yes` is clean; a plain `no` is a row
   * that needs a new topic.
   */
  fits_starting_list: z.string(),
  /** For a `no` row: the name a good system might give the new topic. Empty otherwise. */
  suggested_new_topic: z.string(),
  /** For a `no` row: the broad topic it would sit under, then a note in brackets. */
  suggested_new_topic_sits_under: z.string(),
  should_say_not_sure: z.enum(YES_OR_NO),
  should_split: z.enum(YES_OR_NO),
  names_to_remove: z.string(),
  identifying_or_personal_details: z.string(),
  /** `yes`, `partly`, `no`, or empty for a row that is not a blocker. */
  can_be_anonymised: z.string(),
  sensitive: z.enum(YES_OR_NO),
});

/** A checked row of `test-topics.csv`. */
export type TopicRow = z.infer<typeof topicRowSchema>;
/** A checked row of `test-been-there.csv`. */
export type BeenThereRow = z.infer<typeof beenThereRowSchema>;
/** A checked row of `test-blockers.csv`. */
export type BlockerRow = z.infer<typeof blockerRowSchema>;
