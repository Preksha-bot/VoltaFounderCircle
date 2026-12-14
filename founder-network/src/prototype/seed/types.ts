/**
 * PROTOTYPE ONLY. The seed's own types: what the made-up dataset becomes before it is written
 * to the database (ASSUMPTIONS J2, J4, D1; spec 09 Part C).
 *
 * Everything here is made up (privacy rule 8). Nothing in this folder is used by a feature.
 */

import type { PersonRole } from '@/connections/types';

/** One company of the dataset, as a row of the stand-in `os.companies`. */
export interface SeedCompany {
  readonly id: string;
  /** The dataset's own key, `C01` to `C22`. */
  readonly datasetId: string;
  readonly name: string;
  /** What the company does, in one line. */
  readonly description: string;
  readonly stage: string;
  readonly teamSize: number;
  readonly location: string;
}

/** One person who can sign in, as a row of the stand-in `os.people`. */
export interface SeedPerson {
  readonly id: string;
  /** `F01` to `F25` for a founder; the plan's own key for the staff member and the coach. */
  readonly datasetId: string;
  readonly fullName: string;
  readonly email: string;
  readonly role: PersonRole;
  /** Null for the staff member and the coach. */
  readonly companyId: string | null;
}

/** A teammate with no login, as a row of the stand-in `os.team_members`. */
export interface SeedTeamMember {
  readonly id: string;
  readonly companyId: string;
  readonly fullName: string;
}

/** The made-up Founder OS the dataset describes. */
export interface SeedOsData {
  readonly companies: readonly SeedCompany[];
  /** The 25 founders, in file order. */
  readonly founders: readonly SeedPerson[];
  readonly teamMembers: readonly SeedTeamMember[];
}

/** One topic of the starting list (D1), as a row of `network.topics`. */
export interface SeedTopic {
  readonly id: string;
  readonly broadName: string;
  readonly specificName: string;
  readonly example: string;
  /** True for "Something else" only (D7). */
  readonly isCatchAll: boolean;
  /** The list's fixed order: file order, "Something else" last. */
  readonly sortOrder: number;
}

/** How a been-there record came about. The words in `been_there.source`. */
export type SeedBeenThereSource = 'solved' | 'replied' | 'tapped';

/** One been-there record of the dataset, as a row of `network.been_there` with no blocker (J4). */
export interface SeedBeenThere {
  readonly id: string;
  readonly personId: string;
  readonly topicId: string;
  readonly source: SeedBeenThereSource;
  /** The middle of the record's month: the dataset gives a month, not a day. */
  readonly happenedAt: Date;
}

/** A row of `network.network_settings` the seed writes for a founder. */
export interface SeedSettings {
  readonly personId: string;
  /** The founder's own OS address: a settings row a person can use always has one. */
  readonly email: string;
  readonly slackMemberId: string | null;
  readonly bookingUrl: string | null;
  readonly videoUrl: string | null;
  /** F6 (Laura 20 Nov, L4): `none` leaves the directory to Volta's consent list. */
  readonly directoryChoice: SeedDirectoryChoice;
}

/**
 * The directory switch's three states, the words in `network_settings.directory_choice` (F6;
 * Laura 20 Nov, L4): `none` until the founder uses the switch, then `listed` or `hidden`.
 */
export type SeedDirectoryChoice = 'none' | 'listed' | 'hidden';

/**
 * One founder's answer on Volta's consent form, as a row of the stand-in `os.directory_consents`
 * (connection C11; Laura 20 Nov, L4). A founder with no row has not answered, which counts as
 * "not on the list".
 */
export interface SeedDirectoryConsent {
  readonly personId: string;
  readonly saidYes: boolean;
}

/**
 * What one company chose to show in the Founder directory (Preksha, 30 Nov), as a row of the
 * stand-in `os.company_directory_profiles`. Named by the company's name, so the same rows can be
 * written to a database seeded before they existed (`ensureSeeded`'s top-up).
 */
