/**
 * The help feature's domain types (F9, F10; spec 04; spec 07 A2; spec 08 A1; ASSUMPTIONS G1 to
 * G16, G19, B13).
 *
 * Help between two founders is built up to the first connection and no further (A1): one short
 * reply or one call offer inside the OS, then a hand-off to Slack, email or a call on their own
 * tools. Two people are involved: the HELPER, and the ASKER (the founder who posted the blocker,
 * not their co-founders: G15).
 *
 * What a helper shares of their contact details is their choice, answer by answer (the owner's
 * change of 11 Dec: `ContactShare`). So a hand-off may have no email address, and a reply or a
 * call offer may come with no way to reach its helper at all.
 *
 * Privacy rule 4 is built into these types (G15; Laura 20 Nov, L2): the words of a reply and of
 * a call offer are readable by the two founders and Volta staff only. They exist only in
 * `HelpText` and `CallOfferContent`, which appear in three places: what the helper is shown, what
 * the asker is shown, and `HelpInFull`, which is for the staff role alone. The view for a
 * co-founder (`HelpFact`), the facts for the weekly email and for the coaches' dashboard, and
 * every count have no field that could hold them.
 */

import type { BlockerAuthor, TopicRef } from '@/features/board';
import type { ContactDetails, UpdateContactDetailsInput } from '@/features/settings';

/**
 * The four answers to "Did you and … talk?", in the order they are shown (spec 04 C23). The
 * closed set is declared once, here: the Zod schema, the row mapper and the buttons all read it,
 * and the database's check on `call_offers.did_talk_answer` allows the same four words.
 */
export const DID_TALK_ANSWERS = ['yes_it_helped', 'yes', 'not_yet', 'did_not_happen'] as const;

/** The asker's answer to "Did you and … talk?". The words in `call_offers.did_talk_answer`. */
export type DidTalkAnswer = (typeof DID_TALK_ANSWERS)[number];

/** A founder as shown beside a reply or an offer: "Mei Tanaka, Lumen Health" (spec 04 M13). */
export interface FounderIdentity {
  readonly personId: string;
  readonly fullName: string;
  readonly companyName: string;
}

/**
 * A reply's text or a call offer's optional line, as the helper, the asker or Volta staff are
 * shown it. Stored as plain text: nothing is encrypted and there is no key (G3; Laura 20 Nov,
 * L2).
 *
 * `deleted`: the clean-up removed it 30 days after the blocker closed (spec 08 P2). `missing`:
 * the reply is on record with no words although none were deleted. The reply and its words are
 * saved in one transaction, so this should not happen; the screen says so in one plain line and
 * the row's id is logged.
 */
export type HelpText =
  | { readonly kind: 'available'; readonly text: string }
  | { readonly kind: 'deleted'; readonly deletedAt: Date }
  | { readonly kind: 'missing' };

/** The two numbers behind the "deleted" wording (spec 08 (b); G5). */
export interface HelpTextRetention {
  /** Days after its blocker closes that a reply's text is kept: 30 (spec 08 P2). */
  readonly keptDaysAfterClose: number;
  /** Days after that within which backup copies are gone: `ctx.config.backupRetentionDays`. */
  readonly backupRetentionDays: number;
}

// ---------------------------------------------------------------------------------------------
// The helper's side: /network/board/[blockerId]
// ---------------------------------------------------------------------------------------------

/** Someone else's shared blocker, as the helper reads it before replying (spec 04 U3-H). */
export interface SharedBlockerDetail {
  readonly blockerId: string;
  readonly headline: string;
  /** The wording as posted. Never the founder's original text (privacy rule 2). */
  readonly wording: string;
  readonly wouldHelp: string | null;
  readonly topic: TopicRef;
  readonly author: BlockerAuthor;
  /** The day (UTC) it was shared, as `YYYY-MM-DD` (G16). */
  readonly sharedOn: string;
  /** False once it has closed. Only a founder who helped on it can still open it then (B13). */
  readonly isOpen: boolean;
}

