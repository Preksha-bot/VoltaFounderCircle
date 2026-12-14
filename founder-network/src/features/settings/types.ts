/**
 * The settings feature's domain types (F8, F13; connection C9; spec 01 a.6; spec 07 A3;
 * ASSUMPTIONS F6, G12, G14, H5).
 *
 * One row of `network.network_settings` per person: the weekly email's switches, how a founder
 * they helped can reach them, and their own choice about the directory. A missing row means all
 * defaults (`docs/database.md`, section 5).
 */

import type { BeenThereTopic } from '@/features/board';

/**
 * The five switches of the weekly email (spec 01 E-3): one for the whole email and one for each
 * of its four parts. All on by default (spec 01 E-6).
 */
export interface DigestSwitches {
  /** The whole weekly email. Off also means no asks are sent to this founder. */
  readonly isDigestOn: boolean;
  /** Part 1: replies and call offers received, and "Did you and … talk?". */
  readonly isRepliesPartOn: boolean;
  /** Part 2: asks. Off also takes the founder out of matching. */
  readonly isAsksPartOn: boolean;
  /** Part 3: thank-yous. */
  readonly isThanksPartOn: boolean;
  /** Part 4: their blockers waiting for a status. */
  readonly isStatusPartOn: boolean;
}

/** The name of one switch, as a Server Action receives it. */
export type DigestSwitchName =
  'digest' | 'replies_part' | 'asks_part' | 'thanks_part' | 'status_part';

/** How a founder this person helped can reach them (G12; spec 04 M4, C3, C4). */
export interface ContactDetails {
  /** Their address, from the OS unless they changed it. Never empty. */
  readonly email: string;
  /**
   * Their Slack member ID (`U…` or `W…`), never a display name (spec 07 A2.4). Null if not held.
   * G18: the founder pastes it into Settings once (spec 07 G3, route a); there is no member-list
   * import and no "Slack name" field.
   */
  readonly slackMemberId: string | null;
  /** Their booking link, `http(s)://` only. Null if they have none. */
  readonly bookingUrl: string | null;
  /**
   * Their usual video link, `http(s)://` only. Null if they have none. G17: "how to talk" is a
   * video link only; a phone number is not stored here or on a call offer.
   */
  readonly videoUrl: string | null;
}

/**
 * A founder's own choice about the Founder directory. The words in
 * `network_settings.directory_choice` (F6; Laura 20 Nov, L4).
 *
 * `none`: they have not used the switch, so Volta's consent list decides. `listed` and `hidden`:
 * they switched themselves on or off, and that stands whatever the consent list says.
 */
export type DirectoryChoice = 'none' | 'listed' | 'hidden';

/** How the directory switch stands for one founder, and why (F6). */
export interface DirectoryListing {
  readonly choice: DirectoryChoice;
  /**
   * Connection C11: whether they said yes on Volta's consent form. It decides only while
   * `choice` is `none`.
   */
  readonly isOnConsentList: boolean;
  /**
   * Whether they are in the directory now, which is what the switch shows: `choice` is `listed`,
   * or it is `none` and they are on the consent list. Their name and company are shown.
   */
  readonly isListed: boolean;
}

/** A person's whole settings row. */
export interface NetworkSettings {
  readonly switches: DigestSwitches;
  readonly contact: ContactDetails;
  /**
   * F6: the Founder directory. A founder on Volta's consent list starts shown and can switch
   * off; one not on it starts hidden and can switch on.
   */
  readonly directory: DirectoryListing;
}

/** Everything the Founders Circle's section of the Settings page shows (C9). */
export interface NetworkSettingsSectionView {
  readonly settings: NetworkSettings;
  /** The founder's been-there list, from `board.listMyBeenThere` (spec 03 R4). */
  readonly beenThere: readonly BeenThereTopic[];
  /**
   * G14: whether Volta's Slack workspace ID is set (`ctx.config.slackTeamId`). Without it no
   * Slack button can be shown to anyone, whatever member ID is saved.
   */
  readonly isSlackLinkAvailable: boolean;
}

/** Input of `setDigestSwitch`: one switch, flipped by one tap. */
export interface SetDigestSwitchInput {
  readonly name: DigestSwitchName;
  readonly isOn: boolean;
}

/**
 * Input of `updateContactDetails`. A field that is left out stays as it is. `null` clears a
 * field; the email address cannot be cleared.
 */
export interface UpdateContactDetailsInput {
  readonly email?: string;
  readonly slackMemberId?: string | null;
  readonly bookingUrl?: string | null;
  readonly videoUrl?: string | null;
}

/** Input of `setDirectoryListing`: one tap on the switch. */
export interface SetDirectoryListingInput {
  /** True saves the choice `listed`, false saves `hidden`. Nothing saves `none` again. */
  readonly isListed: boolean;
}

/** Input of `stopDigest`: the person a verified "Stop these emails" link stands for. */
export interface StopDigestInput {
  readonly personId: string;
}

/** What `stopDigest` gives back. */
export interface StopDigestOutcome {
  /** True when the whole email was already off (a repeated Confirm: spec 07 A1.9). */
  readonly wasAlreadyOff: boolean;
}

/** Input of `listDigestPreferencesForJob`. */
export interface DigestPreferencesInput {
  readonly personIds: readonly string[];
}

/** One person's switches as a job reads them at the moment it sends (spec 07 A3.11). */
export interface DigestPreferences {
  readonly personId: string;
  /** All on when the person has no settings row yet. */
  readonly switches: DigestSwitches;
}
