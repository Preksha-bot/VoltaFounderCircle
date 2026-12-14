/**
 * Zod schemas for the blockers feature's inputs: one for each input type in `./types.ts`, with
 * the same shape (F1, F3, F4, F11; spec 08 S11; ASSUMPTIONS B1, B8, B10, B11).
 *
 * A Server Action is a public endpoint, so its argument is never used raw: `action()` runs the
 * schema first, and each service runs it again, because a service can be called by another
 * feature or a test with anything of the right TypeScript shape. The lengths are the database's
 * own (`src/lib/limits.ts`).
 *
 * What a schema checks is the SHAPE of a request: lengths, closed sets, ids that look like ids,
 * each blocker named once, and the outcome rules that need no database (spec 01 B-9; B11).
 * Whether a topic is on the list, whether a slot is free and whether a blocker is the caller's
 * are the service's and the database's checks.
 */

import { z } from 'zod';

import { topicIdSchema, topicNameSchema } from '@/features/topics';
import {
  MAX_BLOCKER_TEXT_LENGTH,
  MAX_HEADLINE_LENGTH,
  MAX_OPEN_BLOCKERS_PER_COMPANY,
  MAX_WHAT_HELPED_LENGTH,
  MAX_WOULD_HELP_LENGTH,
} from '@/lib/limits';

import type {
  BlockerBoxInput,
  ChosenTopic,
  CloseBlockerAsStaffInput,
  GetBlockersFormInput,
  GetMyBlockerInput,
  NewBlockerInput,
  OutcomeInput,
  OwnBlockerHeadlinesInput,
  PostBlockerInput,
  PreviewBlockersInput,
  StatusTapInput,
  SubmitUpdateInput,
  TakeDownBlockerInput,
} from './types';
import {
  FINAL_STATUSES,
  NETWORK_FIELD_PREFIX,
  offersWhatHelped,
  offersWhoHelped,
  SHARING_CHOICES,
  STATUS_TAPS,
} from './words';

// ---------------------------------------------------------------------------------------------
// Not in the drafts: limits on the parts of a request no spec gives a limit for. Each is far
// above what the screens send, and exists only so that a crafted request cannot be unbounded.
// ---------------------------------------------------------------------------------------------

/** The longest id a page gives a box. The page uses `crypto.randomUUID()` (36 characters). */
const MAX_BOX_ID_LENGTH = 64;
/** The most entries a card's "We took out" list can carry, and the longest one. */
const MAX_TOOK_OUT_ITEMS = 20;
const MAX_TOOK_OUT_ITEM_LENGTH = 100;
/** The longest signed new-topic offer accepted (a real one is a few hundred characters). */
const MAX_OFFER_TOKEN_LENGTH = 4096;
/** The host form's own answers: how many fields, and how long a name and an answer can be. */
const MAX_UPDATE_ANSWER_FIELDS = 50;
const MAX_UPDATE_ANSWER_NAME_LENGTH = 100;
const MAX_UPDATE_ANSWER_LENGTH = 10_000;

/**
 * An id Postgres reads as a uuid. `z.guid()` and not `z.uuid()`, which also checks the version
 * digit: a made-up person's or a seeded blocker's id need not be a version 4. The database
 * refuses a time-ordered blocker id by itself (`blockers_id_is_not_time_ordered`).
 */
const idSchema = z.guid();

/** A month written as `YYYY-MM`, as the database stores an update's month. */
const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

/** True when every value of the list is there once. */
function isEachOnce(values: readonly string[]): boolean {
  return new Set(values).size === values.length;
}

/** Text that must be there: trimmed, then 1 to `maxLength` characters. */
function requiredText(maxLength: number): z.ZodType<string> {
  return z
    .string()
    .transform((text) => text.trim())
    .pipe(z.string().min(1).max(maxLength));
}

/** Text that may be left out: trimmed; blank or missing becomes null; up to `maxLength`. */
function optionalText(maxLength: number): z.ZodType<string | null> {
  return z
    .string()
    .nullable()
    .transform((text) => {
      const trimmed = (text ?? '').trim();
      return trimmed === '' ? null : trimmed;
    })
    .pipe(z.string().max(maxLength).nullable());
}

/**
 * A text with no control character in it (Unicode category Cc: a null, a bell, an escape). A
 * line break is one too, so this is checked after `onOneLine` has folded the line breaks away.
 */
const NO_CONTROL_CHARACTER = /^\P{Cc}*$/u;

