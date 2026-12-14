/**
 * Every on-screen string of the blockers feature (F1, F3, F4, F11; C3, C4).
 *
 * Strings in the first part are verbatim from the specs: spec 02 B1 to B3 (the form section and
 * the preview card), spec 01 b.1 and b.2 (the network page and the blocker's own page), spec 03
 * B3 to B5 (the dashboard card, the status lines, the answers on a card). Where a written rule
 * and a mock-up differ, the written rule's full string is used (B5). Strings no spec gives are
 * in the second part, under "Wording not in the drafts".
 *
 * Pure, with type-only imports from this feature: safe in a Server Component, a Client Component
 * and a service alike. No string here ever holds blocker text, a name or an email address that
 * was not handed to it by the screen that shows it.
 */

import { pluralise } from '@/lib/format';
import { CLOSED_BLOCKER_KEPT_MONTHS, MAX_OPEN_BLOCKERS_PER_COMPANY } from '@/lib/limits';

import type { FinalStatus, SharingChoice, StatusTap } from './types';

// ---------------------------------------------------------------------------------------------
// From the drafts, verbatim
// ---------------------------------------------------------------------------------------------

/** The four status buttons, in the order they are shown (spec 01 B-6; spec 02 B1). */
export const STATUS_LABELS: Readonly<Record<StatusTap, string>> = {
  still_stuck: 'Still stuck',
  solved: 'Solved',
  solved_with_help: "Solved with a founder's help",
  no_longer_priority: 'No longer a priority',
};

/** The three who-sees-it buttons of the preview card (spec 02 B3, rows 10 to 12). */
export const SHARING_CHOICE_LABELS: Readonly<Record<SharingChoice, string>> = {
  volta_only: 'Only Volta',
  without_name: 'Founders, without my name',
  with_name: 'Founders, with my name and company',
};

/** The blocker section of the monthly update, and the same box on the add page (spec 02 B1). */
export const formCopy = {
  /** B6: today's wording of the form's blocker question. The form is the OS's. */
  question: 'What is the biggest thing standing in your way?',
  stillOpen: 'Still open from before',
  /** "(since Oct)" after an open blocker's headline. */
  since: (shortMonth: string): string => `(since ${shortMonth})`,
  anythingNew: 'Anything new?',
  /** Always visible above the box; never a placeholder (spec 02 A1.5). */
  hint: "One problem per box. Say what you're stuck on and what would help.",
  /**
   * "+ Add blocker (2)": spec 02 A1.3, A1.4 gave "+ Add another blocker (2 more possible)";
   * shortened at Preksha's request on 27 Nov. The number is how many more can be added.
   */
  addAnother: (morePossible: number): string => `+ Add blocker (${morePossible})`,
  /** Replaces the box at the cap (spec 02 A1.7). The number is the cap itself (B10). */
  capMessage: `You have ${MAX_OPEN_BLOCKERS_PER_COMPANY} open blockers. Close one to add another.`,
  /**
   * The form's ONE button: it opens the cards on the same page and saves nothing (spec 01 S-7,
   * b.3; spec 02 B3 row 16; B2; Laura 20 Nov, L1). Since 27 Nov (Preksha) it reads "Next" even
   * with no new blocker typed: the update is submitted only from the step after it.
   */
  next: 'Next',
  /** The LAST button, under the cards (B2; Laura 20 Nov, L1). Nothing is asked after it. */
  submit: 'Submit',
  /** Under the cards: returns to the form with everything typed still there. */
  back: 'Back',
  /** The optional line of the feedback card (spec 01 B-9, b.2). */
  whatHelped: 'What helped?',
} as const;

/** The preview card (spec 02 B2, B3). */
export const cardCopy = {
  /** "New blocker 1 of 2". */
  counter: (position: number, total: number): string => `New blocker ${position} of ${total}`,
  /** "Topic: Sales › First paying customer · Change" (spec 02 B2; the written rule, B5). */
  topicPrefix: 'Topic:',
  topicSeparator: '·',
  change: 'Change',
  pickOne: 'Topic: pick one',
  /** "We took out: your company name, a customer's name." */
  tookOut: (items: readonly string[]): string => `We took out: ${items.join(', ')}.`,
  useOwnWords: 'Use my own words',
  wouldHelpPrefix: 'Would help:',
  editHint: 'Tap any part to edit it.',
  whoSeesThis: 'Who sees this?',
  audienceLine:
    "Seen by founders in Volta's residency. Not public. Your coach and Laura see your update as they do today.",
  nextLine:
    "Once you share this, it can't be edited and who sees it can't be changed. You can take it down at any time.",
  /** A topic written out in one string, for a list entry: "Sales › First paying customer". */
  topicName: (broadName: string, specificName: string): string =>
    // 30 Nov: a typed topic with no subtopic is its own subtopic, and is named once.
    broadName.trim().toLowerCase() === specificName.trim().toLowerCase()
      ? broadName
      : `${broadName} › ${specificName}`,
} as const;