/** A day of the week, as a time offered on it is written: "Mondays, 2:00–3:30 pm". */
export type Weekday =
  'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';

/**
 * One time a helper offers, as the call-offer form sends it (G8; the owner's change of 27 Nov:
 * times are picked, not typed). Either a date or a day of the week, with a span of time on it.
 *
 * - `date`: `YYYY-MM-DD`, a real calendar day from today to 60 days after it (Atlantic time).
 * - `from`, `to`: `HH:MM` on the half hour, from 07:00 to 21:00, with `from` before `to`.
 *
 * The server checks all of it (`input-rules.ts`), then saves each time as its label (`Tue 1 Dec,
 * 10:00–11:00 am`, `Mondays, 2:00–3:30 pm`: `offered-times.ts`). The label is what everyone is
 * shown: no time zone is added (G8).
 */
export type OfferedTime =
  | {
      readonly kind: 'date';
      readonly date: string;
      readonly from: string;
      readonly to: string;
    }
  | {
      readonly kind: 'weekday';
      readonly weekday: Weekday;
      readonly from: string;
      readonly to: string;
    };

/**
 * How a call is booked (G8; the owner's change of 27 Nov): the helper's booking link, the times
 * they offered, or both.
 *
 * A record rather than a union because the two parts are independent, and every screen shows
 * each part that is there ("Book a time" for the link, a button per time). At least one of the
 * two is always present: the service refuses an offer with neither, and the database's
 * `call_offer_details_has_a_way_to_book` refuses it too.
 */
export interface CallBooking {
  /** The booking link for this offer, or null when it has none. */
  readonly bookingUrl: string | null;
  /** The offered times as saved labels, in the helper's order. Empty when there are none. */
  readonly times: readonly string[];
}

/**
 * What a call offer says, while it is kept (G7).
 *
 * `videoUrl` and `note` are no longer asked for (the owner's change of 27 Nov): a new offer
 * carries neither. They are still shown when an offer made before the change has them.
 *
 * `deleted`: the clean-up removed the details 30 days after the blocker closed (spec 08 P2).
 * `missing`: the offer is on record with no details although none were deleted. The offer and
 * its details are saved in one transaction, so this should not happen; as for a reply with no
 * words (`HelpText`), the screen says so in one plain line and the offer's id is logged.
 */
export type CallOfferContent =
  | {
      readonly kind: 'available';
      readonly booking: CallBooking;
      /** How to talk: the helper's video link, or null. Never a phone number (G17). */
      readonly videoUrl: string | null;
      /** The optional line. Null when the helper left it empty. */
      readonly note: HelpText | null;
    }
  | { readonly kind: 'deleted'; readonly deletedAt: Date }
  | { readonly kind: 'missing' };

/** The helper's own reply on a blocker, as they see it again (G2). */
export interface SentReply {
  readonly replyId: string;
  readonly sentAt: Date;
  readonly text: HelpText;
  /** When the asker tapped "This helped": the thank-you (spec 04 M15). Null until then. */
  readonly helpedAt: Date | null;
  /** When the asker tapped "Talk more". Null until then. */
  readonly talkMoreAt: Date | null;
}

/** The helper's own call offer on a blocker, as they see it again. */
export interface SentCallOffer {
  readonly offerId: string;
  readonly sentAt: Date;
  readonly content: CallOfferContent;
  /** When the asker tapped to book. Null until then. */
  readonly bookingTappedAt: Date | null;
  /** True once the asker answered "Yes, it helped": the thank-you (spec 04 C25). */
  readonly wasThanked: boolean;
}

/**
 * Who asked, once the helper may know (G13): after the asker tapped "Talk more" or tapped to
 * book. Before that, and for anyone else, there is no such value.
 */
export interface RevealedAsker {
  readonly fullName: string;
  readonly companyName: string;
  readonly revealedAt: Date;
}

