/**
 * Zod schemas for the help feature's inputs (F9, F10): one for each input type in `types.ts`,
 * with the same shape.
 *
 * These check SHAPE: ids are uuids, text is text and not absurdly long, an answer is one of the
 * four. They are what a Server Action hands to `action()`, and what a service function checks
 * first, because a service is also called by other features and by tests.
 *
 * The RULES with a message of their own (a reply of 1 to 600 characters, a way to book, a web
 * link, a time that can be offered) are in `./input-rules.ts`. They are kept apart so that a refused form says exactly what
 * to change ("The booking link must start with …") instead of `action()`'s one general sentence.
 *
 * The contact details a helper changed on the form are checked for shape only: the settings
 * feature validates them itself (`settings.updateContactDetails`). Only the two details the
 * forms have a box for are taken, the email address and the Slack member ID: a request that also
 * names a booking or a video link has them dropped, so "Send reply" can never change the links
 * in the sender's Settings. What the helper shares with
 * the answer (`share`, the owner's change of 11 Dec) is two required true-or-false values: a
 * request without them is refused, never read as "share everything".
 */

import { z } from 'zod';

import { MAX_TYPED_TIMES } from '@/lib/limits';

import { WEEKDAYS } from './offered-times';
import {
  DID_TALK_ANSWERS,
  type AnswerDidYouTalkFromLinkInput,
  type AnswerDidYouTalkInput,
  type CallOfferTapInput,
  type ContactShare,
  type DidYouTalkAskedInput,
  type DidYouTalkLinkInput,
  type GetHelpInFullInput,
  type GetHelpPageInput,
  type GetRepliesAndOffersInput,
  type HelpContactChange,
  type HelpDigestFactsInput,
  type HelpOnBlockersInput,
  type OfferCallInput,
  type OfferedTime,
  type ReplyTapInput,
  type SendReplyInput,
} from './types';

/**
 * Not in the drafts: the most characters any one text field of a help form may arrive with. It
 * is far above every real limit (B8) and only keeps a huge request from being worked on at all.
 */
const MAX_RAW_FIELD_LENGTH = 5000;

/** The longest text a picked day (`YYYY-MM-DD`) or clock time (`HH:MM`) may arrive as. */
const MAX_RAW_DAY_LENGTH = 'YYYY-MM-DD'.length;
const MAX_RAW_CLOCK_TIME_LENGTH = 'HH:MM'.length;

/**
 * An id: anything Postgres reads as a uuid. `z.guid()` and not `z.uuid()`, which also checks
 * the version digit: the database accepts every blocker id that is not time-ordered, and a
 * fixed id in seeded data need not be a version 4.
 */
export const idSchema = z.guid();

const rawTextSchema = z.string().max(MAX_RAW_FIELD_LENGTH);

/**
 * What a helper changed under "How they can reach you" (spec 04 M6). Shape only.
 *
 * The two boxes behind "Change", and nothing else of `settings.UpdateContactDetailsInput`: the
 * reply and call-offer forms never send a booking or a video link as a Settings change (the
 * booking link typed on the call-offer form is for that offer only). Like any field a schema here
 * does not name, the two are dropped from a request made by hand, before the settings feature is
 * called.
 */
const contactChangeSchema: z.ZodType<HelpContactChange> = z.object({
  email: rawTextSchema.optional(),
  slackMemberId: rawTextSchema.nullable().optional(),
});

/**
 * Which contact details the helper shares with this one answer (the owner's change of 11 Dec).
 * Both are required: leaving one out is not a way to share it.
 */
const contactShareSchema: z.ZodType<ContactShare> = z.object({
  email: z.boolean(),
  slackMemberId: z.boolean(),
});

/** The four answers to "Did you and … talk?" (spec 04 C23). */
const didTalkAnswerSchema = z.enum(DID_TALK_ANSWERS);

/** Opening the helper's page for one shared blocker. */
export const getHelpPageInputSchema: z.ZodType<GetHelpPageInput> = z.object({
  blockerId: idSchema,
});

