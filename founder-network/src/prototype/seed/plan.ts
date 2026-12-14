/**
 * PROTOTYPE ONLY. What the seed adds to the dataset so every screen has something on it
 * (ASSUMPTIONS J2, J4; I3). Pure: no database and no clock. Every date is counted back from the
 * "now" the caller passes in, so the history is the same age whenever the prototype is seeded.
 *
 * EVERYTHING HERE IS MADE UP (privacy rule 8): the two Volta people, the contact details, the
 * answers on the consent form, the reply, the call offer and the "What helped?" lines. Addresses
 * end in `.example`, as in the dataset. No real person appears, Laura included (J2).
 *
 * The history, by dataset row (each from a different company, so no cap of 4 is near):
 *
 * | Row | Founder        | Topic                  | State                                            |
 * | --- | -------------- | ---------------------- | ------------------------------------------------ |
 * | B01 | F01, Plinthly  | large-customer-pricing | open, with name, one ask on record (to F22)     |
 * | B03 | F14, Crewlight | hiring                 | open, with name, one reply (from F05)            |
 * | B09 | F11, Pebblepath| b2b-enterprise         | open, with name                                  |
 * | B05 | F21, Haulsight | raising                | open, no name, one call offer (from F19)         |
 * | B07 | F12, Briny     | cashflow               | open, no name                                    |
 * | B12 | F16, Ebbline   | finding-interviews     | open, no name                                    |
 * | B06 | F18, Quietwell | cofounder              | open, Only Volta                                 |
 * | B34 | F22, Loomstack | hiring                 | solved, no name, "What helped?" shared           |
 * | B48 | F10, Ember N.  | hiring                 | solved, with name, "What helped?" shared         |
 * | B02 | F07, Spatwell  | grants                 | solved, no name, "What helped?" shared           |
 * | B41 | F23, Hollowtree| NEW: Office and leases | open, no name; posting it adds the topic         |
 *
 * Why these: B03 is open under "Hiring" and two other companies have shared an answer under it
 * (B34, B48), so the two-answers card on B03 has content (F4), and Find help has three answers
 * under two topics. Every helper named here has a been-there record for the blocker's topic in
 * the dataset, so the reply, the offer and the ask are ones matching could have produced.
 *
 * Eight of the eleven are rows the dataset itself calls "Clean, one topic" (case type 1). The
 * three that are not: B34 (case 7: reads like two problems and is one) and B48 (case 15: typed
 * with typos and no capitals) sit under "Hiring" and are saved exactly as typed, and "Hiring" is
 * the only topic of the starting list with three such rows from three companies, which the
 * two-answers card needs; B41 (case 10: fits no topic) is the row that adds a topic. See
 * `isSavedAsTyped` in `./dataset-plan.ts` for how J4's "clean rows" is read.
 *
 * B41 is the one row whose topic is not on the starting list. It is posted with the new topic
 * the dataset suggests for it ("Office and leases", under the new broad topic "Running the
 * company"), so the list has one topic a founder's blocker added and Volta staff have something
 * in "New topics" (or the subtopic pile) to add to the main list, rename or merge, and the flag email something to list (D2, D4; Laura
 * 20 Nov, L5). Nothing here renames or merges it: that is for staff to do in the prototype.
 *
 * The Founder directory (F6; Laura 20 Nov, L4) starts from Volta's consent list, so the seed
 * gives every case a founder:
 *
 * | Founders                                              | Consent form | Own choice | Shown |
 * | ----------------------------------------------------- | ------------ | ---------- | ----- |
 * | F01, F02, F03, F05, F07, F10, F11, F14, F15, F19, F22 | yes          | none       | yes   |
 * | F12                                                   | yes          | hidden     | no    |
 * | F16                                                   | no           | listed     | yes   |
 * | F18, F21                                              | no           | none       | no    |
 * | F20, who is not on the pilot list                     | yes          | none       | no    |
 * | the other nine                                        | no answer    | none       | no    |
 */

import { addDays } from '@/lib/clock';

import { SeedDataError, type CleanBlockerRow } from './dataset-plan';
import { headlineFrom } from './headline';
import { seedId } from './ids';
import type {
  SeedAsk,
  SeedBlocker,
  SeedBlockerTopic,
  SeedCallOffer,
  SeedClose,
  SeedDirectoryConsent,
  SeedHistory,
  SeedPerson,
  SeedReply,
  SeedSettings,
  SeedSharingChoice,
} from './types';

