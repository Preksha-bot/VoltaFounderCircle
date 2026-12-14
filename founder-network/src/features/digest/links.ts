/**
 * The addresses the weekly email links to, and the signed codes of its three no-login links
 * (F8; spec 07 A1, D1; ASSUMPTIONS H2, H3, H7; CONTRACTS, section 4 "Addresses").
 *
 * Two kinds of link:
 * - A link to a page behind sign-in is the page's own address and nothing more. The page's guard
 *   sends a signed-out founder to sign in and back to that exact page (spec 07 A1.5; H7). No
 *   link signs anybody in.
 * - A no-login link is `/email/<action>/<token>`. The token is an `EmailLinkPayload` signed with
 *   `ctx.linkSigner`: it says what the link is for, for whom and until when, and nothing is
 *   stored (H2). Opening it changes nothing; only "Confirm" on the page does (spec 07 A1.7).
 *
 * No link carries a tracking parameter (spec 07 A1.12), and none carries a name, a headline or
 * an address (privacy rule 6: a link ends up in mail logs and browser history).
 */

import 'server-only';

import type { AppContext } from '@/app-context/types';
import type { DidTalkAnswer } from '@/features/help';
import { addDays } from '@/lib/clock';
import type { AppConfig } from '@/lib/config';
import { ANSWER_LINK_VALID_DAYS, STOP_LINK_VALID_DAYS } from '@/lib/limits';
import type { TokenSigner } from '@/lib/signed-token';

import {
  boardBlockerPath,
  emailConfirmPath,
  ownBlockerPath,
  SETTINGS_SECTION_PATH,
} from './link-addresses';
import { emailLinkActionSchema, emailLinkInputSchema, emailLinkPayloadSchema } from './schemas';
import type { EmailLinkInput, EmailLinkPayload } from './types';

/** The addresses one run of the weekly job writes into its emails. */
export interface DigestLinks {
  /** Someone else's shared blocker: reply or offer a call. Behind sign-in. */
  boardBlocker(blockerId: string): string;
  /** The founder's own blocker: its replies, its status. Behind sign-in. */
  ownBlocker(blockerId: string): string;
  /** Our section of the Settings page. Behind sign-in (H5). */
  settings(): string;
  /** "Stop these emails" for one founder. No login; valid 90 days (H3). */
  stop(personId: string): string;
  /** "Not this time" on one ask. No login; valid 14 days (H3). */
  notThisTime(personId: string, askId: string): string;
  /** One answer to "Did you and … talk?" about one call offer. No login; valid 14 days (H3). */
  didYouTalk(personId: string, offerId: string, answer: DidTalkAnswer): string;
}

/**
 * Builds the link writer for one run of the weekly job.
 *
 * @param now the time of the run, from `ctx.clock.now()`: the lifetimes of H3 count from it
 *   ("14 days from sending").
 */
export function createDigestLinks(
  ctx: {
    readonly config: Pick<AppConfig, 'appBaseUrl'>;
    readonly linkSigner: Pick<TokenSigner, 'sign'>;
  },
  now: Date,
): DigestLinks {
  const base = ctx.config.appBaseUrl;
  const answersExpireAt = addDays(now, ANSWER_LINK_VALID_DAYS);
  const stopExpiresAt = addDays(now, STOP_LINK_VALID_DAYS);

  function signedLink(payload: EmailLinkPayload, expiresAt: Date): string {
    return `${base}${emailConfirmPath(payload.action, ctx.linkSigner.sign(payload, expiresAt))}`;
  }

  return {
    boardBlocker: (blockerId) => `${base}${boardBlockerPath(blockerId)}`,
    ownBlocker: (blockerId) => `${base}${ownBlockerPath(blockerId)}`,
    settings: () => `${base}${SETTINGS_SECTION_PATH}`,
    stop: (personId) =>
      signedLink({ purpose: 'email_link', action: 'stop', personId }, stopExpiresAt),
    notThisTime: (personId, askId) =>
      signedLink(
        { purpose: 'email_link', action: 'not_this_time', personId, askId },
        answersExpireAt,
      ),
    didYouTalk: (personId, offerId, answer) =>
      signedLink(
        { purpose: 'email_link', action: 'did_you_talk', personId, offerId, answer },
        answersExpireAt,
      ),
  };
}

/** What checking a no-login link gives: what it stands for, or why it cannot be used. */
export type EmailLinkReading =
  | { readonly ok: true; readonly payload: EmailLinkPayload }
  | { readonly ok: false; readonly problem: 'invalid' | 'expired' };

/**
 * Checks the two segments of a Confirm page's address (spec 07 D1; H3; CONTRACTS rule 8).
 *
 * The token is the only proof of who is asking. It is accepted only when our signer made it, it
 * has not expired at `ctx.clock.now()`, its payload is an email link's (the purpose is checked
 * with the shape), and the `action` segment is the word inside it.
 *
 * @returns `expired` for a genuine token past its time; `invalid` for everything else that is
 *   wrong. Never logs the token.
 */
export function readEmailLink(
  ctx: Pick<AppContext, 'clock' | 'linkSigner'>,
  input: EmailLinkInput,
): EmailLinkReading {
  const segments = emailLinkInputSchema.safeParse(input);
  if (!segments.success) return { ok: false, problem: 'invalid' };
  const action = emailLinkActionSchema.safeParse(segments.data.action);
  if (!action.success) return { ok: false, problem: 'invalid' };

  const checked = ctx.linkSigner.verify(
    segments.data.token,
    emailLinkPayloadSchema,
    ctx.clock.now(),
  );
  if (!checked.ok)
    return { ok: false, problem: checked.reason === 'expired' ? 'expired' : 'invalid' };
  if (checked.payload.action !== action.data) return { ok: false, problem: 'invalid' };
  return { ok: true, payload: checked.payload };
}
