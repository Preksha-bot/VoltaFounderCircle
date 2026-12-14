/**
 * PROTOTYPE ONLY. Zod schemas for what crosses into the outbox page and its one action.
 */

import { z } from 'zod';

/** An outbox row's id, as `?email=` must carry it to open an email. */
export const outboxEmailIdSchema = z.uuid();

/** "Clear" takes nothing. */
export const clearOutboxInputSchema = z.object({});