/**
 * I3: the one founder who is NOT on the pilot list, so the gate can be shown: F20, Josie
 * Langille of Bramblecove. Signed in as her, the Founders Circle is not in the menu and its
 * pages say it is not switched on. She is in none of the seeded history.
 */
export const OFF_PILOT_FOUNDER_ID = 'F20';

/** How long before the seed the pilot is said to have started: `pilot_list.added_at`. */
const PILOT_STARTED_DAYS_AGO = 90;

/** J2: the one made-up staff member and the one made-up coach. Not real people. */
const VOLTA_PEOPLE = [
  {
    key: 'volta-staff',
    fullName: 'Odette Marsh',
    email: 'odette.marsh@volta-prototype.example',
    role: 'staff',
  },
  {
    key: 'volta-coach',
    fullName: 'Corwin Hale',
    email: 'corwin.hale@volta-prototype.example',
    role: 'coach',
  },
] as const;

/** The contact details a founder is given in Settings, beside their own OS email address. */
interface PlannedContact {
  /** `F01` to `F25`. */
  readonly founder: string;
  /** A made-up Slack member ID (G18). Never a display name. */
  readonly slackMemberId?: string;
  readonly bookingUrl?: string;
  readonly videoUrl?: string;
  /**
   * F6 (Laura 20 Nov, L4): given only for a founder who used the directory switch themselves.
   * Left out, the choice is `none` and Volta's consent list decides.
   */
  readonly directoryChoice?: 'listed' | 'hidden';
}

/**
 * Settings rows for some founders: a few with a booking link and a Slack member ID, and two
 * with a choice of their own against the consent list (F12 is on it and hidden; F16 is not on
 * it and listed).
 */
const PLANNED_CONTACTS: readonly PlannedContact[] = [
  {
    founder: 'F01',
    slackMemberId: 'U0F01LUND',
  },
  {
    founder: 'F03',
    slackMemberId: 'U0F03KOWAL',
    bookingUrl: 'https://cal.example.com/mira-kowalczyk/30min',
  },
  {
    founder: 'F05',
    slackMemberId: 'U0F05RAHIMI',
    bookingUrl: 'https://cal.example.com/leila-rahimi/30min',
    videoUrl: 'https://meet.example.com/leila-rahimi',
  },
  { founder: 'F11' },
  { founder: 'F12', directoryChoice: 'hidden' },
  { founder: 'F14' },
  {
    founder: 'F15',
    bookingUrl: 'https://cal.example.com/leah-morin/30min',
  },
  { founder: 'F16', directoryChoice: 'listed' },
  {
    founder: 'F19',
    bookingUrl: 'https://cal.example.com/kiran-desai/30min',
    videoUrl: 'https://meet.example.com/kiran-desai',
  },
  {
    founder: 'F22',
    slackMemberId: 'U0F22MARTEL',
  },
];

/**
 * Connection C11 (Laura 20 Nov, L4): the founders who said yes on Volta's consent form. Enough
 * of them for the directory tab to show a list. F20 is among them and is still never shown: a
 * founder off the pilot list is in no directory.
 */
const SAID_YES_ON_CONSENT_FORM: readonly string[] = [
  'F01',
  'F02',
  'F03',
  'F05',
  'F07',
  'F10',
  'F11',
  'F12',
  'F14',
  'F15',
  'F19',
  'F20',
  'F22',
];

/**
 * The founders who said no on the form. Every founder in neither list has not answered and
 * gets no row: both count as "not on the list".
 */
const SAID_NO_ON_CONSENT_FORM: readonly string[] = ['F16', 'F18', 'F21'];

