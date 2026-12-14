/**
 * SQL for `network.network_settings`, and the mapping from its rows to the settings types (F8,
 * F13; `docs/database.md`, sections 5 and 7).
 *
 * This feature is the table's only writer. A signed-in person can read and change their own row
 * and no other: the row rules decide that, not this file. Every statement here still names the
 * person, so a statement can never be read as "all rows".
 *
 * Every statement is fixed text. What a caller supplies is passed as a parameter, and "leave
 * this column as it is" is a parameter too, never a different statement.
 */

import 'server-only';

import type { SqlExecutor } from '@/db/types';

import { isDirectoryChoice, type OwnDirectoryChoice } from './directory-listing';
import type {
  ContactDetails,
  DigestPreferences,
  DigestSwitches,
  DirectoryChoice,
  UpdateContactDetailsInput,
} from './types';

/**
 * A person's own settings row as the database holds it. It becomes a `NetworkSettings` once the
 * service has read whether they are on Volta's consent list (C11), which is not on this row.
 */
export interface StoredSettings {
  readonly switches: DigestSwitches;
  readonly contact: ContactDetails;
  /** F6: `none` until the founder uses the directory switch, then `listed` or `hidden`. */
  readonly directoryChoice: DirectoryChoice;
}

interface SwitchesRow {
  is_digest_on: boolean;
  is_replies_part_on: boolean;
  is_asks_part_on: boolean;
  is_thanks_part_on: boolean;
  is_status_part_on: boolean;
}

interface ContactRow {
  /** Null only on a row the no-login stop action made, which no signed-in person can read. */
  email: string | null;
  slack_member_id: string | null;
  booking_url: string | null;
  video_url: string | null;
}

interface DirectoryChoiceRow {
  /** `none`, `listed` or `hidden` (`network_settings_directory_choice_is_known`). */
  directory_choice: string;
}

interface SettingsRow extends SwitchesRow, ContactRow, DirectoryChoiceRow {}

// The two fragments below are constants of this file, never input.

const SWITCH_COLUMNS = `s.is_digest_on, s.is_replies_part_on, s.is_asks_part_on,
                        s.is_thanks_part_on, s.is_status_part_on`;

const CONTACT_COLUMNS = `s.email, s.slack_member_id, s.booking_url, s.video_url`;

function toSwitches(row: SwitchesRow): DigestSwitches {
  return {
    isDigestOn: row.is_digest_on,
    isRepliesPartOn: row.is_replies_part_on,
    isAsksPartOn: row.is_asks_part_on,
    isThanksPartOn: row.is_thanks_part_on,
    isStatusPartOn: row.is_status_part_on,
  };
}

function toContact(row: ContactRow): ContactDetails {
  if (row.email === null) {
    // `network.ensure_my_settings()` fills the address in before a person can read their row,
    // and the row rule refuses a person's write without one. So this is a schema that moved on.
    throw new Error('A settings row read by its own person has no email address.');
  }
  return {
    email: row.email,
    slackMemberId: row.slack_member_id,
    bookingUrl: row.booking_url,
    videoUrl: row.video_url,
  };
}

function toDirectoryChoice(row: DirectoryChoiceRow): DirectoryChoice {
  if (!isDirectoryChoice(row.directory_choice)) {
    // The database's own check allows three words only. So this is a schema that moved on.
    throw new Error('A settings row holds a directory choice this code does not know.');
  }
  return row.directory_choice;
}

function toStoredSettings(row: SettingsRow): StoredSettings {
  return {
    switches: toSwitches(row),
    contact: toContact(row),
    directoryChoice: toDirectoryChoice(row),
  };
}

/** The pair of parameters that says "set this column to this value" or "leave it as it is". */
function columnChange(value: string | null | undefined): [boolean, string | null] {
  return [value !== undefined, value ?? null];
}

/**
 * Returns the caller's settings row, creating it first if they have none
 * (`network.ensure_my_settings()`: the defaults and their OS email address).
 *
 * @returns null when the caller may not have settings: the database gives a row only to someone
 *   with network access.
 */
export async function ensureMySettings(sql: SqlExecutor): Promise<StoredSettings | null> {
  const [row] = await sql.query<SettingsRow>(
    `select ${SWITCH_COLUMNS}, ${CONTACT_COLUMNS}, s.directory_choice
     from network.ensure_my_settings() s`,
  );
  return row === undefined ? null : toStoredSettings(row);
}

/**
 * Sets the switches named in `changes` on one person's row and leaves the others as they are.
 *
 * @returns all five switches as they now are, or null when no row was changed (the person has
 *   none they may write).
 */