/** The founder's own blockers on the network page (spec 01 b.1; spec 03 B4, B5). */
export const ownBlockersCopy = {
  heading: 'Your blockers',
  /** "Your blocker · Sales › B2B and enterprise sales": the words before the topic. */
  cardLabel: 'Your blocker',
  cardLabelSeparator: '·',
  sharedWithoutName: 'Shared without your name',
  open: 'Open',
  waiting: "Waiting for a founder who's been through this",
  /** "Shared today", "Shared 2 days ago". `ago` comes from `timeAgo`. */
  sharedAgo: (ago: string): string => `Shared ${ago}`,
  answersLabel: 'Founders who solved this said:',
  /** Spec 03 B5: each answer is bulleted with "·" and shown in quotation marks. */
  answerBullet: '·',
  quotedAnswer: (whatHelped: string): string => `“${whatHelped}”`,
  seeAllAnswers: 'See all answers on this topic',
  /**
   * "+ Add blocker (3)": spec 01 b.1 gave "+ Add a blocker (3 more possible)"; shortened at
   * Preksha's request on 27 Nov, to match the monthly form's link.
   */
  addBlocker: (morePossible: number): string => `+ Add blocker (${morePossible})`,
  pastBlockers: 'Past blockers',
  takeDown: 'Take down',
} as const;

// ---------------------------------------------------------------------------------------------
// Wording not in the drafts
//
// Each string below is needed by a screen and given by no spec. They are plain placeholders for
// Laura to replace, and every one is listed in the builder's report.
// ---------------------------------------------------------------------------------------------

/**
 * Spec 03 B4 gives the line for 2 founders ("Asked 2 founders who've been through this. Waiting
 * for a reply."); the singular follows it. A blocker shows 1 after the first week's ask and 2
 * after the second (E1, E4, E11; Laura 20 Nov, L3), and more only when it stays open into
 * another month.
 */
export function askedLine(askedCount: number): string {
  const founders = pluralise(
    askedCount,
    "founder who's been through this",
    "founders who've been through this",
  );
  return `Asked ${askedCount} ${founders}. Waiting for a reply.`;
}

/** Spec 01 P-2 says "the number of replies" and gives no wording. */
export function helpReceivedLine(replyCount: number, callOfferCount: number): string {
  const parts: string[] = [];
  if (replyCount > 0) parts.push(`${replyCount} ${pluralise(replyCount, 'reply', 'replies')}`);
  if (callOfferCount > 0) {
    parts.push(`${callOfferCount} ${pluralise(callOfferCount, 'call offer', 'call offers')}`);
  }
  return parts.join(' and ');
}

/** Spec 03 B3 gives the line for 2 founders only; the singular follows it. */
export function beenThereLine(beenThereCount: number): string {
  return beenThereCount === 1
    ? "1 founder is stuck on something you've been through."
    : `${beenThereCount} founders are stuck on something you've been through.`;
}

/** Spec 03 B5 gives "2 answers on this topic · Show"; the singular follows it. */
export function foldedAnswersLine(answerCount: number): string {
  return `${answerCount} ${pluralise(answerCount, 'answer', 'answers')} on this topic · Show`;
}

/**
 * The second button beside "Past blockers" on the network page (Preksha, 30 Nov; ASSUMPTIONS
 * G19). It opens the help feature's list of the replies and call offers the founder sent.
 */
export const ownBlockersExtraCopy = {
  helpGiven: "Help you've given",
} as const;

/** Spec 01 b.1 gives only "Shared without your name" for the who-sees-it line. */
export const SHARING_STATE_LABELS: Readonly<Record<SharingChoice, string>> = {
  without_name: ownBlockersCopy.sharedWithoutName,
  with_name: 'Shared with your name and company',
  volta_only: 'Only Volta sees this',
};

/** How a blocker ended, as the Past blockers list and a closed blocker's page say it. */
export const FINAL_STATUS_LABELS: Readonly<Record<FinalStatus, string>> = {
  solved: STATUS_LABELS.solved,
  solved_with_help: STATUS_LABELS.solved_with_help,
  no_longer_priority: STATUS_LABELS.no_longer_priority,
};