/** One blocker of the seeded history, with what happened to it. Days are counted back from now. */
interface PlannedBlocker {
  /** A clean row of `test-blockers.csv` (J4). */
  readonly datasetId: string;
  readonly sharingChoice: SeedSharingChoice;
  readonly postedDaysAgo: number;
  /**
   * Given for the one row the dataset places under a new topic, and only for it: the one-line
   * example the new topic is added with. The topic's two names are the dataset's.
   */
  readonly newTopicExample?: string;
  /** A reply from another company's founder, sent while the blocker is open. */
  readonly reply?: { readonly helper: string; readonly daysAgo: number; readonly text: string };
  /** A call offer; its booking and video links are the helper's own from `PLANNED_CONTACTS`. */
  readonly callOffer?: { readonly helper: string; readonly daysAgo: number; readonly note: string };
  /**
   * An ask an earlier weekly run recorded, not yet answered. No weekly email is seeded with it
   * (the outbox starts empty), so the first weekly run after a reset tells the helper once: the
   * catch-up rule for an email that was never handed over (spec 07 A4.5).
   */
  readonly ask?: { readonly helper: string; readonly daysAgo: number };
  /** The founder solved it and shared a "What helped?" line. */
  readonly close?: { readonly daysAgo: number; readonly whatHelped: string };
}

// Wording not in the drafts: the reply, the call offer's line, the three "What helped?" lines
// and the new topic's example below are made-up content, written so the screens that show them
// have something to show. The example is the one the rule-based stand-in offers with that topic
// (`src/connections/ai/standin-new-topics.ts`), so the topic reads the same whichever way it
// was added.
const PLANNED_BLOCKERS: readonly PlannedBlocker[] = [
  {
    datasetId: 'B01',
    sharingChoice: 'with_name',
    postedDaysAgo: 12,
    ask: { helper: 'F22', daysAgo: 5 },
  },
  {
    datasetId: 'B03',
    sharingChoice: 'with_name',
    postedDaysAgo: 9,
    reply: {
      helper: 'F05',
      daysAgo: 6,
      text:
        'We hired our first five salespeople last year. Look for someone who has sold to buyers ' +
        'like yours before, and pay a base salary with commission on top so they can get through ' +
        'a slow first quarter. Happy to share the offer letter we used.',
    },
  },
  { datasetId: 'B09', sharingChoice: 'with_name', postedDaysAgo: 2 },
  {
    datasetId: 'B05',
    sharingChoice: 'without_name',
    postedDaysAgo: 16,
    callOffer: {
      helper: 'F19',
      daysAgo: 11,
      note:
        'We closed our seed round in six weeks once one investor committed. Glad to walk you ' +
        'through how we got the first yes.',
    },
  },
  { datasetId: 'B07', sharingChoice: 'without_name', postedDaysAgo: 6 },
  { datasetId: 'B12', sharingChoice: 'without_name', postedDaysAgo: 3 },
  { datasetId: 'B06', sharingChoice: 'volta_only', postedDaysAgo: 20 },
  {
    datasetId: 'B34',
    sharingChoice: 'without_name',
    postedDaysAgo: 62,
    close: {
      daysAgo: 25,
      whatHelped:
        'We posted on LinkedIn and one US sales job board, paid a base in US dollars with ' +
        'commission on top, and used an employer-of-record service so benefits were in place ' +
        'from the first day.',
    },
  },
  {
    datasetId: 'B48',
    sharingChoice: 'with_name',
    postedDaysAgo: 55,
    close: {
      daysAgo: 20,
      whatHelped:
        'We went with a base salary plus commission, about half and half, and gave three ' +
        'months to ramp up before the target counted. Asking candidates how they were paid in ' +
        'their last job told us what was normal.',
    },
  },
  {
    datasetId: 'B02',
    sharingChoice: 'without_name',
    postedDaysAgo: 40,
    close: {
      daysAgo: 12,
      whatHelped:
        'Our IRAP advisor read a rough draft before we submitted. They wanted clear milestones ' +
        'with a cost beside each one, not a long description. Two pages was enough.',
    },
  },
  {
    datasetId: 'B41',
    sharingChoice: 'without_name',
    postedDaysAgo: 4,
    newTopicExample: 'Space, landlords and how long to sign for',
  },
];

/**
 * J2: the made-up staff member and coach, as people of the stand-in OS. Neither has a company.
 */
export function planVoltaPeople(): SeedPerson[] {
  return VOLTA_PEOPLE.map((person) => ({
    id: seedId('person', person.key),
    datasetId: person.key,
    fullName: person.fullName,
    email: person.email,
    role: person.role,
    companyId: null,
  }));
}

