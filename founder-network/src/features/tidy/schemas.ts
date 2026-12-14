/**
 * Zod schemas of the tidy step (F2): its inputs, the answer it asks the AI seam for, and the
 * signed offer of a new topic. Spec 05 A5, D3.1; spec 06 C7, C8, C16; ASSUMPTIONS C2, C3, C11.
 *
 * THE ANSWER SHAPE (C3: ours to define). One JSON object per blocker (C2), parts in the order
 * of spec 05 A5 with the topic last (spec 06 C16):
 *
 * ```
 * is_blocker     false means "Nothing to share": no card (spec 06 B1)
 * blocker        the whole box as ONE blocker, or null when is_blocker is false
 *   identifying    what could identify, as kinds of thing ("a customer's name")
 *   wording        the wording without names
 *   headline       one line
 *   would_help     the ask, or null when the founder asked for nothing (B3)
 *   anonymity      "yes" | "partly" | "no", or null / left out for no verdict (C11)
 *   is_personal    the "personal" mark (E8)
 *   topic          exactly one of:
 *                    { verdict: "placed", topic_id }
 *                    { verdict: "not_sure", guesses: [topic ids] }             "too vague"
 *                    { verdict: "nothing_fits", closest_topic_id, closest_fit, new_topic }
 * split          null, or exactly two parts when the box holds two problems (spec 06 C18):
 *                each part is a `blocker` object with `own_words` first, the stretch of the
 *                founder's text it is about, copied word for word
 * ```
 *
 * The topic list is NOT in the shape (spec 06 C8): a topic comes back as its id, as free text,
 * and `answer-check.ts` checks the id against the current list. There is no confidence number
 * anywhere (spec 06 C7).
 *
 * `standin-rules.ts` (the rule-based stand-in, C9) writes the same shape out by hand, because a
 * connection cannot import a feature; `tests/dataset/tidy` parses every answer it gives with
 * `tidyAnswerSchema`, so the two cannot drift apart unnoticed.
 */

import { z } from 'zod';

import { newTopicProposalSchema } from '@/features/topics';
import {
  MAX_BLOCKER_TEXT_LENGTH,
  MAX_HEADLINE_LENGTH,
  MAX_OPEN_BLOCKERS_PER_COMPANY,
  MAX_TOPIC_EXAMPLE_LENGTH,
  MAX_TOPIC_NAME_LENGTH,
  MAX_WOULD_HELP_LENGTH,
} from '@/lib/limits';

import type { ReadNewTopicOfferInput, TidyBlockersInput } from './types';

// ---------------------------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------------------------

/** B8: one typed blocker, 1 to 2,000 characters. */
const blockerTextSchema = z.string().min(1).max(MAX_BLOCKER_TEXT_LENGTH);

/**
 * Input of `tidyBlockers`: 1 to 4 boxes (B10: a company has at most 4 open blockers). It is also
 * what checks the one text of `tidyBlocker`, which hands its text on as a list of one.
 */
export const tidyBlockersInputSchema: z.ZodType<TidyBlockersInput> = z.object({
  texts: z.array(blockerTextSchema).min(1).max(MAX_OPEN_BLOCKERS_PER_COMPANY),
});

/** The longest signed offer accepted. A real one is a few hundred characters. */
const MAX_OFFER_TOKEN_LENGTH = 4096;

/** Input of `readNewTopicOffer`. */
export const readNewTopicOfferInputSchema: z.ZodType<ReadNewTopicOfferInput> = z.object({
  offerToken: z.string().min(1).max(MAX_OFFER_TOKEN_LENGTH),
});

// ---------------------------------------------------------------------------------------------
// The answer asked of the AI seam (C3)
// ---------------------------------------------------------------------------------------------

/** The most entries an answer may list as identifying. */
const MAX_IDENTIFYING_ENTRIES = 20;
/** The longest one entry of that list may be. */
const MAX_IDENTIFYING_ENTRY_LENGTH = 200;
/** The most guesses an answer may give. The card shows the first three that are on the list. */
const MAX_ANSWER_GUESSES = 10;

/**
 * A topic id as the AI gives it back. Deliberately any short text: an id that is not on the
 * list must end in "Topic: pick one" (spec 06 C8), not in a failed shape check.
 */
