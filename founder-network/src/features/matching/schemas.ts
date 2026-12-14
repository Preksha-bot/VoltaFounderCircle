/**
 * Zod schemas for matching's inputs (F7), one per input type of `types.ts`, with the same shape.
 *
 * Every value that reaches SQL as a uuid is checked here first, so a made-up id is "no such ask"
 * and never a database error.
 */

import { z } from 'zod';

import type {
  AnswerAskInput,
  AskLinkInput,
  AsksForDigestInput,
  NameFounderToAskInput,
  StaffAskBlockerInput,
} from './types';

/**
 * An id: anything Postgres reads as a uuid. `z.guid()` and not `z.uuid()`, which also checks the
 * version digit: the digest's signed link carries ids checked the same way, and a fixed id in
 * seeded data need not be a version 4.
 */
const idSchema = z.guid();

/** The ISO week as the database stores it (`asks_week_format`): `2026-W47` (E3). */
const isoWeekSchema = z.string().regex(/^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/);

/** Input of `listAsksForDigest`: the week of the digest being built. */
export const asksForDigestInputSchema: z.ZodType<AsksForDigestInput> = z.object({
  week: isoWeekSchema,
});

/**
 * Input of `answerAsk`: a signed-in helper's answer about one blocker. `none` is not an answer a
 * person can give: an answer is never taken back.
 */
export const answerAskInputSchema: z.ZodType<AnswerAskInput> = z.object({
  blockerId: idSchema,
  answer: z.enum(['can_help', 'not_this_time']),
});

/** Input of `findAskForLink` and `answerAskFromLink`: what a verified "Not this time" link names. */
export const askLinkInputSchema: z.ZodType<AskLinkInput> = z.object({
  askId: idSchema,
  helperId: idSchema,
});

/** Input of `nameFounderToAsk`: the blocker, and the founder to ask about it (E14). */
export const nameFounderToAskInputSchema: z.ZodType<NameFounderToAskInput> = z.object({
  blockerId: idSchema,
  helperId: idSchema,
});

/** Input of `getStaffAskRequest`, `listStaffAskCandidates` and `clearNamedFounder` (E14). */
export const staffAskBlockerInputSchema: z.ZodType<StaffAskBlockerInput> = z.object({
  blockerId: idSchema,
});
