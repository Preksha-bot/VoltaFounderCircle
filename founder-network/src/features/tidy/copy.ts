/**
 * Every string of the tidy step that can reach a screen (F2; spec 02 B3; ASSUMPTIONS C7, C8).
 *
 * The tidy feature has no screen of its own: the preview card is the blockers feature's. What
 * is here travels to that card as data (`TidiedBlocker.tookOut`, `TidiedBlocker.headline`) or as
 * the message of a refused new-topic offer.
 */

/** The kinds of detail our own server takes out of a blocker (layer 1; spec 05 A3.1). */
export type TakenOutKind =
  'own_name' | 'teammate_name' | 'company_name' | 'email' | 'phone' | 'link';

/**
 * C7: how each kind of detail our server replaced is named in "We took out: ...". Always the
 * kind of thing, never the value that was removed.
 */
export const TOOK_OUT_WORDS: Readonly<Record<TakenOutKind, string>> = {
  // Spec 02 B3, row 5: "We took out: your company name, a customer's name."
  company_name: 'your company name',
  // Wording not in the drafts: the drafts give only "your company name" and "a customer's name".
  own_name: 'your name',
  teammate_name: "a teammate's name",
  email: 'an email address',
  phone: 'a phone number',
  link: 'a link',
};

// Wording not in the drafts
/**
 * C8: the headline of a fallback card whose text has nothing to cut a headline from (a box
 * holding only punctuation). The founder can edit it on the card.
 */
export const HEADLINE_WHEN_NONE_CAN_BE_CUT = 'New blocker';

/**
 * Wording not in the drafts (30 Nov): a topic or subtopic a founder typed is shown to every
 * founder, so it may not name a person or a company, or hold a contact detail.
 */
export const TYPED_TOPIC_MESSAGES = {
  identifies:
    'Leave names, email addresses, phone numbers and links out of a topic or subtopic: every founder sees it.',
} as const;

// Wording not in the drafts
/**
 * The messages of `readNewTopicOffer`'s two refusals, safe to show as they are.
 *
 * Laura 20 Nov, L1: the cards are made when the founder presses "Next" on the form, and
 * "Submit" under the cards is the last button. So a founder whose offer is too old goes "Back"
 * and presses "Next" for fresh cards; pressing "Submit" again would send the same old offer.
 */
export const NEW_TOPIC_OFFER_MESSAGES = {
  invalid: 'That new topic can no longer be used. Pick a topic from the list.',
  expired:
    'That new topic was suggested too long ago. Pick a topic from the list, or go back and press Next again.',
} as const;