/**
 * Puts a text on one line: every run of white space, line breaks and tabs included, becomes one
 * space. The card's one-line boxes cannot hold a line break, but a direct POST can send one, and
 * a headline goes on to board cards and into plain-text emails (spec 02 A6.3; spec 08 S11).
 */
function onOneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * A ONE-LINE text that must be there (the headline): put on one line, then 1 to `maxLength`
 * characters, none of them a control character. Line breaks are folded and not refused, so a
 * card whose line came from the tidy step with a break in it can still be saved.
 */
function requiredLine(maxLength: number): z.ZodType<string> {
  return z
    .string()
    .transform(onOneLine)
    .pipe(z.string().min(1).max(maxLength).regex(NO_CONTROL_CHARACTER));
}

/** A ONE-LINE text that may be left out ("Would help"): as `requiredLine`; blank becomes null. */
function optionalLine(maxLength: number): z.ZodType<string | null> {
  return z
    .string()
    .nullable()
    .transform((text) => {
      const line = onOneLine(text ?? '');
      return line === '' ? null : line;
    })
    .pipe(z.string().max(maxLength).regex(NO_CONTROL_CHARACTER).nullable());
}

// ---------------------------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------------------------

/** The monthly form's section: the month of the update being written. */
export const getBlockersFormInputSchema: z.ZodType<GetBlockersFormInput> = z.object({
  updateMonth: monthSchema,
});

/** One of the company's blockers, by id. */
export const getMyBlockerInputSchema: z.ZodType<GetMyBlockerInput> = z.object({
  blockerId: idSchema,
});

/** The blockers a job asks headlines for: each id once, anything that is not a uuid dropped. */
export const ownBlockerHeadlinesInputSchema: z.ZodType<OwnBlockerHeadlinesInput> = z.object({
  blockerIds: z
    .array(z.string())
    .transform((ids) => [...new Set(ids)].filter((id) => idSchema.safeParse(id).success)),
});

// ---------------------------------------------------------------------------------------------
// The preview
// ---------------------------------------------------------------------------------------------

const blockerBoxSchema: z.ZodType<BlockerBoxInput> = z.object({
  boxId: z.string().min(1).max(MAX_BOX_ID_LENGTH),
  // B8: 1 to 2,000 characters after trimming.
  text: requiredText(MAX_BLOCKER_TEXT_LENGTH),
});

/**
 * "Next" (B2; Laura 20 Nov, L1): 1 to 4 non-empty boxes, each with its own box id, and the open
 * blockers the founder has just given a final status on the same form (B8, B10).
 */
export const previewBlockersInputSchema: z.ZodType<PreviewBlockersInput> = z.object({
  boxes: z
    .array(blockerBoxSchema)
    .min(1)
    .max(MAX_OPEN_BLOCKERS_PER_COMPANY)
    .refine((boxes) => isEachOnce(boxes.map((box) => box.boxId))),
  closingBlockerIds: z.array(idSchema).max(MAX_OPEN_BLOCKERS_PER_COMPANY),
});

// ---------------------------------------------------------------------------------------------
// The saves
// ---------------------------------------------------------------------------------------------

/**
 * A topic or subtopic name a founder typed: one line (no control character at all), tidied, 1 to
 * 80 characters. Whether it names anyone is the tidy feature's check, in the service.
 */
const typedNameSchema = topicNameSchema.refine((name) => NO_CONTROL_CHARACTER.test(name));

const chosenTopicSchema: z.ZodType<ChosenTopic> = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('listed'),
    topicId: topicIdSchema,
    setBy: z.enum(['ai', 'rules', 'founder']),
  }),
  z.object({
    kind: z.literal('offered_new'),
    offerToken: z.string().min(1).max(MAX_OFFER_TOKEN_LENGTH),
  }),
  z.object({
    kind: z.literal('typed'),
    topicName: typedNameSchema,
    subtopicName: typedNameSchema.nullable(),
  }),
]);

/**
 * One finished preview card (spec 02 A6.10). B1: `sharingChoice` is required and has no default,
 * so a card without a choice cannot pass. The headline and "Would help" are one line each: line
 * breaks are folded into spaces and any other control character is refused.
 */