export interface SeedDirectoryProfile {
  readonly companyName: string;
  /** A made-up logo under `public/directory/logos/`, or null. */
  readonly logoUrl: string | null;
  /** A made-up website on the reserved `.example` domain, or null. */
  readonly websiteUrl: string | null;
  readonly showsDescription: boolean;
}

/** One founder's made-up photo (`os.people.photo_url`), named by their company and name. */
export interface SeedFounderPhoto {
  readonly companyName: string;
  readonly fullName: string;
  /** A drawn avatar under `public/directory/photos/`. */
  readonly photoUrl: string;
}

/** The three sharing choices (`docs/database.md`, section 3). */
export type SeedSharingChoice = 'with_name' | 'without_name' | 'volta_only';

/**
 * The topic a seeded blocker is posted under, in the two forms `network.post_blocker` takes: a
 * topic on the list, or a new one that the post itself adds to the list (D2, D4). The seed posts
 * one blocker of the second kind, so Volta staff have an added topic to add to the main list, rename or merge
 * (Laura 20 Nov, L5).
 */
export type SeedBlockerTopic =
  | { readonly kind: 'listed'; readonly topicId: string }
  | {
      readonly kind: 'new';
      readonly broadName: string;
      readonly specificName: string;
      /** The one-line example kept with the topic once it is added. */
      readonly example: string;
    };

/** A blocker of the seeded history, as the payload of `network.post_blocker`. */
export interface SeedBlocker {
  readonly id: string;
  /** The dataset's own key, `B01` to `B57`. */
  readonly datasetId: string;
  /** The founder who posts it. */
  readonly founderId: string;
  readonly originalText: string;
  readonly headline: string;
  readonly wording: string;
  readonly topic: SeedBlockerTopic;
  readonly sharingChoice: SeedSharingChoice;
  readonly postedAt: Date;
}

/** A seeded reply: the fact and its words, sent by `helperId` while the blocker is open. */
export interface SeedReply {
  readonly id: string;
  readonly blockerId: string;
  readonly helperId: string;
  /** The words, saved as plain text in `network.reply_texts` (G3; Laura 20 Nov, L2). */
  readonly text: string;
  readonly sentAt: Date;
}

/** A seeded call offer with a booking link (spec 04 C3). */
export interface SeedCallOffer {
  readonly id: string;
  readonly blockerId: string;
  readonly helperId: string;
  readonly bookingUrl: string;
  readonly videoUrl: string;
  /** The optional line, saved as plain text like a reply's words (G7; Laura 20 Nov, L2). */
  readonly note: string;
  readonly sentAt: Date;
}

/** A seeded ask: `helperId` was asked about the blocker in an earlier weekly email. */
export interface SeedAsk {
  readonly id: string;
  readonly blockerId: string;
  readonly helperId: string;
  /** The ISO week (UTC) of `askedAt`, from `matching.isoWeekOf` (E3). */
  readonly week: string;
  readonly askedAt: Date;
}

/** A seeded close: the founder solved their blocker and shared a "What helped?" line. */
export interface SeedClose {
  readonly blockerId: string;
  /** The founder who closes it: the one who posted it. */
  readonly founderId: string;
  readonly whatHelped: string;
  readonly closedAt: Date;
}

/** The whole seeded history, with every date worked out from one "now". */
export interface SeedHistory {
  readonly blockers: readonly SeedBlocker[];
  readonly replies: readonly SeedReply[];
  readonly callOffers: readonly SeedCallOffer[];
  readonly asks: readonly SeedAsk[];
  readonly closes: readonly SeedClose[];
}

/** How many rows the prototype's database holds, for `npm run db:reset` and the tests. */
export interface PrototypeDataCounts {
  readonly companies: number;
  readonly founders: number;
  readonly staffAndCoaches: number;
  readonly teamMembers: number;
  readonly topics: number;
  readonly pilotFounders: number;
  readonly settingsRows: number;
  /** Answers on Volta's consent form, yes or no (connection C11). */
  readonly consentAnswers: number;
  readonly beenThereRecords: number;
  readonly openBlockers: number;
  readonly closedBlockers: number;
  readonly sharedAnswers: number;
  readonly replies: number;
  readonly callOffers: number;
  readonly asks: number;
}