/**
 * I3: the founders on the pilot list: every founder but `OFF_PILOT_FOUNDER_ID`.
 *
 * @throws SeedDataError when the dataset no longer has that founder: the gate could not be shown.
 */
export function planPilotList(founders: readonly SeedPerson[]): SeedPerson[] {
  const onPilot = founders.filter((founder) => founder.datasetId !== OFF_PILOT_FOUNDER_ID);
  if (onPilot.length !== founders.length - 1) {
    throw new SeedDataError(`the dataset has no founder ${OFF_PILOT_FOUNDER_ID}`);
  }
  return onPilot;
}

/** When the pilot founders were switched on, counted back from `now`. */
export function pilotStartedAt(now: Date): Date {
  return addDays(now, -PILOT_STARTED_DAYS_AGO);
}

function founderByDatasetId(
  founders: readonly SeedPerson[],
  datasetId: string,
  usedFor: string,
): SeedPerson {
  const founder = founders.find((candidate) => candidate.datasetId === datasetId);
  if (founder === undefined) {
    throw new SeedDataError(`the seed plan names ${datasetId} (${usedFor}), not in the dataset`);
  }
  return founder;
}

/**
 * The settings rows the seed writes: made-up contact details for some founders, each with the
 * founder's own OS email address (a row a person can use always has one).
 *
 * @throws SeedDataError when the plan names a founder the dataset does not have.
 */
export function planSettings(founders: readonly SeedPerson[]): SeedSettings[] {
  return PLANNED_CONTACTS.map((contact) => {
    const founder = founderByDatasetId(founders, contact.founder, 'contact details');
    return {
      personId: founder.id,
      email: founder.email,
      slackMemberId: contact.slackMemberId ?? null,
      bookingUrl: contact.bookingUrl ?? null,
      videoUrl: contact.videoUrl ?? null,
      directoryChoice: contact.directoryChoice ?? 'none',
    };
  });
}

/**
 * Connection C11 (Laura 20 Nov, L4): the made-up answers on Volta's consent form, a yes for
 * some founders and a no for some. The founders in neither list get no row.
 *
 * @throws SeedDataError when the plan names a founder the dataset does not have.
 */
export function planDirectoryConsents(founders: readonly SeedPerson[]): SeedDirectoryConsent[] {
  const answersOf = (datasetIds: readonly string[], saidYes: boolean): SeedDirectoryConsent[] =>
    datasetIds.map((datasetId) => ({
      personId: founderByDatasetId(founders, datasetId, 'the consent form').id,
      saidYes,
    }));
  return [
    ...answersOf(SAID_YES_ON_CONSENT_FORM, true),
    ...answersOf(SAID_NO_ON_CONSENT_FORM, false),
  ];
}

/** What `planHistory` works from. */
export interface HistoryPlanInput {
  /** The clean rows of `test-blockers.csv` (`findCleanBlockerRows`). */
  readonly cleanRows: ReadonlyMap<string, CleanBlockerRow>;
  /** The 25 founders of `planOsData`. */
  readonly founders: readonly SeedPerson[];
  /** The seed's "now": `ctx.clock.now()`. Every date is counted back from it. */
  readonly now: Date;
  /** Names the week of an ask: `matching.isoWeekOf` (E3). Passed in so this file stays pure. */
  readonly weekOf: (instant: Date) => string;
}

/** A helper must be a founder of another company: nobody helps their own (spec 06 M3). */
function helperFor(
  founders: readonly SeedPerson[],
  helperDatasetId: string,
  asker: SeedPerson,
): SeedPerson {
  const helper = founderByDatasetId(founders, helperDatasetId, 'a helper');
  if (helper.companyId === asker.companyId) {
    throw new SeedDataError(`the seed plan has ${helperDatasetId} helping their own company`);
  }
  return helper;
}

/** The helper's own booking and video links: a seeded call offer carries both. */
function linksOf(helperDatasetId: string): { bookingUrl: string; videoUrl: string } {
  const contact = PLANNED_CONTACTS.find((candidate) => candidate.founder === helperDatasetId);
  if (contact?.bookingUrl === undefined || contact.videoUrl === undefined) {
    throw new SeedDataError(`the seed plan gives ${helperDatasetId} no booking and video link`);
  }
  return { bookingUrl: contact.bookingUrl, videoUrl: contact.videoUrl };
}

