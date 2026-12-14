/**
 * PROTOTYPE ONLY. The outbox page's use cases (connection C5; ASSUMPTIONS H1): show what the
 * stand-in sender kept, and empty it.
 *
 * WHO: any signed-in person, whatever their role (`/prototype/emails`; its action is built with
 * `allow: 'signed_in'`). The outbox holds every email of every made-up person, so this page
 * exists only while the sender is a stand-in and the data is made up (privacy rule 8).
 *
 * The outbox is not in `AppContext` (a feature sees only the `EmailConnection` port). The page
 * and the action take it from `getPrototypeStandins()` and hand it in, which is also how a test
 * hands in its own.
 */

import 'server-only';

import type { PersonContext } from '@/app-context';
import type { OutboxEmail, StandinOutbox } from '@/connections/email/standin-outbox';
import { ok, type Result } from '@/lib/result';

import { findEmailLinks } from './email-links';
import { outboxEmailIdSchema } from './schemas';
import type {
  OpenedEmailState,
  OpenedOutboxEmail,
  OutboxCleared,
  OutboxEmailSummary,
  OutboxPageInput,
  OutboxPageView,
} from './types';

function toSummary(email: OutboxEmail, openEmailId: string | null): OutboxEmailSummary {
  return {
    id: email.id,
    kind: email.kind,
    toName: email.toName,
    toAddress: email.toAddress,
    subject: email.subject,
    keptAt: email.keptAt,
    isOpen: email.id === openEmailId,
  };
}

function toOpenedEmail(email: OutboxEmail): OpenedOutboxEmail {
  return {
    id: email.id,
    kind: email.kind,
    toName: email.toName,
    toAddress: email.toAddress,
    fromAddress: email.fromAddress,
    subject: email.subject,
    keptAt: email.keptAt,
    textBody: email.textBody,
    htmlBody: email.htmlBody,
    headers: Object.entries(email.headers)
      .map(([name, value]) => ({ name, value }))
      .sort((first, second) => first.name.localeCompare(second.name)),
    links: findEmailLinks(email.textBody, email.htmlBody),
  };
}

/**
 * Reads the `?email=` value as an outbox id. Anything a person typed that is not a uuid cannot
 * be in the outbox, so it is read as "an email that is not there", never as an error.
 */
function readOpenEmailId(asked: string): string | null {
  const parsed = outboxEmailIdSchema.safeParse(asked);
  return parsed.success ? parsed.data.toLowerCase() : null;
}

function openedState(emails: readonly OutboxEmail[], asked: string | null): OpenedEmailState {
  if (asked === null) return { kind: 'none' };
  const openEmailId = readOpenEmailId(asked);
  const email = emails.find((candidate) => candidate.id === openEmailId);
  return email === undefined
    ? { kind: 'not_found' }
    : { kind: 'open', email: toOpenedEmail(email) };
}

/**
 * Loads the outbox page: every kept email, newest first, and the one the address asks for.
 *
 * - The list is in the stand-in's own order: newest first.
 * - `?email=` that is not an outbox id, or names an email the outbox no longer holds, opens
 *   nothing and says so (`not_found`).
 * - An opened email comes with its web links listed (`./email-links.ts`).
 *
 * Changes nothing.
 *
 * @param outbox the stand-in sender: `getPrototypeStandins().outbox`.
 */
export async function getOutboxPage(
  outbox: Pick<StandinOutbox, 'listOutbox'>,
  input: OutboxPageInput,
): Promise<OutboxPageView> {
  const emails = await outbox.listOutbox();
  const opened = openedState(emails, input.openEmailId);
  const openEmailId = opened.kind === 'open' ? opened.email.id : null;
  return { emails: emails.map((email) => toSummary(email, openEmailId)), opened };
}

/**
 * "Clear": empties the outbox. One tap, no confirm; safe to press twice (the second finds
 * nothing to clear). Only the count is logged (privacy rule 6).
 *
 * @param outbox the stand-in sender: `getPrototypeStandins().outbox`.
 */
export async function clearOutbox(
  ctx: PersonContext,
  outbox: Pick<StandinOutbox, 'clearOutbox'>,
): Promise<Result<OutboxCleared>> {
  const clearedCount = await outbox.clearOutbox();
  ctx.logger.info('prototype.outbox_cleared', { clearedCount });
  return ok({ clearedCount });
}