/** The monthly form's section and the add page: what the drafts leave unworded. */
export const formExtraCopy = {
  /** A label for the second, third and fourth box: every input has a label. */
  anotherBlocker: 'Another blocker',
  /** The legend of an open blocker's status buttons, read by screen readers. */
  statusLegend: (headline: string): string => `Status of “${headline}”`,
  statusNeeded: 'Choose a status for each blocker that is still open.',
  /** Under the status buttons of one blocker that still needs a status. */
  statusNeededHere: 'Choose one of the four.',
  /** The mark after an optional field's label, as spec 09 Part A step 7 writes it. */
  optional: '(optional)',
  whoHelped: 'Who helped?',
  whoHelpedNobody: "I'd rather not say",
  /** One "Who helped?" choice: a founder who replied or offered a call on the blocker. */
  helperName: (fullName: string, companyName: string): string => `${fullName}, ${companyName}`,
  /** Spec 09 names the choice "share it with founders, or keep it" and gives no button text. */
  shareLegend: 'Share this line with other founders?',
  shareYes: 'Share it with founders',
  shareNo: 'Keep it',
  shareHint: 'A shared line shows under Find help, without your name.',
  working: 'Working…',
  /** After a save that kept a co-founder's update (spec 08 S8; J3). */
  coFounderUpdateKept:
    "Your blockers and their statuses are saved. A co-founder had already submitted this month's update, so your answers to the other questions were not saved.",
  goToNetwork: 'Go to the Founders Circle',
} as const;

/** The preview card: what the drafts leave unworded. */
export const cardExtraCopy = {
  cardsHeading: 'Check each new blocker',
  /** The badge on a card whose topic is not on the main list (30 Nov: typed by the founder). */
  newTopic: 'New topic',
  /** The badge on a card whose subtopic is new: offered by the tidy step, or typed (30 Nov). */
  newSubtopic: 'New subtopic',
  topicListLabel: 'Topic',
  topicListEmptyOption: 'Pick a topic',
  /** 30 Nov: the second list behind "Change", the chosen topic's subtopics. */
  subtopicListLabel: 'Subtopic',
  subtopicListEmptyOption: 'Pick a subtopic',
  /** 30 Nov: last in both lists; it opens a box to type one of one's own. */
  somethingElse: 'Something else',
  /** The offered new subtopic, as an entry of the subtopic list. */
  offeredSubtopic: (name: string): string => `${name} (suggested)`,
  typedTopicLabel: 'Your topic',
  typedTopicHint: 'Founders see it as the topic of this blocker. Volta may add it to the list.',
  typedSubtopicLabel: 'Your subtopic',
  typedSubtopicHint: 'Founders see it under this topic. Volta may add it to the list later.',
  optional: '(optional)',
  closeTopicList: 'Done',
  /** Under the three guesses of "Topic: pick one": opens the two lists (spec 02 A3.5). */
  allTopics: 'See all topics',
  /** The label of the card's text (Preksha 30 Nov: "Description", in place of "Wording"). */
  wordingLabel: 'Description',
  wouldHelpLabel: 'Would help',
  doneEditing: 'Done',
  /** Read by screen readers on the text that opens for editing when tapped. */
  editPart: (partLabel: string): string => `Edit: ${partLabel}`,
  /** B9: above the two cards a box was split into. */
  splitNote: 'This looked like two problems, so it is shown as two blockers.',
  /** B9: on the first card of a box that held two problems (spec 02 B1 gives no wording). */
  keepAsOne: 'Keep as one blocker',
  /** A2.2: one tap undoes "Keep as one blocker". */
  splitAgain: 'Show as two blockers',
  /** A box the tidy step read as "nothing this month" gets no card (spec 06 B1). */
  notABlocker: (boxCount: number): string =>
    boxCount === 1
      ? 'One box did not read as a blocker, so nothing will be posted from it. Go back if that is wrong.'
      : `${boxCount} boxes did not read as blockers, so nothing will be posted from them. Go back if that is wrong.`,
  /**
   * The step after "Next" when no new blocker was typed (27 Nov, Preksha: the form's button is
   * always "Next", and the update is submitted from this step).
   */
  noNewBlockers: 'No new blockers to share this month.',
  /** Under a final Submit that is not yet enabled (B1, B2). */
  choicesNeeded: 'Choose a topic where one is missing, and who sees each blocker, to submit.',
} as const;