export async function updateDigestSwitches(
  sql: SqlExecutor,
  personId: string,
  changes: Partial<DigestSwitches>,
): Promise<DigestSwitches | null> {
  const [row] = await sql.query<SwitchesRow>(
    `update network.network_settings as s
     set is_digest_on = coalesce($2::boolean, s.is_digest_on),
         is_replies_part_on = coalesce($3::boolean, s.is_replies_part_on),
         is_asks_part_on = coalesce($4::boolean, s.is_asks_part_on),
         is_thanks_part_on = coalesce($5::boolean, s.is_thanks_part_on),
         is_status_part_on = coalesce($6::boolean, s.is_status_part_on)
     where s.person_id = $1
     returning ${SWITCH_COLUMNS}`,
    [
      personId,
      changes.isDigestOn ?? null,
      changes.isRepliesPartOn ?? null,
      changes.isAsksPartOn ?? null,
      changes.isThanksPartOn ?? null,
      changes.isStatusPartOn ?? null,
    ],
  );
  return row === undefined ? null : toSwitches(row);
}

/**
 * Sets the contact details present in `changes` on one person's row. A field that is left out
 * stays as it is; null clears an optional field. The values must already be validated: the
 * database's own constraints are the backstop and raise by name.
 *
 * @returns the contact details as they now are, or null when no row was changed.
 */
export async function updateContactDetails(
  sql: SqlExecutor,
  personId: string,
  changes: UpdateContactDetailsInput,
): Promise<ContactDetails | null> {
  const [row] = await sql.query<ContactRow>(
    `update network.network_settings as s
     set email = coalesce($2::text, s.email),
         slack_member_id = case when $3::boolean then $4::text else s.slack_member_id end,
         booking_url = case when $5::boolean then $6::text else s.booking_url end,
         video_url = case when $7::boolean then $8::text else s.video_url end
     where s.person_id = $1
     returning ${CONTACT_COLUMNS}`,
    [
      personId,
      changes.email ?? null,
      ...columnChange(changes.slackMemberId),
      ...columnChange(changes.bookingUrl),
      ...columnChange(changes.videoUrl),
    ],
  );
  return row === undefined ? null : toContact(row);
}

/**
 * Saves one person's own choice about the Founder directory: `listed` or `hidden` (F6; Laura 20
 * Nov, L4). The statement of `docs/database.md`, section 7. It cannot save `none`: a tap is the
 * founder's own choice, and nothing hands the decision back to Volta's consent list.
 *
 * @returns the choice as it now is, or null when no row was changed.
 */
export async function updateDirectoryChoice(
  sql: SqlExecutor,
  personId: string,
  choice: OwnDirectoryChoice,
): Promise<DirectoryChoice | null> {
  const [row] = await sql.query<DirectoryChoiceRow>(
    `update network.network_settings as s
     set directory_choice = $2
     where s.person_id = $1
     returning s.directory_choice`,
    [personId, choice],
  );
  return row === undefined ? null : toDirectoryChoice(row);
}

/**
 * Switches the whole weekly email off for one person, as the service (spec 07 A1.3). It works
 * for a person with no row yet: that row is made with the defaults and no email address
 * (`docs/database.md`, section 7). Only `is_digest_on` is ever set: a row this statement makes
 * has no directory choice (`none`), so Volta's consent list goes on deciding (F6).
 *
 * A row whose email is already off is not touched at all, so a repeat changes nothing (A1.9).
 *
 * @returns true when this call switched the email off, false when it was off already.
 */
export async function switchDigestOff(sql: SqlExecutor, personId: string): Promise<boolean> {
  const rows = await sql.query<{ person_id: string }>(
    `insert into network.network_settings as s (person_id, is_digest_on)
     values ($1, false)
     on conflict (person_id) do update
       set is_digest_on = false
       where s.is_digest_on
     returning s.person_id`,
    [personId],
  );
  return rows.length > 0;
}

/**
 * Reads the switches of the given people in one statement, as the service. A person with no row
 * is not in the result. Switches only: no contact detail is selected.
 */
export async function selectDigestSwitches(
  sql: SqlExecutor,
  personIds: readonly string[],
): Promise<DigestPreferences[]> {
  if (personIds.length === 0) return [];
  const rows = await sql.query<SwitchesRow & { person_id: string }>(
    `select s.person_id, ${SWITCH_COLUMNS}
     from network.network_settings s
     where s.person_id = any($1::uuid[])`,
    [personIds],
  );
  return rows.map((row) => ({ personId: row.person_id, switches: toSwitches(row) }));
}