/** Everything the helper's page shows. */
export interface HelpPageView {
  readonly blocker: SharedBlockerDetail;
  /** "How they can reach you": the helper's own name and company (spec 04 M4). */
  readonly me: FounderIdentity;
  /** The helper's contact details from Settings, to fill both forms in (spec 04 M4, C3, C4). */
  readonly contact: ContactDetails;
  /** G14: whether a Slack button can be shown at all (`ctx.config.slackTeamId` is set). */
  readonly isSlackLinkAvailable: boolean;
  /** The reply already sent, or null. With one, the reply form is not shown again (G1). */
  readonly myReply: SentReply | null;
  /** The call offer already sent, or null. With one, the offer form is not shown again (G1). */
  readonly myCallOffer: SentCallOffer | null;
  /** G13. Null until the asker has tapped "Talk more" or tapped to book. */
  readonly revealedAsker: RevealedAsker | null;
  readonly retention: HelpTextRetention;
  /**
   * Today in Atlantic time, as `YYYY-MM-DD`, from `ctx.clock.now()`: the first day the
   * call-offer form's calendar offers. Never the browser's own date, which can differ from the
   * app's clock.
   */
  readonly today: string;
}

/** Input of `getHelpPage`. */
export interface GetHelpPageInput {
  readonly blockerId: string;
}

// ---------------------------------------------------------------------------------------------
// The helper's own list: /network/help-given (Preksha, 30 Nov; G19)
// ---------------------------------------------------------------------------------------------

/**
 * Where one reply or call offer a founder sent stands, as the "Help you've given" list says it
 * (G19):
 * - `helped`: the founder who asked tapped "This helped" on the reply, answered "Yes, it helped"
 *   about the call, or named this helper under "Who helped?" when the blocker closed (F11);
 * - `still_open`: none of that, and the blocker is still open;
 * - `closed`: none of that, and the blocker has a final status or was taken down.
 */
export type HelpGivenOutcome = 'helped' | 'still_open' | 'closed';

/**
 * The blocker a founder sent help on, as it was shared (privacy rule 2). Read from
 * `network.shared_blockers`: there is no field for the founder's original text, and `author` is
 * named only for a blocker shared with a name.
 */
export interface HelpGivenBlocker {
  readonly blockerId: string;
  readonly headline: string;
  readonly topic: TopicRef;
  readonly author: BlockerAuthor;
  /** False once it has a final status or was taken down: its page is no longer linked. */
  readonly isOpen: boolean;
}

/**
 * One reply or one call offer the signed-in founder sent, with what it said while that is kept
 * (G2, G7) and where it stands. Never a co-founder's, never another helper's (privacy rule 4).
 */
export type HelpGivenEntry =
  | {
      readonly kind: 'reply';
      readonly id: string;
      readonly blocker: HelpGivenBlocker;
      readonly sentAt: Date;
      readonly text: HelpText;
      readonly outcome: HelpGivenOutcome;
    }
  | {
      readonly kind: 'call_offer';
      readonly id: string;
      readonly blocker: HelpGivenBlocker;
      readonly sentAt: Date;
      readonly content: CallOfferContent;
      readonly outcome: HelpGivenOutcome;
    };

/** Everything the "Help you've given" page shows. */
export interface HelpGivenView {
  /** Newest first. Empty for a founder who has sent nothing. */
  readonly entries: readonly HelpGivenEntry[];
  /** `ctx.clock.now()`: what "Sent 2 days ago" is counted from. */
  readonly now: Date;
}

/**
 * Which of their contact details a helper shares with ONE reply or ONE call offer (the owner's
 * change of 11 Dec: "You can fill in your email or Slack ID, both, or even none").
 *
 * Worked out from the two boxes under "How they can reach you" when the helper presses send: a
 * box left empty is a detail not shared on this answer. It says nothing about Settings, which
 * keep holding the details. Saved with the answer (`shares_email`, `shares_slack`) and never
 * changed afterwards; the founder who asked is given only what it allows
 * (`network.helper_contact`).
 */
