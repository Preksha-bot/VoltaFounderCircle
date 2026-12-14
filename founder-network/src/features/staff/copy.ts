/**
 * Every string of Volta's side: the dashboard at `/staff/dashboard` with its "New topics" and
 * "Subtopic pile" sections and pilot list, a blocker's page at `/staff/blockers/<blockerId>`, the
 * daily flag email, the weekly summary email (I7; 11 Dec), and the messages the staff services
 * return (F14; ASSUMPTIONS I1 to I3, I6, I7, D5, D6; Laura 20 Nov, L2, L5; Laura's main list, 30
 * Nov; the two searches, 11 Dec).
 *
 * The one-time launch-companies step (I3; 12 Dec) has no string here: it has no screen, and the
 * lines it prints are the command-line script's own (`scripts/switch-on-launch-companies.ts`).
 *
 * The drafts say what Volta must be able to read (spec 01 L-1, L-5) and give no screen for it,
 * so only the strings in the first block are the drafts' own. Everything else is plain wording
 * of ours, listed under "Wording not in the drafts" and written from the rule each line
 * describes.
 *
 * No logic here beyond putting a number or a name into a sentence, and nothing server-only: the
 * Client Components of the table's search, of the pilot list and of the "New topics" section
 * import this file.
 */

import type { BlockerStatus, FinalStatus, SharingChoice } from '@/features/blockers';
import type { DidTalkAnswer } from '@/features/help';
import type { StaffPickNotSentReason } from '@/features/matching';
import { pluralise } from '@/lib/format';
import { MAX_ASKS_PER_HELPER_PER_MONTH, MAX_ASKS_PER_HELPER_PER_WEEK } from '@/lib/limits';

import type { BlockerCategory } from './blocker-categories';

// Verbatim from the drafts.

/** The page's name (spec 09: the staff landing page of the earlier prototype). */
const PAGE_TITLE = 'Blockers and outcomes';

/** The three final statuses, as their buttons name them (spec 01 b.2). */
const FINAL_STATUS_LABELS: Readonly<Record<FinalStatus, string>> = {
  solved: 'Solved',
  solved_with_help: "Solved with a founder's help",
  no_longer_priority: 'No longer a priority',
};

/** The four answers to "Did you and … talk?", in the drafts' order (spec 04 C23). */
const DID_TALK_ANSWER_LABELS: Readonly<Record<DidTalkAnswer, string>> = {
  yes_it_helped: 'Yes, it helped',
  yes: 'Yes',
  not_yet: 'Not yet',
  did_not_happen: "It didn't happen",
};

/** The sharing choice kept with Volta, as the drafts name it (spec 01 b.3). */
const ONLY_VOLTA = 'Only Volta';

/** The optional line a founder writes when a blocker is solved (spec 01 b.2). */
const WHAT_HELPED = 'What helped?';

/** The after-call question, without a name (spec 01 b.3). */
const DID_YOU_TALK = 'Did you talk?';

/**
 * The deletion wording with its two dates (spec 08 table (b); G5). The second number is Matt's
 * to give: `ctx.config.backupRetentionDays`.
 */
function deletionWording(keptDaysAfterClose: number, backupRetentionDays: number): string {
  return `Deleted from the OS ${keptDaysAfterClose} days after this blocker closes. Backup copies are gone within ${backupRetentionDays} days after that.`;
}

// Wording not in the drafts
//
// The dashboard follows spec 01 L-1 (who asked, the topic, who helped, what helped, how long it
// took), L-3 (a view, not a gate) and L-5 (who, when, topic and status; no words on it). The
// flag email follows spec 07 A3.12 and D7, spec 02 A4.11 and ASSUMPTIONS I2. The pilot list
// follows spec 08 H5 and ASSUMPTIONS I3. A blocker's page follows ASSUMPTIONS G15 and I1 as
// changed by Laura on 20 Nov (L2: Volta staff read a reply and a call offer in full). The "New
// topics" and "Subtopic pile" sections follow ASSUMPTIONS D4 to D6 (L5: rename or merge) as
// changed on 30 Nov: what a founder or the AI step adds waits off Laura's main list until staff
// add it, and subtopics pile up to be reviewed when there is time (migration 0015).

