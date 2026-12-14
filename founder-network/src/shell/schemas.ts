/**
 * STAND-IN. Zod schemas for what crosses into the stand-in Founder OS's own actions: picking a
 * person on `/sign-in` (J1), signing out, and the monthly form's Save (J3).
 */

import { z } from 'zod';

import { MAX_BLOCKER_TEXT_LENGTH } from '@/lib/limits';

import type {
  SaveUpdateDraftInput,
  SignInInput,
  SubmitOwnUpdateInput,
  UpdateAnswers,
} from './types';

/**
 * Not in the drafts: the stand-in form's own answers take as much text as a blocker does
 * (2,000 characters). The real form's limits are Matt's.
 */
export const MAX_UPDATE_ANSWER_LENGTH = MAX_BLOCKER_TEXT_LENGTH;

/** Picking a made-up person. `returnTo` is passed on raw: the service runs it through `safeReturnTo`. */
export const signInInputSchema: z.ZodType<SignInInput> = z.object({
  personId: z.uuid(),
  returnTo: z.unknown(),
});

/** Signing out takes nothing. */
export const signOutInputSchema = z.object({});

const answerSchema = z.string().max(MAX_UPDATE_ANSWER_LENGTH);

/** The coaching switch: `yes` when on; empty when off (an unticked box is not in the form). */
const switchSchema = z.enum(['yes', '']);

/**
 * The stand-in form's own answers, as they are sent to Save or to its own Submit: the questions
 * by name, each optional here (a question left empty is an empty string). The numbers are kept
 * as typed: the form's own `pattern` and `required` checks are the browser's, as in the OS.
 *
 * An object schema keeps only the keys it names. That is the first of three locks on privacy
 * rule 5 (an unfinished blocker is stored nowhere): whatever a page sends, a field of the
 * blocker section (`network-…`) is dropped here; the Save control does not read one; and the
 * table refuses one (`monthly_update_drafts_hold_nothing_of_the_network`).
 */
export const updateAnswersSchema: z.ZodType<UpdateAnswers> = z.object({
  mrr_cad: answerSchema.default(''),
  paying_customers: answerSchema.default(''),
  traction: answerSchema.default(''),
  biggest_blocker: answerSchema.default(''),
  volta_help: answerSchema.default(''),
  coaching_interest: switchSchema.default(''),
});

/** Input of the monthly form's Save. */
export const saveUpdateDraftInputSchema: z.ZodType<SaveUpdateDraftInput> = z.object({
  answers: updateAnswersSchema,
});

/** Input of the monthly form's own Submit, used when the Founders Circle is not on. */
export const submitOwnUpdateInputSchema: z.ZodType<SubmitOwnUpdateInput> = z.object({
  answers: updateAnswersSchema,
});

/** Every question unanswered: an empty form, and what an unreadable stored row reads as. */
export const EMPTY_UPDATE_ANSWERS = {
  mrr_cad: '',
  paying_customers: '',
  traction: '',
  biggest_blocker: '',
  volta_help: '',
  coaching_interest: '',
} as const satisfies UpdateAnswers;

/**
 * Reads answers as the stand-in OS stored them (a draft, or a submitted update), which is
 * `jsonb` of whatever was saved at the time. Anything that is not text for one of today's
 * questions is read as "no answer", so an older row (the questions before 27 Nov) or an odd one
 * never breaks the page.
 */
export const storedUpdateAnswersSchema: z.ZodType<UpdateAnswers> = z
  .object({
    mrr_cad: z.string().catch(''),
    paying_customers: z.string().catch(''),
    traction: z.string().catch(''),
    biggest_blocker: z.string().catch(''),
    volta_help: z.string().catch(''),
    coaching_interest: switchSchema.catch(''),
  })
  .catch(EMPTY_UPDATE_ANSWERS);
