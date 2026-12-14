/**
 * Every on-screen string of the Founders Circle's section of the Settings page (F8, F13;
 * connection C9), and the messages its services return.
 *
 * No spec gives this section's wording: spec 01 E-3 and spec 03 R4 say what Settings must hold,
 * not what it says. So only three strings below are the drafts' own: the feature's name, the
 * third tab's name (F5) and the heading of the ask in the weekly email (spec 03 B1). Everything
 * else is plain wording of ours, listed under "Wording not in the drafts", and written from the
 * rule each line describes.
 *
 * No logic here, and nothing server-only: the section's Client Components import this file.
 */

import { MAX_ASKS_PER_HELPER_PER_MONTH, MAX_WEB_LINK_LENGTH } from '@/lib/limits';

import type { ContactDetailsReason } from './contact-fields';
import type { DigestSwitchName } from './types';

/** What one switch says: its label, and an optional line on what switching it off does. */
export interface SwitchCopy {
  readonly label: string;
  readonly hint?: string;
}

// Verbatim from the drafts.

/** The feature's name (spec 01 b.1, page title). */
const FEATURE_NAME = 'Founders Circle';
/** The third tab's name (F5; spec 01 b.1). */
const DIRECTORY_NAME = 'Founder directory';
/** The heading of the ask in the weekly email (spec 03 B1): the asks part is named after it. */
const ASK_HEADING = "A founder is stuck on something you've been through";

// Wording not in the drafts
//
// The switches follow spec 01 E-2 and E-3 (the four parts, and one switch for the whole email);
// the contact fields follow spec 04 M4 to M6, C3, C4 and ASSUMPTIONS G12, G17, G18, and say who
// reads them as G7 and G15 now have it (Laura 20 Nov, L2: Volta's team reads a call offer); the
// directory lines follow F6 and spec 01 P-10 (Laura 20 Nov, L4: name and company, starting from
// Volta's consent list; "what the company does" only while the one setting is on, with a line
// of its own); "What you've been through" follows spec 03 R4 and F3.

const SWITCH_COPY: Readonly<Record<DigestSwitchName, SwitchCopy>> = {
  digest: {
    label: 'Send me the weekly email',
    hint: "Off stops the whole email. You also won't be asked to help other founders.",
  },
  replies_part: {
    label: 'Replies and call offers on your blockers',
    hint: 'Also asks whether you talked, after you take up a call offer.',
  },
  asks_part: {
    label: ASK_HEADING,
    // E2: the cap per helper is one setting, so the line follows it.
    hint: `At most ${MAX_ASKS_PER_HELPER_PER_MONTH} a month. Off also means you won't be asked to help.`,
  },
  thanks_part: {
    label: 'A thank-you when your reply or call helped',
    // G13: the weekly email tells a helper in this same part that the founder they helped wants
    // to talk, so the switch says that it stops that line too.
    hint: 'Also tells you when a founder you helped wants to talk.',
  },
  status_part: { label: 'Your blockers still waiting for a status' },
};

const WEB_LINK_RULE = `It must start with https:// or http://, have no spaces, and be ${MAX_WEB_LINK_LENGTH} characters or fewer.`;

const CONTACT_ERROR_COPY: Readonly<Record<ContactDetailsReason, string>> = {
  email_invalid:
    "Enter an email address a founder can reach you at, like name@example.com. It can't be left empty.",
  slack_member_id_invalid:
    'A Slack member ID starts with U or W, then capital letters and digits, like U1H63D8SZ. It is not your Slack name.',
  booking_url_invalid: `Check your booking link. ${WEB_LINK_RULE}`,
  video_url_invalid: `Check your video link. ${WEB_LINK_RULE}`,
};

/** The section's wording, grouped as the section is laid out. */
export const settingsCopy = {
  title: FEATURE_NAME,

  weeklyEmail: {
    heading: 'Weekly email',
    lead: 'At most one email a week, and only when there is something to tell you. Switch off any part of it, or the whole email.',
    partsLabel: "What's in the email",
    switches: SWITCH_COPY,
    wholeEmailOffNote:
      'The weekly email is off. Your choices below are kept for when you switch it back on.',
  },

  contact: {
    heading: 'How a founder you helped can reach you',
    // G7, G15 (Laura 20 Nov, L2): Volta staff read what a call offer says, and a call offer
    // carries the booking link and the video link. The email address and the Slack member ID
    // reach the founder who asked and nobody else.
    lead: `A founder sees these only after you offer them a call, or after they tap "Talk more" on your reply. Volta's team can read a call offer, your booking and video links included.`,
    optionalMark: '(optional)',
    email: {
      label: 'Email',
      hint: 'Filled in from your Founder OS profile. You can change it here.',
    },
    slackMemberId: {
      label: 'Slack member ID',
      hint: 'In Slack, open your profile, choose More, then "Copy member ID". It looks like U1H63D8SZ.',
      linkNotAvailableNote:
        "Volta's Slack isn't connected here yet, so founders won't see a Slack button for now. Email still works.",
    },
    bookingUrl: {
      label: 'Booking link',
      hint: 'Added to a call offer for you, so the founder can pick a time. Starts with https://',
    },
    videoUrl: {
      label: 'Video link',
      hint: 'Your usual video call link, shown on a call offer as how to talk. Starts with https://',
    },
    save: 'Save',
    saving: 'Saving…',
    errors: CONTACT_ERROR_COPY,
  },

  directory: {
    heading: DIRECTORY_NAME,
    switch: {
      label: `List me in the ${DIRECTORY_NAME}`,
      // Spec 01 P-10 (Laura 20 Nov, L4) showed name and company. Since 30 Nov (Preksha) the
      // directory also shows the founder's photo and the company's card, each only when given.
      hint: 'Shows other founders in the network your name, your photo if you added one, and your company with what it chose to show.',
    },
    /**
     * Shown while the switch is on although the founder never used it: Volta's consent list
     * (connection C11) put them in the directory, and the line says so (F6).
     */
    listedByConsentListNote:
      "It's on because you said yes on Volta's consent form. You can switch it off here.",
  },

  beenThere: {
    heading: "What you've been through",
    lead: 'These topics decide which blockers are shown to you first, and when you are asked to help. Remove any that no longer fit.',
  },

  /** Shown beside a switch or the Save button once a change is saved. */
  saved: 'Saved.',
  /** A save whose request never reached the server, for example with no connection. */
  saveFailed: "That didn't save. Please try again.",
  /** An argument that is not shaped as the service expects. Same sentence as `action()` uses. */
  invalidInput: 'Some of what was sent could not be used. Please check it and try again.',
} as const;
