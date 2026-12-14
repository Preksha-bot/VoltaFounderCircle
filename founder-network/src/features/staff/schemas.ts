/**
 * Zod schemas for the staff feature's inputs (F14; ASSUMPTIONS I3, D5, D6; Laura 20 Nov, L2, L5).
 *
 * One schema per input type of `./types.ts`, with the same shape. The dashboard, the topics
 * review and the flag check take no input.
 *
 * The three topic controls (rename, merge, add to the list) have a second, looser schema each
 * (`...RequestSchema`): what their Server Action accepts. It checks only that the argument is
 * made of short strings, so a name left empty or typed too long reaches the service and comes
 * back with the service's own message (`topic_name_invalid`) instead of the action helper's
 * general one. The service then validates with the strict schema: an action's argument is never
 * used unvalidated.
 */

import { z } from 'zod';

import type { CloseBlockerAsStaffInput, TakeDownBlockerInput } from '@/features/blockers';
import type { NameFounderToAskInput, StaffAskBlockerInput } from '@/features/matching';
import { collapseSpaces, topicIdSchema } from '@/features/topics';
import { MAX_TOPIC_NAME_LENGTH } from '@/lib/limits';

import type {
  GetStaffBlockerInput,
  ListAddedTopicInput,
  MergeAddedTopicInput,
  RenameAddedTopicInput,
  SetPilotMembershipInput,
} from './types';

/**
 * The longest string a topic form's request may carry in one field. Far above any real name or
 * id (80 and 64 characters), and small enough that a forged request cannot send a book.
 *
 * Not in the drafts: the number. Any cap above 80 would do.
 */
const MAX_REQUEST_FIELD_LENGTH = 500;

/**
 * An id Postgres reads as a uuid. `z.guid()` and not `z.uuid()`, which also checks the version
 * digit: a made-up person's or a seeded or imported blocker's id is a valid Postgres uuid and
 * need not be a version 4 (the same choice as `src/features/blockers/schemas.ts`). With
 * `z.uuid()` the dashboard linked to such a blocker and its own page answered "not found".
 */
const idSchema = z.guid();

/**
 * A blocker's id and nothing else: the one shape `getStaffBlocker`, `takeDownStaffBlocker` and
 * `clearNamedFounderForBlocker` all take. Written once, so the three cannot drift apart.
 */
const blockerIdInputSchema = z.object({ blockerId: idSchema });

/** Input of `setPilotMembership`: a founder's sign-in id, and on or off (I3; spec 08 H5). */
export const setPilotMembershipInputSchema: z.ZodType<SetPilotMembershipInput> = z.object({
  personId: idSchema,
  isOnPilot: z.boolean(),
});

/** Input of `getStaffBlocker`: the blocker's id, from the page's address (L2). */
export const getStaffBlockerInputSchema: z.ZodType<GetStaffBlockerInput> = blockerIdInputSchema;

/** A broad or specific topic name: tidied as the database tidies it, then 1 to 80 characters. */
const topicNameSchema = z
  .string()
  .transform(collapseSpaces)
  .pipe(z.string().min(1).max(MAX_TOPIC_NAME_LENGTH));

/**
 * Input of `renameAddedTopic`: the topic and both of its names (D6; L5). The names come back
 * trimmed, with inner spaces collapsed (D2).
 */
export const renameAddedTopicInputSchema: z.ZodType<RenameAddedTopicInput> = z.object({
  topicId: topicIdSchema,
  broadName: topicNameSchema,
  specificName: topicNameSchema,
});

/** What the rename form's Server Action accepts: three short strings, checked by the service. */
export const renameAddedTopicRequestSchema: z.ZodType<RenameAddedTopicInput> = z.object({
  topicId: z.string().max(MAX_REQUEST_FIELD_LENGTH),
  broadName: z.string().max(MAX_REQUEST_FIELD_LENGTH),
  specificName: z.string().max(MAX_REQUEST_FIELD_LENGTH),
});

/** Input of `mergeAddedTopic`: two different topic ids (D5, D6; L5). */
export const mergeAddedTopicInputSchema: z.ZodType<MergeAddedTopicInput> = z
  .object({
    topicId: topicIdSchema,
    intoTopicId: topicIdSchema,
  })
  .refine((input) => input.topicId !== input.intoTopicId);

/** What the merge form's Server Action accepts: two short strings, checked by the service. */
export const mergeAddedTopicRequestSchema: z.ZodType<MergeAddedTopicInput> = z.object({
  topicId: z.string().max(MAX_REQUEST_FIELD_LENGTH),
  intoTopicId: z.string().max(MAX_REQUEST_FIELD_LENGTH),
});

/** Input of `listAddedTopic`: the waiting topic to add to the main list (30 Nov). */
export const listAddedTopicInputSchema: z.ZodType<ListAddedTopicInput> = z.object({
  topicId: topicIdSchema,
});

/** What "Add to the list"'s Server Action accepts: one short string, checked by the service. */
export const listAddedTopicRequestSchema: z.ZodType<ListAddedTopicInput> = z.object({
  topicId: z.string().max(MAX_REQUEST_FIELD_LENGTH),
});

// ---------------------------------------------------------------------------------------------
// The staff controls on a blocker's own page (I5, E14; Preksha, 11 Dec)
// ---------------------------------------------------------------------------------------------

/** Input of `takeDownStaffBlocker`: the blocker's id, as its page has it (I5; B18). */
export const takeDownStaffBlockerInputSchema: z.ZodType<TakeDownBlockerInput> =
  blockerIdInputSchema;

/** Input of `closeStaffBlocker`: the blocker's id and one of the three final statuses (I5). */
export const closeStaffBlockerInputSchema: z.ZodType<CloseBlockerAsStaffInput> = z.object({
  blockerId: idSchema,
  status: z.enum(['solved', 'solved_with_help', 'no_longer_priority']),
});

/** Input of `nameFounderForBlocker`: the blocker, and the founder to ask about it (E14). */
export const nameFounderForBlockerInputSchema: z.ZodType<NameFounderToAskInput> = z.object({
  blockerId: idSchema,
  helperId: idSchema,
});

/** Input of `clearNamedFounderForBlocker`: the blocker whose waiting name is cleared (E14). */
export const clearNamedFounderForBlockerInputSchema: z.ZodType<StaffAskBlockerInput> =
  blockerIdInputSchema;