/** The blocker's own page and the Past blockers page: what the drafts leave unworded. */
export const pagesCopy = {
  addTitle: 'Add a blocker',
  backToNetwork: 'Founders Circle',
  blockerTitle: 'Your blocker',
  /** What a screen reader hears for "Open" on a card: which blocker it opens. */
  openLabel: (headline: string): string => `Open “${headline}”`,
  statusHeading: 'How is it going?',
  /** The feedback card that a final status button opens (spec 01 B-9). */
  feedbackHeading: 'How did it end?',
  saveStatus: 'Save',
  cancel: 'Cancel',
  stillStuckSaved: 'Noted: still stuck.',
  takeDownHint:
    "A blocker can't be edited once it is posted. To reword it, take it down and add a new one.",
  /** "Added today" for an Only Volta blocker, which was not shared with founders. */
  addedAgo: (ago: string): string => `Added ${ago}`,
  onlyVoltaStanding: 'Not shared with founders, so nobody is asked.',
  endedHeading: 'How it ended',
  closedOn: (date: string): string => `Closed ${date}`,
  helpedBy: (fullName: string): string => `Helped by ${fullName}`,
  whatHelpedShared: 'Shared with founders',
  whatHelpedKept: 'Not shared',
  pastTitle: 'Past blockers',
  pastEmpty: 'No past blockers yet',
  pastEmptyDetail: 'A blocker shows here once it has a final status.',
} as const;

/**
 * Taking a blocker down, how long a closed blocker stays listed, and a blocker closed by Volta's
 * team (Preksha, 11 Dec; ASSUMPTIONS B18, B19, I5). The warning's heading, body and two buttons
 * are the wording she was shown; the rest no draft gives.
 */
export const takeDownCopy = {
  /** The warning that "Take down" opens in the page, before anything is removed (B18). */
  warningHeading: 'Take this blocker down?',
  warningBody:
    "It will be removed everywhere: from the help board, from your past blockers and from Volta's dashboard. Any reply or call offer on it is removed too. This cannot be undone.",
  /** The warning's own button: the press that removes the blocker. */
  confirm: ownBlockersCopy.takeDown,
  keep: 'Keep it',
  working: 'Taking it down…',
  /** Shown by the open page when the request did not come back; the blocker is still there. */
  failed: 'Something went wrong and the blocker was not taken down. Please try again.',
  /** The lead of the Past blockers page (B19). The number is the keeping rule itself. */
  pastLead: `How each of your company's blockers ended. They stay here for ${CLOSED_BLOCKER_KEPT_MONTHS} months after they close.`,
  /** On the Past blockers list and a closed blocker's page, when Volta staff closed it (I5). */
  closedByStaff: "Closed by Volta's team",
} as const;

/** The dashboard card (C4): what the drafts leave unworded. */
export const dashboardCopy = {
  heading: 'Founders Circle',
  seeBoard: 'See who you could help',
  yourBlockers: ownBlockersCopy.heading,
  nothingWaiting: 'Nothing is waiting for you in the Founders Circle.',
  openNetwork: 'Open the Founders Circle',
} as const;

/**
 * Messages for a refused request (spec 08, table (b): "Final-save failure message NOT STATED").
 * Each is safe to show as it is: none holds text, a name or an id (privacy rule 6).
 */
export const errorCopy = {
  invalidInput: 'Some of what was sent could not be used. Please check it and try again.',
  topicNotFound: 'That topic is no longer on the list. Please pick another one.',
  blockerNotFound: 'This blocker could not be found.',
  alreadyClosed: 'This blocker already has a final status.',
  /** The close date would be earlier than the post: the clock was moved back in between. */
  closedBeforePosted:
    'This blocker was posted at a later date than today, so it cannot be closed yet.',
  notAHelper: 'Pick someone who replied or offered a call on this blocker.',
  notAllowed: 'This is not available for your account.',
  /** 30 Nov: a typed subtopic is needed under a topic of the list ("Something else"). */
  typedSubtopicMissing: 'Type a subtopic, or pick one from the list.',
  /** 30 Nov: "Something else" was chosen as the topic and nothing was typed. */
  typedTopicMissing: 'Type the topic, or pick one from the list.',
  /** Shown by the open page when "Next" did not come back; everything typed is kept. */
  previewFailed: 'Something went wrong and the cards could not be made. Please press Next again.',
  /** S8, S10: shown by the open page when a save did not come back; the cards are kept. */
  saveFailed: 'Something went wrong and nothing was saved. Please press Submit again.',
  statusFailed: 'Something went wrong and nothing was saved. Please try again.',
} as const;