export interface ContactShare {
  /** True to share the helper's email address. */
  readonly email: boolean;
  /**
   * True to share the helper's Slack member ID. Saved as true only when a member ID is really
   * held and Volta's Slack workspace ID is set (G14): without both there is no Slack button.
   */
  readonly slackMemberId: boolean;
}

/**
 * What a helper may change in their Settings from a reply or a call-offer form (spec 04 M6): the
 * two details behind "Change" under "How they can reach you", and no other.
 *
 * Narrower than `settings.UpdateContactDetailsInput` on purpose: the forms have no box for the
 * Settings booking link or video link, so sending help has no way to change either. The booking
 * link typed on the call-offer form is `OfferCallInput.bookingUrl`, for that offer alone.
 */
export type HelpContactChange = Pick<UpdateContactDetailsInput, 'email' | 'slackMemberId'>;

/** Input of `sendReply`. */
export interface SendReplyInput {
  /** Made in the page with `crypto.randomUUID()`, so a second press makes no copy (spec 08 S9). */
  readonly replyId: string;
  readonly blockerId: string;
  /** 1 to 600 characters after trimming (B8). */
  readonly text: string;
  /**
   * What the helper changed under "How they can reach you", or null for no change (M6). Since 11
   * Dec an emptied box is never a change: it is a detail not shared (`share`).
   */
  readonly contact: HelpContactChange | null;
  /** What this reply shares. A reply may share nothing: then it has no "Talk more". */
  readonly share: ContactShare;
}

/** Input of `offerCall`. */
export interface OfferCallInput {
  /** Made in the page with `crypto.randomUUID()` (spec 08 S9). */
  readonly offerId: string;
  readonly blockerId: string;
  /** The booking link for THIS offer as typed, or null or blank for none. */
  readonly bookingUrl: string | null;
  /**
   * Up to three picked times (G8). A booking link, at least one time, or both (the owner's
   * change of 27 Nov). No video link and no optional line are taken any more.
   */
  readonly times: readonly OfferedTime[];
  /** What the helper changed under "How they can reach you", or null for no change. */
  readonly contact: HelpContactChange | null;
  /**
   * What this offer shares. An offer with times must share at least one of the two, because the
   * asker confirms a time by message (`call_times_need_contact`); an offer with only a booking
   * link may share nothing.
   */
  readonly share: ContactShare;
}

/** What sending help gives back. */
export interface HelpSent {
  /** The reply's or the offer's id. */
  readonly id: string;
  /** False when that id was already saved (a second press): nothing was written again. */
  readonly wasNew: boolean;
}

// ---------------------------------------------------------------------------------------------
// The asker's side: the panel on /network/blockers/[blockerId]
// ---------------------------------------------------------------------------------------------

/**
 * How to carry on outside the OS (spec 07 A2; spec 04 M16, C13 to C15). Everything is shown as
 * plain text with its own "Copy", whatever buttons are also shown (spec 07 A2.2).
 *
 * It holds only what the helper shared (the owner's change of 11 Dec): an email address, a Slack
 * link, or both. Never neither: a hand-off with no way to reach the helper is not built
 * (`buildHandOff` gives null), and the screen says "… did not share contact details." instead.
 */
export interface HandOff {
  readonly helper: FounderIdentity;
  /**
   * For the email button, "Email Mei". The Slack button carries no name: its label is "Message
   * on Slack" (spec 07 table (b), the hand-off panel agreed 20 Nov, over spec 04 M16's "Message
   * Mei on Slack" of 19 Nov: CONTRACTS, position 29).
   */
  readonly helperFirstName: string;
  /** The helper's address, as plain text. Null when the helper did not share it. */
  readonly emailAddress: string | null;
  /** The ready-written message (G11; spec 04 copied message). */
  readonly message: string;
  /**
   * `mailto:` with the subject and the message filled in (spec 07 A2.6). Null exactly when
   * `emailAddress` is: then no "Email …" button is shown.
   */
  readonly mailtoUrl: string | null;
  /**
   * `slack://user?team=…&id=…`, built from IDs only (spec 07 A2.4). Null when the helper did not
   * share a member ID, we hold none, or no workspace ID is set: then no Slack button is shown
   * (spec 07 A2.3). The button copies `message` and opens this link in the same tap (spec 07
   * A2.5).
   */
  readonly slackUrl: string | null;
}