const answerTopicIdSchema = z.string().max(200);

/** The topic part of an answer: one of three named verdicts (spec 06 C7, D1.2). */
const answerTopicSchema = z.discriminatedUnion('verdict', [
  z.object({ verdict: z.literal('placed'), topic_id: answerTopicIdSchema }),
  z.object({
    verdict: z.literal('not_sure'),
    guesses: z.array(answerTopicIdSchema).max(MAX_ANSWER_GUESSES),
  }),
  z.object({
    verdict: z.literal('nothing_fits'),
    // Spec 06 D1.4: the closest current topic and how well it fits come BEFORE the new name.
    closest_topic_id: answerTopicIdSchema.nullable(),
    closest_fit: z.enum(['none', 'loose']),
    new_topic: z.object({
      broad_name: z.string().min(1).max(MAX_TOPIC_NAME_LENGTH),
      specific_name: z.string().min(1).max(MAX_TOPIC_NAME_LENGTH),
      example: z.string().max(MAX_TOPIC_EXAMPLE_LENGTH).nullable(),
    }),
  }),
]);

/** The parts of one card, in the order of spec 05 A5, the topic last (spec 06 C16). */
const answerCardShape = {
  identifying: z.array(z.string().max(MAX_IDENTIFYING_ENTRY_LENGTH)).max(MAX_IDENTIFYING_ENTRIES),
  wording: z.string().min(1).max(MAX_BLOCKER_TEXT_LENGTH),
  headline: z.string().min(1).max(MAX_HEADLINE_LENGTH),
  would_help: z.string().max(MAX_WOULD_HELP_LENGTH).nullable(),
  // C11: a provider may give no verdict, as null or by leaving the part out.
  anonymity: z.enum(['yes', 'partly', 'no']).nullish(),
  is_personal: z.boolean(),
  topic: answerTopicSchema,
};

const answerCardSchema = z.object(answerCardShape);

/** One part of a split: the stretch of the founder's text it is about, then a card. */
const answerHalfSchema = z.object({
  own_words: z.string().min(1).max(MAX_BLOCKER_TEXT_LENGTH),
  ...answerCardShape,
});

/**
 * Spec 05 D3.1: the fixed shape of the AI seam's answer. Unknown extra keys are dropped.
 *
 * One thing the shape cannot say and `answer-check.ts` checks: `blocker` is present whenever
 * `is_blocker` is true.
 */
export const tidyAnswerSchema = z.object({
  is_blocker: z.boolean(),
  blocker: answerCardSchema.nullable(),
  split: z.array(answerHalfSchema).length(2).nullable(),
});

/** An answer of the AI seam that passed the shape check. */
export type TidyAnswer = z.infer<typeof tidyAnswerSchema>;
/** One card of such an answer. */
export type TidyAnswerCard = z.infer<typeof answerCardSchema>;
/** One part of a split in such an answer. */
export type TidyAnswerHalf = z.infer<typeof answerHalfSchema>;
/** The topic part of such an answer. */
export type TidyAnswerTopic = z.infer<typeof answerTopicSchema>;

/**
 * The same shape as JSON Schema, sent with every request for providers that can enforce one
 * (`TidyProviderRequest.answerJsonSchema`; spec 05 A2.2). Made from `tidyAnswerSchema`, so the
 * shape a provider is given and the shape its answer is checked against cannot differ.
 */
export const TIDY_ANSWER_JSON_SCHEMA: Readonly<Record<string, unknown>> =
  z.toJSONSchema(tidyAnswerSchema);

// ---------------------------------------------------------------------------------------------
// The signed offer of a new topic
// ---------------------------------------------------------------------------------------------

/**
 * What a new-topic offer carries (CONTRACTS section 0 rule 8: the purpose is checked first, so
 * a weekly email's link can never pass as an offer).
 *
 * The names in it are topic names that passed the layer 3 checks (spec 06 C14), never a
 * person's or a company's.
 */
export const newTopicOfferPayloadSchema = z.object({
  purpose: z.literal('new_topic_offer'),
  personId: z.uuid(),
  proposal: newTopicProposalSchema,
});

/** The payload of a new-topic offer. */
export type NewTopicOfferPayload = z.infer<typeof newTopicOfferPayloadSchema>;
