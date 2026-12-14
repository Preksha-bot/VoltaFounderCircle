/**
 * Every on-screen string of the board feature (F5, F6, F12, F13).
 *
 * Wording the specs give is used verbatim, with the spec row beside it. Wording no spec gives
 * is in the second half of the file, under "Wording not in the drafts", and is plain on purpose.
 *
 * No logic beyond putting a value into a sentence. Safe to import from a Client Component: it
 * has no `server-only` line and imports only pure helpers.
 */

import { pluralise } from '@/lib/format';

/** The board's wording. */
export const boardCopy = {
  // -------------------------------------------------------------------------------------------
  // From the specs, verbatim
  // -------------------------------------------------------------------------------------------

  /** Spec 01 b.1: the page title, and the menu item's label (spec 09 Part B, page shell). */
  pageTitle: 'Founders Circle',
  /** Spec 01 b.1: the line under the title. */
  pageIntro:
    "See what other founders are working through, help where you've been there, and find answers that already exist.",

  /** Spec 01 b.1; spec 03 B2, B5: the three tabs, in this order (F5 names the third). */
  tabHelp: 'How can I help?',
  tabFind: 'Find help',
  tabDirectory: 'Founder directory',

  /** Spec 03 B2: the label over the top group. */
  beenThereGroup: "You've been there",
  /** Spec 03 B2: the label over the second group (from the mock-up). */
  newestFirstGroup: 'Newest first',

  /** Spec 03 B2: the "Would help" line of a card. */
  wouldHelp: (line: string): string => `Would help: ${line}`,
  /** Spec 03 B2: who posted a blocker that was shared without a name. */
  unnamedFounder: 'a founder (name not shared)',
  /** Spec 03 B2: "Pricing · Mei Tanaka, Lumen Health" for a blocker shared with a name. */
  namedFounder: (fullName: string, companyName: string): string => `${fullName}, ${companyName}`,
  /** Spec 03 B2 ("Shared 2 days ago"); spec 01 b.1 ("Shared today"). */
  sharedAgo: (ago: string): string => `Shared ${ago}`,

  /** Spec 03 B2: the button on every card. */
  iCanHelp: 'I can help',
  /** Spec 03 B2: the second button, on cards outside the top group only. */
  beenThroughThis: "I've been through this",

  // -------------------------------------------------------------------------------------------
  // Wording not in the drafts
  // -------------------------------------------------------------------------------------------

  /** Names the three tabs for a screen reader. */
  tabsLabel: 'Founders Circle sections',

  /**
   * The board with no card on it. It holds OTHER founders' OPEN blockers only, so it can be
   * empty although the founder's own company has shared one, or after every one has closed.
   */
  boardEmptyTitle: 'No open blockers from other founders right now',
  boardEmptyText: 'When a founder shares one, it will show here.',
  /** Shown on the button while the tap is being saved. */
  beenThroughThisSaving: 'Saving…',

  /**
   * Find help and the board: the search box and the Topic and Subtopic lists, which filter as the
   * founder types (30 Nov: there is no "Search" button any more).
   */
  searchLabel: 'Search answers',
  topicFilterLabel: 'Topic',
  allTopics: 'All topics',
  subtopicFilterLabel: 'Subtopic',
  allSubtopics: 'All subtopics',
  /** Under the controls while a search narrows Find help: "Showing 3 of 12 answers". */
  answersShown: (shown: number, total: number): string =>
    `Showing ${shown} of ${total} ${pluralise(total, 'answer', 'answers')}`,
  /**
   * The board's search box (30 Nov; 11 Dec: it now reads the blocker's own words as well as its
   * topic and subtopic, so the label no longer names only those two).
   */
  boardSearchLabel: 'Search blockers',
  /** Under the board's controls while a search narrows it: "Showing 2 of 9 blockers". */
  cardsShown: (shown: number, total: number): string =>
    `Showing ${shown} of ${total} ${pluralise(total, 'blocker', 'blockers')}`,
  boardNoneFoundTitle: 'No blockers match',
  boardNoneFoundText: 'Try other words, or another topic.',
  /** Find help with nothing shared yet, and with nothing matching the search. */
  answersEmptyTitle: 'No answers yet',
  answersEmptyText:
    'Answers are the “What helped?” lines founders choose to share when they solve a blocker.',
  answersNoneFoundTitle: 'No answers match',
  answersNoneFoundText: 'Try other words, or another topic.',

  /**
   * "This helped" on an answer in Find help (Preksha, 30 Nov; ASSUMPTIONS F7). The button's
   * words are hers, and the name spec 01 S-9 gives the leaning; no draft draws the button.
   * Beside them, the number of founders who pressed it, shown from 1 up.
   */
  thisHelped: 'This helped',
  /**
   * The count, in words: the line an answer from the founder's own company shows instead of the
   * button, "3 founders found this helpful".
   */
  helpfulCount: (count: number): string =>
    `${count} ${pluralise(count, 'founder', 'founders')} found this helpful`,
  /**
   * The count as a screen reader hears it at the end of the button, whose number is drawn as a
   * badge: "This helped, 3 founders found this helpful".
   */
  helpfulCountSpoken: (count: number): string =>
    `, ${count} ${pluralise(count, 'founder', 'founders')} found this helpful`,

  /** The directory: one line above the list, and the empty list. */
  directoryIntro:
    'Founders who are listed with their consent. You can add or remove yourself in Settings.',
  directorySettingsLink: 'Open Settings',
  directoryEmptyTitle: 'No founder is listed yet',
  /**
   * The directory's search box (30 Nov; 11 Dec: it now reads what the company does as well as
   * the company's name and its listed founders' names).
   */
  directorySearchLabel: 'Search companies and founders',
  /** Under the directory's search box, announced as it changes: "11 companies". */
  directoryCompanyCount: (count: number): string =>
    `${count} ${pluralise(count, 'company', 'companies')}`,
  /** The same line while a search narrows the list: "Showing 2 of 11 companies". */
  directoryCompaniesShown: (shown: number, total: number): string =>
    `Showing ${shown} of ${total} ${pluralise(total, 'company', 'companies')}`,
  directoryNoneFoundTitle: 'No company or founder matches',
  directoryNoneFoundText: 'Try other words, or fewer letters.',
  /** A company's listed founders, under its name: "Ana Lund, Theo Marchand". */
  directoryFounderNames: (names: readonly string[]): string => names.join(', '),
  /** The company card (30 Nov): the label over its listed founders. */
  directoryFoundersLabel: (count: number): string => pluralise(count, 'Founder', 'Founders'),
  /** Read after the company's website link, which opens in a new tab. */
  directoryOpensInNewTab: '(opens in a new tab)',

  /**
   * What the menu badge counts, for a screen reader. The plural is spec 03 B3 ("2 founders are
   * stuck on something you've been through."); the drafts give no singular.
   */
  menuCountLabel: (count: number): string =>
    `${count} ${pluralise(count, 'founder is', 'founders are')} stuck on something you've been through`,

  /** The been-there list in Settings: how the founder came to a topic. */
  beenThereSource: {
    solved: 'You solved a blocker on this',
    replied: 'You helped a founder with this',
    tapped: "You tapped “I've been through this”",
  },
  beenThereSince: (date: string): string => `Since ${date}`,
  /** Puts the parts of one small line side by side, with the "·" the drafts use between parts. */
  joinParts: (parts: readonly string[]): string => parts.join(' · '),
  beenThereRemove: 'Remove',
  beenThereRemoveLabel: (topicName: string): string => `Remove ${topicName} from your list`,
  beenThereRemoving: 'Removing…',
  beenThereEmpty:
    "Nothing here yet. A topic is added when you solve a blocker, help a founder, or tap “I've been through this” on a blocker.",

  /** Refusals, safe to show as they are (privacy rule 6: no text, no names). */
  errors: {
    blockerNotFound: 'This blocker is no longer on the board.',
    /** The card's topic was merged into another in the same moment (L5). A second tap works. */
    topicJustChanged: "This blocker's topic has just changed. Please try again.",
    unexpected: 'That did not work. Please try again.',
    /** "This helped" on an answer that is no longer in Find help, or an id that is not one. */
    answerNotFound: 'This answer is no longer in Find help.',
    /** "This helped" on an answer from the founder's own company (F7): the page has no button. */
    ownCompanyAnswer: 'You cannot mark an answer from your own company.',
    /** "This helped" could not be saved, and the button went back to how it was. */
    helpfulNotSaved: 'Your mark was not saved. Please try again.',
  },
} as const;