/**
 * Whether the asker has tapped "Talk more" on a reply, and what it opened.
 *
 * `no_contact` (the owner's change of 11 Dec): there is no way to reach the helper through this
 * reply. Either the helper shared nothing with it, which the page knows before any tap, so it
 * shows no "Talk more" button; or "Talk more" was tapped and what was shared can no longer be
 * used (the helper has since removed their Slack member ID). Either way the screen says "… did
 * not share contact details." and nothing throws.
 */
export type TalkMore =
  | { readonly kind: 'not_tapped' }
  | { readonly kind: 'no_contact' }
  | { readonly kind: 'tapped'; readonly tappedAt: Date; readonly handOff: HandOff };

/** A reply as the asker reads it (spec 04 U3-A). */
export interface ReceivedReply {
  readonly replyId: string;
  readonly helper: FounderIdentity;
  readonly sentAt: Date;
  readonly text: HelpText;
  /** When the asker tapped "This helped". Null until then. */
  readonly helpedAt: Date | null;
  readonly talkMore: TalkMore;
}

/** One offered time on a call offer, with the message its button copies (spec 04 C12, C13). */
export interface TypedTimeOption {
  /** The time's label exactly as saved, such as "Tue 1 Dec, 10:00–11:00 am" (G8). */
  readonly label: string;
  /** "Hi Mei, [time] works for me. [asker], [company]." and where to send it. */
  readonly handOff: HandOff;
}

/**
 * The offered times as the asker takes them up.
 *
 * - `reachable`: a button per time, and "None of these work". Each opens a ready-written message
 *   to the helper, by what they shared.
 * - `no_contact` (the owner's change of 11 Dec): the times, and no way to send the message that
 *   confirms one. `offerCall` refuses an offer with times that shares nothing, so this is an
 *   offer whose helper has since removed the one detail they shared (their Slack member ID). The
 *   times are shown as text with "… did not share contact details."; nothing throws.
 */
export type OfferedTimesForAsker =
  | {
      readonly kind: 'reachable';
      /** One to three, in the helper's order. */
      readonly options: readonly TypedTimeOption[];
      /** "None of these work": the same message without a time. Not a booking tap (G9). */
      readonly noneOfTheseWork: HandOff;
    }
  | {
      readonly kind: 'no_contact';
      /** The times' labels exactly as saved, in the helper's order (G8). */
      readonly labels: readonly string[];
    };

/**
 * How the asker takes a call offer up: the parts of `CallBooking`, ready to tap. At least one of
 * the two is present; with both, both are shown (the owner's change of 27 Nov).
 */
export interface CallBookingForAsker {
  /** "Book a time" opens the helper's own booking tool (spec 04 C11). Null without a link. */
  readonly bookingUrl: string | null;
  /** The time buttons (spec 04 C12 to C15). Null when the offer has no times. */
  readonly times: OfferedTimesForAsker | null;
}

/**
 * What a call offer says to the asker, while it is kept. `deleted` and `missing` as in
 * `CallOfferContent`.
 */
export type ReceivedCallOfferContent =
  | {
      readonly kind: 'available';
      readonly booking: CallBookingForAsker;
      readonly videoUrl: string | null;
      readonly note: HelpText | null;
    }
  | { readonly kind: 'deleted'; readonly deletedAt: Date }
  | { readonly kind: 'missing' };

/** A call offer as the asker reads it (spec 04 U4-A). */
export interface ReceivedCallOffer {
  readonly offerId: string;
  readonly helper: FounderIdentity;
  readonly sentAt: Date;
  readonly content: ReceivedCallOfferContent;
  /** When the asker tapped "Book a time" or an offered time. Null until then. */
  readonly bookingTappedAt: Date | null;
  /** The answer to "Did you and … talk?", or null. Asked only after a booking tap (G9, G10). */
  readonly didTalkAnswer: DidTalkAnswer | null;
}

