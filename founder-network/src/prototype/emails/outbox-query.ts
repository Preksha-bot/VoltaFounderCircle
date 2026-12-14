/**
 * PROTOTYPE ONLY. What the outbox page reads from its own address (`?email=<id>`), and the
 * address it hands its guard to come back to after sign-in. Pure.
 */

import { OPEN_EMAIL_PARAMETER, openEmailAddress, PROTOTYPE_EMAILS_PATH } from '../frame/addresses';

import type { OutboxPageInput } from './types';

/**
 * Reads the outbox page's query.
 *
 * Anyone can write anything into an address. The value is passed on as it arrived and the
 * service decides whether it names a kept email; a repeated parameter names none and is read as
 * no email asked for.
 *
 * @param searchParams the page's `searchParams`, as Next.js gives them.
 */
export function readOutboxQuery(
  searchParams: Readonly<Record<string, string | readonly string[] | undefined>>,
): OutboxPageInput {
  const asked = searchParams[OPEN_EMAIL_PARAMETER];
  return { openEmailId: typeof asked === 'string' ? asked : null };
}

/**
 * The page's own full address, query included: what its guard gets as `returnTo`, so a person
 * who had to sign in lands on the email they opened (CONTRACTS, section 4).
 */
export function outboxReturnTo(query: OutboxPageInput): string {
  return query.openEmailId === null ? PROTOTYPE_EMAILS_PATH : openEmailAddress(query.openEmailId);
}