const STATUS_LABELS: Readonly<Record<BlockerStatus, string>> = {
  open: 'Open',
  ...FINAL_STATUS_LABELS,
};

const SHARING_CHOICE_LABELS: Readonly<Record<SharingChoice, string>> = {
  volta_only: ONLY_VOLTA,
  without_name: 'Founders, without a name',
  with_name: 'Founders, with name and company',
};

/**
 * The categories the numbers count blockers by (I6), each under the one name it has on the page:
 * on its tile at the top, and in the "Show" list above the table. "All blockers" is the list's
 * first choice and has no tile.
 */
const BLOCKER_CATEGORY_LABELS: Readonly<Record<BlockerCategory, string>> = {
  all: 'All blockers',
  open: 'Open blockers',
  open_too_long: 'Open 30 days or more',
  open_without_help: 'Shared, no reply or call offer yet',
  closed: 'Closed blockers',
  ...FINAL_STATUS_LABELS,
};

function days(count: number): string {
  return `${count} ${pluralise(count, 'day', 'days')}`;
}

function blockers(count: number): string {
  return `${count} ${pluralise(count, 'blocker', 'blockers')}`;
}

/** The form two topic names are compared in: capitals and spacing ignored, as `TopicLabel` does. */
function comparable(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * A topic as the drafts write it: "Broad › Specific" (spec 02 B2). A topic a founder typed with
 * no subtopic of its own is its own subtopic (30 Nov), and is then named once.
 */
function topicLabel(broad: string, specific: string): string {
  return comparable(broad) === comparable(specific) ? broad : `${broad} › ${specific}`;
}

function founders(count: number): string {
  return `${count} ${pluralise(count, 'founder', 'founders')}`;
}

function subtopics(count: number): string {
  return `${count} new ${pluralise(count, 'subtopic is', 'subtopics are')}`;
}

/**
 * Why a weekly run could not ask the founder Volta staff named, in plain words (E14; Preksha,
 * 11 Dec). One sentence per reason the matching rule can give; each stands after "Not asked on
 * {date}." on the blocker's page. None names the founder: the line above it does. The two
 * numbers are the caps themselves (E2, E13).
 */
const NOT_SENT_REASONS: Readonly<Record<StaffPickNotSentReason, string>> = {
  blocker_not_asking:
    'The founder who posted this blocker is not on the pilot list, so nobody is asked about it.',
  not_a_founder: 'They are no longer a founder in the Founder OS.',
  same_company: "They are now part of this blocker's own company.",
  not_on_pilot_list: 'The Founders Circle is no longer switched on for them.',
  already_asked: 'They were already asked about this blocker.',
  asks_switched_off: 'They have switched off the weekly email, or the asks in it.',
  had_this_weeks_email: "That week's email had already gone to them.",
  monthly_cap_reached: `They had already been asked ${MAX_ASKS_PER_HELPER_PER_MONTH} times that month.`,
  weekly_cap_reached: `Their email for that week already had ${MAX_ASKS_PER_HELPER_PER_WEEK} asks in it.`,
};

/**
 * The wording of the dashboard, a blocker's page, the "New topics" section, the pilot list, the
 * flag email and the services' messages.
 */
export const staffCopy = {
  pageTitle: PAGE_TITLE,
  /**
   * The line under the title. L-3: the page is a view, not a gate. It does not say "this page
   * only shows": for the staff role it also carries the "New topics" forms and the pilot list.
   */
  pageLead: (asOf: string): string =>
    `Every blocker in the programme and what became of it, as of ${asOf}. Nothing a founder shares waits on this page.`,

  statusLabels: STATUS_LABELS,
  sharingChoiceLabels: SHARING_CHOICE_LABELS,
  didTalkAnswerLabels: DID_TALK_ANSWER_LABELS,
  /** A tile that counts blockers and its choice in the "Show" list share this name (I6). */
  categoryLabels: BLOCKER_CATEGORY_LABELS,

  totals: {
    heading: 'The numbers',
    openGroup: 'Open',
    closedGroup: 'Closed',
    helpGroup: 'Help between founders',
    timeGroup: 'How long it took',
    /** Under the "Open blockers" tile. A tile that counts blockers is named by `categoryLabels`. */
    openBlockersHint: (shared: number, onlyVolta: number): string =>
      `${shared} shared with founders, ${onlyVolta} ${ONLY_VOLTA}`,
    repliesSent: 'Replies sent',
    callOffersSent: 'Call offers sent',
    onBlockers: (count: number): string => `on ${blockers(count)}`,
    didTalkAnswers: `"${DID_YOU_TALK}" answers`,
    didTalkAnswer: (label: string, count: number): string => `${label}: ${count}`,
    /** Joins the four answers' counts into the one line under their total. */
    didTalkAnswerSeparator: ' · ',
    sharedAnswers: `Shared "${WHAT_HELPED}" answers`,
    medianDaysToFirstHelp: 'Median days to the first reply or call offer',
    medianDaysToClose: 'Median days to close',
    /** Shown in place of a median when there is nothing to take one of. */
    noMedian: 'None yet',
  },

  table: {
    heading: 'Every blocker',
    caption: 'Every blocker in the programme, open ones first, then newest first',
    empty: 'No blocker has been posted yet.',
    blocker: 'Blocker',
    /** Under the headline: who asked. */
    postedBy: (founder: string, company: string): string => `${founder}, ${company}`,
    topic: 'Topic',
    sharingChoice: 'Who sees it',
    status: 'Status',
    openTooLong: '30 days or more',
    posted: 'Posted',
    closed: (date: string): string => `Closed ${date}`,
    daysOpen: 'Days open',
    asksSent: 'Founders asked',
    help: 'Replies and call offers',
    noHelp: 'None',
    reply: (helper: string, date: string): string => `Reply from ${helper}, ${date}`,
    callOffer: (helper: string, date: string): string => `Call offer from ${helper}, ${date}`,
    helper: (founder: string, company: string): string => `${founder} (${company})`,
    replyHelped: 'This helped',
    replyTalkMore: 'Talk more',
    callBookingTapped: 'Tapped to book',
    didTalkAnswered: (answer: string): string => `${DID_YOU_TALK} ${answer}`,
    firstHelpAfter: (count: number): string => `First after ${days(count)}`,
    outcome: 'How it ended',
    stillOpen: 'Still open',
    /** I5: Volta staff gave the final status. The founder's own pages say the same. */
    closedByStaff: "Closed by Volta's team",
    helpedBy: (name: string): string => `Helped by ${name}`,
    whatHelped: WHAT_HELPED,
    whatHelpedShared: 'Shared with founders',
    whatHelpedNotShared: 'Not shared',
    noWhatHelped: 'No line written',
  },

  /**
   * The search above the table of blockers, for staff and coaches alike (I6; Preksha, 11 Dec).
   * It narrows the table as a category is picked or a word is typed: no button, no page load.
   */
  filters: {
    /** The list of categories. Its choices are `categoryLabels`, each with its number. */
    showLabel: 'Show',
    /** One choice of the list: "Open 30 days or more (2)". */
    categoryChoice: (label: string, count: number): string => `${label} (${count})`,
    /** The box: it reads the headline, the founder, the company, the topic and the subtopic. */
    searchLabel: 'Search blockers',
    /** Under the controls, announced as it changes, while nothing is narrowed: "15 blockers". */
    blockerCount: (count: number): string => blockers(count),
    /** The same line while the search narrows the table: "Showing 3 of 15 blockers". */
    blockersShown: (shown: number, total: number): string =>
      `Showing ${shown} of ${blockers(total)}`,
    /** What the table shows while it is narrowed, for a screen reader (the table's caption). */
    narrowedCaption: 'The blockers that match the search',
    noneFoundTitle: 'No blockers match',
    noneFoundText: 'Try other words, or show all blockers.',
    /** Puts the list back to "All blockers" and empties the box. */
    clear: 'Clear search',
  },

  /** A coach's read-only list of what waits off the main list (30 Nov). */
  addedTopics: {
    heading: 'Topics waiting for the list',
    lead: 'Topics and subtopics founders added with a blocker. Each is in use on that blocker already. Volta staff decide which join the main list.',
    empty: 'No topic is waiting.',
    addedOn: (date: string): string => `Waiting since ${date}`,
  },

  /** A blocker's own page, for the staff role only (L2). */
  blockerPage: {
    /** The browser tab's title: the same for every blocker, so no headline is kept in history. */
    metadataTitle: 'A blocker',
    back: 'Back to the dashboard',
    /**
     * L2, I1: who may read this page. I5, E14 (11 Dec): what staff can do from it. No word of the
     * blocker, a reply or a call offer can be changed here.
     */
    lead: 'What founders wrote to each other about this blocker, for Volta staff only. Coaches do not see this page. From here you can name a founder to ask, close the blocker or take it down.',
    factsHeading: 'The blocker',
    postedBy: 'Posted by',
    repliesHeading: 'Replies',
    noReplies: 'No reply has been sent on this blocker.',
    callOffersHeading: 'Call offers',
    noCallOffers: 'No call offer has been sent on this blocker.',
    /** Over one reply or call offer: who sent it and when. */
    sentBy: (founder: string, company: string, date: string): string =>
      `${founder} (${company}), ${date}`,
    bookingLink: 'Booking link',
    typedTimes: 'Times offered',
    /** Joins the offered times on one line, in the helper's order and exactly as saved (G8). */
    typedTimesSeparator: ' · ',
    /** Shown only for a call offer made before 27 Nov that has a video link or a note. */
    videoLink: 'Video link',
    note: 'Note',
    /** Words the 30-day clean-up removed (spec 08 P2), before the drafts' own deletion wording. */
    deletedOn: (date: string): string => `Deleted on ${date}.`,
    /** A reply on record with no words although none were deleted: it should not happen. */
    textMissing: 'The words of this message are missing.',
    deletion: deletionWording,
  },

  /**
   * The staff controls at the foot of a blocker's own page (I5; Preksha, 11 Dec): "Mark as
   * closed" for an open blocker and "Take down" for any, each behind a warning in the page. The
   * two warnings follow the founder's own take-down warning (`blockers`, B18).
   */
  blockerControls: {
    heading: 'Close or take down',
    /** The same card on a blocker that is already closed: only "Take down" is left. */
    headingClosed: 'Take down',
    /** The three final statuses sit under this. Picking one opens the warning; nothing is saved. */
    closeLegend: 'Mark as closed',
    closeHint: 'Pick how it ended. A warning comes before anything is saved.',
    closeWarningHeading: (status: string): string => `Close this blocker as "${status}"?`,
    closeWarningBody:
      "It leaves the help board, and the founder will see it under Past blockers as closed by Volta's team. This cannot be undone.",
    closeConfirm: 'Close blocker',
    closeKeep: 'Keep it open',
    closing: 'Closing…',
    /** Shown when the request did not come back; the blocker is still open. */
    closeFailed: 'Something went wrong and the blocker was not closed. Please try again.',
    takeDown: 'Take down',
    takeDownHint: 'Removes the blocker everywhere. A warning comes first.',
    takeDownWarningHeading: 'Take this blocker down?',
    takeDownWarningBody:
      "It is removed everywhere: the help board, the founder's own pages and this dashboard. Every reply and call offer on it is removed too. This cannot be undone.",
    takeDownConfirm: 'Take down',
    takeDownKeep: 'Keep it',
    takingDown: 'Taking it down…',
    /** Shown when the request did not come back; the blocker is still there. */
    takeDownFailed: 'Something went wrong and the blocker was not taken down. Please try again.',
  },

  /**
   * "Who to ask next" on a blocker's own page, for the staff role only (E14; Preksha, 11 Dec):
   * Volta staff name one founder to ask about the blocker in the next weekly email.
   */
  askNext: {
    heading: 'Who to ask next',
    /** What naming someone does. */
    lead: 'Name one founder to ask about this blocker. They will be asked about this blocker in the next weekly email, in place of the automatic match.',
    selectLabel: 'Founder to ask',
    pickFounder: 'Pick a founder',
    /** One choice of the list: "Sam Oduya, Tidewrack Labs". Sorted by company, then name. */
    founderChoice: (founder: string, company: string): string => `${founder}, ${company}`,
    submit: 'Ask in the next weekly email',
    submitting: 'Saving…',
    needsFounder: 'Pick a founder first.',
    /** Nobody outside the blocker's company has the Founders Circle yet. */
    noCandidates: 'There is no founder to name yet.',
    saved: 'Saved. They will be asked in the next weekly email.',
    unchanged: 'That founder is already named. Nothing changed.',
    /** The name that is waiting. */
    waiting: (founder: string, company: string): string =>
      `${founder} (${company}) will be asked in the next weekly email.`,
    namedBy: (staffMember: string, date: string): string => `Named by ${staffMember} on ${date}.`,
    whileWaiting:
      'Until then nobody else is asked about this blocker. Naming another founder replaces this name.',
    clear: 'Clear',
    clearing: 'Clearing…',
    /** Read to a screen reader with the button, so it says whose name it clears. */
    clearLabel: (founder: string): string => `Clear ${founder}`,
    cleared: 'Cleared. The automatic match is on again for this blocker.',
    clearUnchanged: 'No name was waiting. Nothing changed.',
    /** Why the last weekly email could not ask the named founder. */
    notSent: (date: string, reason: string): string => `Not asked on ${date}. ${reason}`,
    notSentKeeps:
      'The name keeps waiting for the next weekly email. Clear it, or name someone else, to change that.',
    /** Each reason a weekly run can give, in plain words (`matching.StaffPickNotSentReason`). */
    notSentReasons: NOT_SENT_REASONS,
    /** A name whose ask went out. */
    sent: (founder: string, company: string, date: string): string =>
      `${founder} (${company}) was asked on ${date}.`,
    sentNote:
      'That name is used up, and the automatic match is on again. You can name another founder.',
    /** Why no founder can be named, for the two kinds of blocker that cannot have a name. */
    notAvailable: {
      only_volta:
        'This blocker is shared with Volta only, so no founder is asked about it and nobody can be named.',
      closed: 'This blocker is closed, so nobody is asked about it any more.',
    },
    failed: 'That did not save. Please try again.',
  },

  /**
   * The "New topics" section of the dashboard and the forms of each waiting topic or subtopic,
   * there and in the subtopic pile, for the staff role only (D5, D6; L5; 30 Nov).
   */
  newTopics: {
    heading: 'New topics',
    lead: 'Topics founders typed that are not on the main list. Each is in use on the blocker it came with already. Add it to the list, rename it, or merge it into a subtopic of the list. Until then it waits here.',
    empty: 'No new topic is waiting.',
    addedOn: (date: string): string => `Waiting since ${date}`,
    cameFrom: 'Came from the blocker',
    noSourceBlocker: 'No blocker sits under this topic.',
    blockerCount: (count: number): string => `${blockers(count)} under it`,
    /** The one known limit of "the blocker it came from" (`docs/database.md`, section 8). */
    sourceLimit:
      'The blocker shown is the earliest one under the topic. After another topic was merged into it, that may be a blocker that arrived with the merge.',
    /** "Add to the list": `network.list_topic` (30 Nov). */
    list: 'Add to the list',
    listing: 'Adding to the list',
    /** Read to a screen reader with the button, so each button names its topic. */
    listLabel: (topic: string): string => `Add to the list: ${topic}`,
    listed: 'Added to the list.',
    listUnchanged: 'It is on the list already. Nothing changed.',
    renameLegend: (topic: string): string => `Rename ${topic}`,
    broadName: 'Broad topic',
    specificName: 'Topic name',
    rename: 'Rename',
    renaming: 'Renaming',
    renamed: 'Renamed.',
    renameUnchanged: 'It already has these names. Nothing changed.',
    mergeLegend: (topic: string): string => `Merge ${topic} into another topic`,
    mergeInto: 'Merge into',
    pickTopic: 'Pick a topic',
    /**
     * D6: what a merge moves, and that the screen cannot undo it. The count sits in brackets so
     * the sentence reads the same for no blocker, one and several.
     */
    mergeMoves: (count: number): string =>
      `Merging moves every blocker under this topic (${count} now), with the answers shared under it and the list of founders who have been through it, to the topic you pick. It cannot be undone here.`,
    merge: 'Merge',
    merging: 'Merging',
    mergeNeedsTarget: 'Pick the topic to merge into.',
    merged: (count: number): string => `Merged. ${blockers(count)} moved.`,
    mergeUnchanged: 'This merge had already been made. Nothing moved.',
    failed: 'That did not save. Please try again.',
    changesHeading: 'Changes to topics',
    noChanges: 'No topic has been added to the list, renamed or merged yet.',
    topicLabel,
    listedLine: (topic: string): string => `Added ${topic} to the list`,
    renamedLine: (from: string, to: string): string => `Renamed ${from} to ${to}`,
    mergedLine: (from: string, into: string): string => `Merged ${from} into ${into}`,
    changedBy: (name: string, date: string): string => `${name}, ${date}`,
  },

  /** The "Subtopic pile" section of the dashboard, for the staff role only (30 Nov). */
  subtopicPile: {
    heading: 'Subtopic pile',
    lead: 'Subtopics founders and the AI added under the topics of the main list. Each is in use on its blocker already. They wait here until there is time to add them to the list, rename them or merge them. Under each topic, the most used come first.',
    empty: 'No subtopic is waiting.',
  },

  pilot: {
    heading: 'Pilot list',
    lead: 'The founders the Founders Circle is switched on for. A change takes effect at once.',
    empty: 'No founder is on the pilot list.',
    /** Under a founder's name on the list. */
    onSince: (company: string, date: string): string => `${company} · On since ${date}`,
    remove: 'Remove',
    removing: 'Removing',
    /** Read to a screen reader with the button, so each button names its founder. */
    removeLabel: (founder: string): string => `Remove ${founder} from the pilot list`,
    offListHeading: 'Not on the list',
    /**
     * I3: what being off the list does to what the founder shared. Their open blockers are
     * hidden from the board, the weekly job and new help, not deleted.
     */
    offListNote:
      'Founders named on this page, or removed just now, who are not on the pilot list. The Founders Circle is hidden from them. Their open blockers stop asking for help until they are back on the list: they come off “How can I help?”, the weekly email asks nobody about them, and no new reply can be sent. Nothing they posted was deleted.',
    /** Why the page cannot offer every founder of the programme. */
    offListLimit:
      'A founder who has not posted or helped yet is not named on this page and cannot be put on the list from here.',
    add: 'Put on the list',
    adding: 'Putting on the list',
    addLabel: (founder: string): string => `Put ${founder} on the pilot list`,
    failed: 'That did not save. Please try again.',
    /**
     * The one search box above the two lists (I6; Preksha, 11 Dec): it narrows both, by a
     * founder's name or company, as it is typed in.
     */
    searchLabel: 'Search founders and companies',
    /** Under the box, announced as it changes, while nothing is typed: "9 founders". */
    founderCount: (count: number): string => founders(count),
    /** The same line while the box narrows the lists: "Showing 2 of 9 founders". */
    foundersShown: (shown: number, total: number): string =>
      `Showing ${shown} of ${founders(total)}`,
    /** Neither list has a founder who matches. */
    noneFoundTitle: 'No founder matches',
    noneFoundText: 'Try other words, or fewer letters.',
    /** Founders off the list match and nobody on it does: said where the pilot list stood. */
    noMemberFound: 'No founder on the pilot list matches.',
    /** Empties the box. */
    clearSearch: 'Clear search',
  },

  /** A founder, a company or a member of staff the Founder OS no longer knows. */
  unknownFounder: 'A founder no longer in the Founder OS',
  unknownCompany: 'Unknown company',
  unknownStaffMember: 'A member of staff no longer in the Founder OS',

  errors: {
    staffOnly: 'Only Volta staff can change the pilot list.',
    founderNotFound: 'That founder could not be found.',
    blockerStaffOnly: 'Only Volta staff can open the page of a blocker.',
    blockerNotFound: 'That blocker could not be found.',
    /** I5: closing a blocker and taking one down are for the staff role, never a coach. */
    blockerControlsStaffOnly: 'Only Volta staff can close a blocker or take it down.',
    topicsStaffOnly: 'Only Volta staff can add a topic to the list, rename it or merge it.',
    topicNotFound: 'That topic could not be found.',
    startingTopicIsFixed: 'A topic of the starting list cannot be renamed or merged away.',
    /** Merged away (or hidden): "the list" now means the main list, so it is not named. */
    topicNotActive: 'That topic is no longer in use. It may have been merged already.',
    /** The name may belong to a topic that was merged away, so the list is not mentioned. */
    topicNameTaken:
      'A topic already has that name, or had it before it was merged away. Pick a different name.',
    topicNameInvalid: 'Each name needs 1 to 80 characters.',
    topicMergeNeedsTwoTopics: 'Pick a different topic to merge into.',
  },

  flagEmail: {
    subject: (count: number): string =>
      `Founders Circle: ${count} ${pluralise(count, 'thing', 'things')} to know about`,
    /** 30 Nov: a new topic now waits on staff to join the main list, but no blocker ever does. */
    intro:
      'This is the Founders Circle letting Volta staff know what is new. No blocker waits on you.',
    blockersHeading: 'Open for 30 days or more',
    blockerLine: (headline: string, topic: string, daysOpen: number): string =>
      `${headline} (${topic}), open for ${days(daysOpen)}`,
    newTopicsHeading: 'New topics waiting for you',
    topicLabel,
    /** L5: a new topic with the headline of the blocker it came from. Never who posted it. */
    newTopicLine: (topic: string, headline: string): string =>
      `${topic}, from the blocker "${headline}"`,
    /** 30 Nov: the pile is counted, never listed one by one, and never the reason for an email. */
    subtopicPileHeading: 'Subtopic pile',
    subtopicPileLine: (count: number): string =>
      `${subtopics(count)} in the pile on the dashboard.`,
    missedDigestHeading: 'The weekly email',
    missedDigestLine: (dueOn: string, week: string): string =>
      `The weekly email due on ${dueOn} (week ${week}) has not run.`,
    dashboardLinkLabel:
      'See who posted each blocker, and add, rename or merge a new topic, on the dashboard',
  },

  /**
   * The weekly summary for Volta (I7; Preksha, 11 Dec): one email a week with what needs
   * attention, what happened in the last 7 days, the dashboard's main numbers and the new topics
   * waiting. A blocker and a new topic are written as the flag email writes them
   * (`flagEmail.blockerLine`, `flagEmail.newTopicLine`, `flagEmail.subtopicPileLine`), and a
   * number of blockers stands under the name its tile has on the dashboard (`categoryLabels`).
   * A part with nothing to say keeps its heading and says so in one line.
   */
  weeklySummaryEmail: {
    subject: (asOf: string): string => `Founders Circle: weekly summary, ${asOf}`,
    intro: (asOf: string): string =>
      `This is the weekly summary of the Founders Circle for Volta staff, as of ${asOf}.`,
    needsAttentionHeading: 'Needs attention: open 30 days or more',
    noBlockerOpenTooLong: 'No blocker has been open 30 days or more.',
    /** Under the first 20 blockers, when more are open 30 days or more. */
    moreOnDashboard: (count: number): string =>
      `${count} more ${pluralise(count, 'is', 'are')} on the dashboard.`,
    lastDaysHeading: (dayCount: number): string => `The last ${dayCount} days`,
    nothingInLastDays: (dayCount: number): string =>
      `Nothing was posted, closed or taken down in the last ${dayCount} days, and no reply or call offer was sent.`,
    blockersPosted: 'Blockers posted',
    /** A number of closed blockers by how they ended: "Closed as Solved". */
    closedAs: (finalStatus: string): string => `Closed as ${finalStatus}`,
    blockersTakenDown: 'Blockers taken down',
    repliesSent: 'Replies sent',
    callOffersSent: 'Call offers sent',
    /** One number under its name: "Open blockers: 12". */
    countLine: (label: string, count: number): string => `${label}: ${count}`,
    standingHeading: 'Where things stand',
    noBlockers: 'There is no blocker in the Founders Circle now.',
    newTopicsHeading: 'New topics waiting',
    noNewTopics: 'No new topic is waiting.',
    noSubtopicsInPile: 'No subtopic is waiting in the pile.',
    dashboardLinkLabel: 'Open the staff dashboard',
  },
} as const;