/**
 * The fact that a founder replied or offered a call, with none of the words. What a co-founder
 * of the asker is shown (G15), and what "Who helped?" picks from (F11).
 */
export interface HelpFact {
  /** The reply's or the offer's id. */
  readonly id: string;
  readonly helper: FounderIdentity;
  readonly sentAt: Date;
}

/**
 * The replies and call offers on one of the viewer's company's open blockers.
 *
 * Two shapes, by who is looking (G15): the asker gets the words and the buttons; a co-founder
 * gets the facts only and no button.
 */
export type RepliesAndOffersView =
  | {
      readonly viewer: 'asker';
      readonly blockerId: string;
      /**
       * The asker's own blocker's headline, from `network.blockers`. The panel needs it to build
       * the `DidYouTalkQuestion` it hands `DidYouTalkPrompt` under a call offer.
       */
      readonly headline: string;
      readonly replies: readonly ReceivedReply[];
      readonly callOffers: readonly ReceivedCallOffer[];
      readonly retention: HelpTextRetention;
    }
  | {
      readonly viewer: 'co_founder';
      readonly blockerId: string;
      readonly replies: readonly HelpFact[];
      readonly callOffers: readonly HelpFact[];
    };

/** Input of `getRepliesAndOffers`. */
export interface GetRepliesAndOffersInput {
  readonly blockerId: string;
}

/** Input of `markReplyHelped` and `tapTalkMore`. */
export interface ReplyTapInput {
  readonly replyId: string;
}

/** Input of `recordBookingTap`. */
export interface CallOfferTapInput {
  readonly offerId: string;
}

/** What `markReplyHelped` and `recordBookingTap` give back. */
export interface TapRecorded {
  /** When the tap was first made. A second tap keeps the first time. */
  readonly tappedAt: Date;
}

/** "Did you and … talk?" about one call offer, as the asker is asked it (spec 04 C21 to C23). */
export interface DidYouTalkQuestion {
  readonly offerId: string;
  readonly blockerId: string;
  /** The asker's own blocker's headline. */
  readonly headline: string;
  readonly helperFirstName: string;
  /** `not_yet` when they answered that before; null when never answered. */
  readonly currentAnswer: 'not_yet' | null;
}

/** Input of `answerDidYouTalk`. */
export interface AnswerDidYouTalkInput {
  readonly offerId: string;
  readonly answer: DidTalkAnswer;
}

/** Input of `findDidYouTalkForLink`: what a verified "Did you and … talk?" link names. */
export interface DidYouTalkLinkInput {
  readonly offerId: string;
  /** The asker the link was made for. The offer must be on a blocker they posted. */
  readonly askerId: string;
}

/** Input of `answerDidYouTalkFromLink`. */
export interface AnswerDidYouTalkFromLinkInput extends DidYouTalkLinkInput {
  readonly answer: DidTalkAnswer;
}

/** What the "Did you and … talk?" Confirm page needs before anything is pressed. */
export interface DidYouTalkLinkState {
  readonly offerId: string;
  /** The email already showed the helper's first name, so the page may (spec 07 A1.10). */
  readonly helperFirstName: string;
  readonly currentAnswer: DidTalkAnswer | null;
  /** False once the blocker has closed: the link no longer acts (H3). */
  readonly canStillAnswer: boolean;
}

// ---------------------------------------------------------------------------------------------
// Volta staff's side: the blocker's page of the staff dashboard (Laura 20 Nov, L2)
// ---------------------------------------------------------------------------------------------

/** A reply as Volta staff read it: the facts and the words. Read-only: staff make no tap. */
export interface ReplyInFull {
  readonly replyId: string;
  readonly helper: FounderIdentity;
  readonly sentAt: Date;
  readonly text: HelpText;
  /** When the asker tapped "This helped". Null until then. */
  readonly helpedAt: Date | null;
  /** When the asker tapped "Talk more". Null until then. */
  readonly talkMoreAt: Date | null;
}