/**
 * The topic a planned blocker is posted under: the dataset's topic for the row, with the plan's
 * example when that topic is a new one.
 *
 * The plan and the dataset must agree on which row adds a topic. So a change to the dataset
 * can neither add a topic the plan did not mean to add, nor leave the list without the one it
 * did.
 */
function topicFor(planned: PlannedBlocker, row: CleanBlockerRow): SeedBlockerTopic {
  if (row.topic.kind === 'listed') {
    if (planned.newTopicExample !== undefined) {
      throw new SeedDataError(
        `the seed plan has ${planned.datasetId} add a topic, and the dataset places it on the list`,
      );
    }
    return row.topic;
  }
  if (planned.newTopicExample === undefined) {
    throw new SeedDataError(
      `the seed plan uses ${planned.datasetId}, whose topic is not on the starting list`,
    );
  }
  return {
    kind: 'new',
    broadName: row.topic.broadName,
    specificName: row.topic.specificName,
    example: planned.newTopicExample,
  };
}

/**
 * Builds the seeded history (J4): about ten blockers from the dataset's clean rows, in each
 * state, with a reply, a call offer, an ask and three shared answers among them, and one whose
 * post adds a topic to the list (Laura 20 Nov, L5). See the table at the top of this file.
 *
 * With nothing to take out of a clean row, the wording on the card is the text as typed, and
 * the headline is cut from its first sentence (`./headline.ts`).
 *
 * @throws SeedDataError when the plan names a row that is not clean, or a founder the dataset
 *   does not have, or has a founder helping their own company, or disagrees with the dataset on
 *   which row needs a new topic.
 */
export function planHistory(input: HistoryPlanInput): SeedHistory {
  const { cleanRows, founders, now, weekOf } = input;
  const daysAgo = (days: number): Date => addDays(now, -days);

  const blockers: SeedBlocker[] = [];
  const replies: SeedReply[] = [];
  const callOffers: SeedCallOffer[] = [];
  const asks: SeedAsk[] = [];
  const closes: SeedClose[] = [];

  for (const planned of PLANNED_BLOCKERS) {
    const row = cleanRows.get(planned.datasetId);
    if (row === undefined) {
      throw new SeedDataError(`the seed plan uses ${planned.datasetId}, which is not a clean row`);
    }
    const founder = founderByDatasetId(founders, row.founderDatasetId, 'a blocker');
    const blockerId = seedId('blocker', row.datasetId);

    blockers.push({
      id: blockerId,
      datasetId: row.datasetId,
      founderId: founder.id,
      originalText: row.text,
      headline: headlineFrom(row.text),
      wording: row.text,
      topic: topicFor(planned, row),
      sharingChoice: planned.sharingChoice,
      postedAt: daysAgo(planned.postedDaysAgo),
    });

    if (planned.reply !== undefined) {
      replies.push({
        id: seedId('reply', row.datasetId),
        blockerId,
        helperId: helperFor(founders, planned.reply.helper, founder).id,
        text: planned.reply.text,
        sentAt: daysAgo(planned.reply.daysAgo),
      });
    }
    if (planned.callOffer !== undefined) {
      callOffers.push({
        id: seedId('call_offer', row.datasetId),
        blockerId,
        helperId: helperFor(founders, planned.callOffer.helper, founder).id,
        ...linksOf(planned.callOffer.helper),
        note: planned.callOffer.note,
        sentAt: daysAgo(planned.callOffer.daysAgo),
      });
    }
    if (planned.ask !== undefined) {
      const askedAt = daysAgo(planned.ask.daysAgo);
      asks.push({
        id: seedId('ask', `${row.datasetId}/${planned.ask.helper}`),
        blockerId,
        helperId: helperFor(founders, planned.ask.helper, founder).id,
        week: weekOf(askedAt),
        askedAt,
      });
    }
    if (planned.close !== undefined) {
      closes.push({
        blockerId,
        founderId: founder.id,
        whatHelped: planned.close.whatHelped,
        closedAt: daysAgo(planned.close.daysAgo),
      });
    }
  }
  return { blockers, replies, callOffers, asks, closes };
}