export const newBlockerInputSchema: z.ZodType<NewBlockerInput> = z.object({
  id: idSchema,
  originalText: requiredText(MAX_BLOCKER_TEXT_LENGTH),
  headline: requiredLine(MAX_HEADLINE_LENGTH),
  wording: requiredText(MAX_BLOCKER_TEXT_LENGTH),
  tookOut: z.array(requiredText(MAX_TOOK_OUT_ITEM_LENGTH)).max(MAX_TOOK_OUT_ITEMS),
  wouldHelp: optionalLine(MAX_WOULD_HELP_LENGTH),
  topic: chosenTopicSchema,
  topicCertainty: z.enum(['placed', 'not_sure', 'picked']),
  anonymity: z.enum(['yes', 'partly', 'no', 'not_checked']),
  isPersonal: z.boolean(),
  sharingChoice: z.enum(SHARING_CHOICES),
});

const outcomeInputSchema: z.ZodType<OutcomeInput> = z.object({
  helpedByPersonId: idSchema.nullable(),
  whatHelped: optionalText(MAX_WHAT_HELPED_LENGTH),
  shareWhatHelped: z.boolean(),
});

/**
 * One tap on a status button, with what the feedback card collected (spec 01 B-6, B-9; B11;
 * F11). The outcome rules that need no database are checked here; the database's constraints
 * (`outcomes_…`) check them again.
 */
export const statusTapInputSchema: z.ZodType<StatusTapInput> = z
  .object({
    blockerId: idSchema,
    status: z.enum(STATUS_TAPS),
    tapId: idSchema,
    outcome: outcomeInputSchema.nullable(),
  })
  // Spec 01 B-7: "Still stuck" keeps the blocker open, so it has no outcome.
  .refine((tap) => tap.status !== 'still_stuck' || tap.outcome === null)
  // Spec 01 B-9: "What helped?" only with the two solved statuses.
  .refine((tap) => (tap.outcome?.whatHelped ?? null) === null || offersWhatHelped(tap.status))
  // F11: "who helped" only with "Solved with a founder's help".
  .refine((tap) => (tap.outcome?.helpedByPersonId ?? null) === null || offersWhoHelped(tap.status))
  // A line cannot be shared if it was not written.
  .refine((tap) => tap.outcome?.shareWhatHelped !== true || tap.outcome.whatHelped !== null);

/** The cards of one save: each blocker named once. */
function newBlockersSchema(minimum: number): z.ZodType<NewBlockerInput[]> {
  return z
    .array(newBlockerInputSchema)
    .min(minimum)
    .max(MAX_OPEN_BLOCKERS_PER_COMPANY)
    .refine((blockers) => isEachOnce(blockers.map((blocker) => blocker.id.toLowerCase())));
}

/**
 * The host form's own answers, by field name (C3). Passed through untouched, so only their size
 * is checked, and that none carries this section's own prefix: nothing of an unfinished blocker
 * may travel as an "answer" (privacy rule 5).
 */
const updateAnswersSchema = z
  .record(
    z.string().min(1).max(MAX_UPDATE_ANSWER_NAME_LENGTH),
    z.string().max(MAX_UPDATE_ANSWER_LENGTH),
  )
  .refine((answers) => Object.keys(answers).length <= MAX_UPDATE_ANSWER_FIELDS)
  .refine((answers) =>
    Object.keys(answers).every((name) => !name.startsWith(NETWORK_FIELD_PREFIX)),
  );

/** The monthly update's one final save (spec 08 S6): each open blocker tapped at most once. */
export const submitUpdateInputSchema: z.ZodType<SubmitUpdateInput> = z.object({
  updateMonth: monthSchema,
  updateAnswers: updateAnswersSchema,
  statusTaps: z
    .array(statusTapInputSchema)
    .max(MAX_OPEN_BLOCKERS_PER_COMPANY)
    .refine((taps) => isEachOnce(taps.map((tap) => tap.blockerId.toLowerCase()))),
  newBlockers: newBlockersSchema(0),
});

/** The add-a-blocker page's final Submit: 1 to 4 finished cards (B10). */
export const postBlockerInputSchema: z.ZodType<PostBlockerInput> = z.object({
  blockers: newBlockersSchema(1),
});

// ---------------------------------------------------------------------------------------------
// Taking a blocker down, and Volta staff closing one (B18, I5)
// ---------------------------------------------------------------------------------------------

/** "Take down": the blocker to remove, by id (B18). */
export const takeDownBlockerInputSchema: z.ZodType<TakeDownBlockerInput> = z.object({
  blockerId: idSchema,
});

/** Volta staff close an open blocker: its id and one of the three final statuses (I5). */
export const closeBlockerAsStaffInputSchema: z.ZodType<CloseBlockerAsStaffInput> = z.object({
  blockerId: idSchema,
  status: z.enum(FINAL_STATUSES),
});
