/**
 * PROTOTYPE ONLY. The types of the outbox page, `/prototype/emails` (connection C5; ASSUMPTIONS
 * H1: nothing is sent, each email is kept and shown here).
 *
 * The page shows every kept email to whoever is signed in, names and addresses included. That is
 * acceptable only because every person and address is made up (privacy rule 8) and the page goes
 * with the stand-in sender.
 */

/** One kept email in the list. */
export interface OutboxEmailSummary {
  /** The outbox row's id: opaque. */
  readonly id: string;
  /** `weekly_digest`, `staff_flag` or `staff_weekly_summary`, as the sender was told. */
  readonly kind: string;
  /**
   * The made-up person's name, or null for an address that is not a person in the OS: the
   * weekly summary sent to the address in the app's settings (I7).
   */
  readonly toName: string | null;
  readonly toAddress: string;
  readonly subject: string;
  /** When the outbox kept it, on the computer's real clock (not the prototype's). */
  readonly keptAt: Date;
  /** True for the email that is open on the page. */
  readonly isOpen: boolean;
}

/** One extra message header of an email, for example `List-Unsubscribe`. */
export interface EmailHeader {
  readonly name: string;
  readonly value: string;
}

/** One kept email, in full. */
export interface OpenedOutboxEmail {
  readonly id: string;
  readonly kind: string;
  readonly toName: string | null;
  readonly toAddress: string;
  readonly fromAddress: string;
  readonly subject: string;
  readonly keptAt: Date;
  readonly textBody: string;
  /** Null for an email that was handed over with no HTML body. */
  readonly htmlBody: string | null;
  /** The extra headers, in name order. */
  readonly headers: readonly EmailHeader[];
  /**
   * Every web link the email carries, in the order a reader meets them. Shown as real links
   * beside the bodies, so a no-login Confirm page can be opened from here.
   */
  readonly links: readonly string[];
}

/** What the page shows above the list. */
export type OpenedEmailState =
  /** No email was asked for. */
  | { readonly kind: 'none' }
  /** The address named an email the outbox does not hold (cleared, or never there). */
  | { readonly kind: 'not_found' }
  | { readonly kind: 'open'; readonly email: OpenedOutboxEmail };

/** Everything the outbox page shows. */
export interface OutboxPageView {
  /** Every kept email, newest first. */
  readonly emails: readonly OutboxEmailSummary[];
  readonly opened: OpenedEmailState;
}

/** Input of `getOutboxPage`. */
export interface OutboxPageInput {
  /** The `?email=` value of the page's address, as it arrived, or null when there was none. */
  readonly openEmailId: string | null;
}

/** What "Clear" did. */
export interface OutboxCleared {
  /** How many emails the outbox held. */
  readonly clearedCount: number;
}
