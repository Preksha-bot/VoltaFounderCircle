/**
 * Zod schemas of the digest feature: what a no-login link's signed token may carry, and what the
 * two Confirm actions accept (F8; spec 07 A1.3, D1; ASSUMPTIONS H2, I4; CONTRACTS, section 0
 * rule 8).
 *
 * Each schema has the shape of its type in `types.ts`.
 */

import { z } from 'zod';

import type { DidTalkAnswer } from '@/features/help';

import type { EmailLinkAction, EmailLinkInput, EmailLinkPayload } from './types';

/**
 * The four answers to "Did you and … talk?", in the order the drafts give them (spec 04 C23).
 * The email shows one link per answer in this order.
 */
export const DID_TALK_ANSWERS = [
  'yes_it_helped',
  'yes',
  'not_yet',
  'did_not_happen',
] as const satisfies readonly DidTalkAnswer[];

/** A token is about 250 characters. Anything much longer is not one of ours. */
const MAX_TOKEN_LENGTH = 1024;

/**
 * An id inside a token: a uuid in its written form. The token is signed by us from ids the
 * database gave, so this only makes sure nothing but a uuid ever reaches a query.
 */
const idSchema = z.guid();

/**
 * CONTRACTS rule 8: one signer, two purposes. The purpose is part of every variant, so a token
 * made for the tidy step's new-topic offer can never pass as an email link.
 */
const purposeSchema = z.literal('email_link');

/** The three things a no-login link can be for: the `[action]` segment of its address. */
export const emailLinkActionSchema: z.ZodType<EmailLinkAction> = z.enum([
  'stop',
  'not_this_time',
  'did_you_talk',
]);

/**
 * What a no-login link's signed token carries (H2): ids and closed-set words only. Unknown keys
 * are refused, so a token says exactly one thing.
 */
export const emailLinkPayloadSchema: z.ZodType<EmailLinkPayload> = z.discriminatedUnion('action', [
  z.strictObject({ purpose: purposeSchema, action: z.literal('stop'), personId: idSchema }),
  z.strictObject({
    purpose: purposeSchema,
    action: z.literal('not_this_time'),
    personId: idSchema,
    askId: idSchema,
  }),
  z.strictObject({
    purpose: purposeSchema,
    action: z.literal('did_you_talk'),
    personId: idSchema,
    offerId: idSchema,
    answer: z.enum(DID_TALK_ANSWERS),
  }),
]);

const tokenSchema = z.string().min(1).max(MAX_TOKEN_LENGTH);

/**
 * The two segments of a Confirm page's address, as they arrive. Neither is trusted: the service
 * checks the token's signature and that the action is the word inside it.
 */
export const emailLinkInputSchema: z.ZodType<EmailLinkInput> = z.object({
  action: z.string().max(64),
  token: tokenSchema,
});

/**
 * I4: what the "Stop these emails" Confirm action accepts. That action runs with the off switch
 * NOT applied (`allow: 'anyone_always'`), so it takes the `stop` action and nothing else: no
 * other answer can come in by that door.
 */
export const stopLinkInputSchema = z.object({ action: z.literal('stop'), token: tokenSchema });

/**
 * What the Confirm action of the two answers accepts ("Not this time", "Did you and … talk?").
 * That action runs with the off switch applied (`allow: 'anyone'`).
 */
export const answerLinkInputSchema = z.object({
  action: z.enum(['not_this_time', 'did_you_talk']),
  token: tokenSchema,
});