/** "Send reply": the ids, the text as typed, any contact change, and what the reply shares. */
export const sendReplyInputSchema: z.ZodType<SendReplyInput> = z.object({
  replyId: idSchema,
  blockerId: idSchema,
  text: rawTextSchema,
  contact: contactChangeSchema.nullable(),
  share: contactShareSchema,
});

const rawClockTimeSchema = z.string().max(MAX_RAW_CLOCK_TIME_LENGTH);

/**
 * One picked time: a date or a day of the week, and a span. Shape only: whether the day is real
 * and can be offered, and whether the span is on the grid and forwards, are rules with a message
 * of their own (`input-rules.ts`).
 */
const offeredTimeSchema: z.ZodType<OfferedTime> = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('date'),
    date: z.string().max(MAX_RAW_DAY_LENGTH),
    from: rawClockTimeSchema,
    to: rawClockTimeSchema,
  }),
  z.object({
    kind: z.literal('weekday'),
    weekday: z.enum(WEEKDAYS),
    from: rawClockTimeSchema,
    to: rawClockTimeSchema,
  }),
]);

/**
 * "Send offer": the ids, the booking link as typed, up to three picked times, any contact
 * change, and what the offer shares. A video link and an optional line are no longer taken (the
 * owner's change of 27 Nov); like any field this schema does not name, they are dropped.
 */
export const offerCallInputSchema: z.ZodType<OfferCallInput> = z.object({
  offerId: idSchema,
  blockerId: idSchema,
  bookingUrl: rawTextSchema.nullable(),
  times: z.array(offeredTimeSchema).max(MAX_TYPED_TIMES),
  contact: contactChangeSchema.nullable(),
  share: contactShareSchema,
});

/** Loading the replies and call offers on one of the viewer's company's blockers. */
export const getRepliesAndOffersInputSchema: z.ZodType<GetRepliesAndOffersInput> = z.object({
  blockerId: idSchema,
});

/** "This helped" or "Talk more" on one reply. */
export const replyTapInputSchema: z.ZodType<ReplyTapInput> = z.object({
  replyId: idSchema,
});

/** A booking tap on one call offer. */
export const callOfferTapInputSchema: z.ZodType<CallOfferTapInput> = z.object({
  offerId: idSchema,
});

/** One answer to "Did you and … talk?", given while signed in. */
export const answerDidYouTalkInputSchema: z.ZodType<AnswerDidYouTalkInput> = z.object({
  offerId: idSchema,
  answer: didTalkAnswerSchema,
});

/** What a verified "Did you and … talk?" link names. */
export const didYouTalkLinkInputSchema: z.ZodType<DidYouTalkLinkInput> = z.object({
  offerId: idSchema,
  askerId: idSchema,
});

/** One answer to "Did you and … talk?", given from the weekly email. */
export const answerDidYouTalkFromLinkInputSchema: z.ZodType<AnswerDidYouTalkFromLinkInput> =
  z.object({
    offerId: idSchema,
    askerId: idSchema,
    answer: didTalkAnswerSchema,
  });

/** Loading one blocker's replies and call offers in full, for the staff role (L2). */
export const getHelpInFullInputSchema: z.ZodType<GetHelpInFullInput> = z.object({
  blockerId: idSchema,
});

/** True when `value` has the shape of an id. For lists that are answered entry by entry. */
export function isId(value: string): boolean {
  return idSchema.safeParse(value).success;
}

/** Keeps the ids that are uuids, each once, in the order they first appear. */
function distinctIds(ids: readonly string[]): string[] {
  return [...new Set(ids)].filter(isId);
}

/**
 * The blockers to summarise the help on. The ids are kept as given: the service answers with
 * one entry per id, in the same order, and simply finds nothing for one that is not a uuid.
 */
export const helpOnBlockersInputSchema: z.ZodType<HelpOnBlockersInput> = z.object({
  blockerIds: z.array(z.string()),
});

/** The earliest instant the weekly email's facts may come from. */
export const helpDigestFactsInputSchema: z.ZodType<HelpDigestFactsInput> = z.object({
  since: z.date(),
});

/** The offers whose question went out: each id once, anything that is not a uuid dropped. */
export const didYouTalkAskedInputSchema: z.ZodType<DidYouTalkAskedInput> = z.object({
  offerIds: z.array(z.string()).transform(distinctIds),
});