/** A call offer as Volta staff read it: the facts and what the offer says. Read-only. */
export interface CallOfferInFull {
  readonly offerId: string;
  readonly helper: FounderIdentity;
  readonly sentAt: Date;
  readonly content: CallOfferContent;
  /** When the asker tapped to book. Null until then. */
  readonly bookingTappedAt: Date | null;
  /** The asker's answer to "Did you and … talk?", or null. All Volta learns of the call itself. */
  readonly didTalkAnswer: DidTalkAnswer | null;
}

/**
 * Every reply and call offer on one blocker, with their words: what `getHelpInFullForStaff`
 * gives the staff feature, for a person with the STAFF role only. A coach never gets this type
 * (their dashboard is built from facts), and no founder does.
 */
export interface HelpInFull {
  readonly blockerId: string;
  /** Oldest first. */
  readonly replies: readonly ReplyInFull[];
  /** Oldest first. */
  readonly callOffers: readonly CallOfferInFull[];
  /** The two numbers of the "deleted" wording (G5). */
  readonly retention: HelpTextRetention;
}

/** Input of `getHelpInFullForStaff`. */
export interface GetHelpInFullInput {
  readonly blockerId: string;
}

// ---------------------------------------------------------------------------------------------
// For the blockers feature, the weekly email and the jobs: facts and counts, never words
// ---------------------------------------------------------------------------------------------

/** Input of `summariseHelpOnBlockers`. */
export interface HelpOnBlockersInput {
  readonly blockerIds: readonly string[];
}

/** What a company's founders may know about the help on one of their blockers (B14, G15). */
export interface BlockerHelpSummary {
  readonly blockerId: string;
  readonly replies: readonly HelpFact[];
  readonly callOffers: readonly HelpFact[];
}

/** Input of `collectHelpDigestFacts`. */
export interface HelpDigestFactsInput {
  /**
   * Facts older than this are left out. The digest passes 35 days before now, then keeps for
   * each founder only what happened after their last weekly email.
   */
  readonly since: Date;
}

/** A reply or a call offer received on an open blocker (part 1 of the weekly email). */
export interface HelpReceivedFact {
  readonly kind: 'reply' | 'call_offer';
  readonly id: string;
  readonly blockerId: string;
  /** The founder who posted the blocker: the only person told (G15). */
  readonly askerId: string;
  readonly helperId: string;
  readonly sentAt: Date;
}

/** A thank-you for a helper (part 3): "This helped" on a reply, or "Yes, it helped" on a call. */
export interface HelpThanksFact {
  readonly kind: 'reply_helped' | 'call_helped';
  readonly helperId: string;
  readonly blockerId: string;
  readonly thankedAt: Date;
}

/** A "Did you and … talk?" question that is due in the asker's next email (G10). */
export interface DidYouTalkDueFact {
  readonly offerId: string;
  readonly blockerId: string;
  readonly askerId: string;
  readonly helperId: string;
  readonly bookingTappedAt: Date;
}

/** An asker who became known to a helper, to tell the helper in their next email (G13). */
export interface AskerRevealedFact {
  readonly helperId: string;
  readonly blockerId: string;
  readonly askerId: string;
  readonly revealedAt: Date;
}

/** Everything the weekly email needs from this feature. Ids and instants only (privacy rule 4). */
export interface HelpDigestFacts {
  readonly received: readonly HelpReceivedFact[];
  readonly thanks: readonly HelpThanksFact[];
  readonly didYouTalkDue: readonly DidYouTalkDueFact[];
  readonly askersRevealed: readonly AskerRevealedFact[];
}

/** Input of `recordDidYouTalkAsked`. */
export interface DidYouTalkAskedInput {
  /** The offers whose question went out in an email that was handed over. */
  readonly offerIds: readonly string[];
}

/** What the daily clean-up deleted. Numbers only (privacy rule 6). */
export interface HelpTextCleanupCounts {
  readonly replyTextsDeleted: number;
  readonly callOfferDetailsDeleted: number;
}
