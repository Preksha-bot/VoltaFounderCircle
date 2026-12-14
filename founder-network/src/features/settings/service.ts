/**
 * The settings feature's use cases (F8, F13; connection C9; spec 01 a.6; spec 07 A1.3, A3).
 *
 * This feature is the ONLY writer of `network.network_settings`. Every other feature that needs
 * a switch or a contact detail calls a function here.
 *
 * Who may have settings: a founder the network is switched on for (I3). Every function a
 * signed-in person calls checks that first, with the same check the pages and Server Actions
 * use, so a caller from another feature gets the same answer as one from the Settings page.
 * The row rules are the access control: if they hide the row although the check passed (the
 * pilot list changed during the request), the write changes nothing and is reported as
 * `network_not_enabled`.
 *
 * Not in the drafts: staff and coaches get no settings row through this feature, although the
 * database would give them one. The weekly email, the hand-off and the directory are for
 * founders only (spec 01 E-2, P-10), so there is nothing for such a row to hold.
 *
 * The directory (F6; Laura 20 Nov, L4) starts from Volta's consent list (connection C11). This
 * feature reads the founder's OWN answer on that list, as the founder, and never anyone else's;
 * it never writes the list. What it writes is the founder's own choice, `listed` or `hidden`.
 *
 * Privacy rule 6: an email address, a Slack member ID and a link never go into a log line. This
 * file logs nothing.
 */

import 'server-only';

import { accessError, checkAccess } from '@/app-context/access';
import { asPerson, asService } from '@/app-context/database';
import type { AppContext, PersonContext } from '@/app-context/types';
import { readOwnDirectoryConsent } from '@/connections/os/os-data';
import type { SqlExecutor } from '@/db/types';
import { listMyBeenThere } from '@/features/board';
import { appError, type AppError } from '@/lib/errors';
import { err, ok, type Result } from '@/lib/result';

import { contactDetailsErrorFromDatabase, parseContactDetailsInput } from './contact-validation';
import { settingsCopy } from './copy';
import { ALL_SWITCHES_ON, switchChange } from './digest-switches';
import { directoryChoiceForTap, directoryListing } from './directory-listing';
import {
  ensureMySettings,
  selectDigestSwitches,
  switchDigestOff,
  updateContactDetails as saveContactDetails,
  updateDigestSwitches,
  updateDirectoryChoice,
} from './repository';
import { digestPreferencesInputSchema, personIdSchema, stopDigestInputSchema } from './schemas';
import type {
  ContactDetails,
  DigestPreferences,
  DigestPreferencesInput,
  DigestSwitches,
  NetworkSettings,
  NetworkSettingsSectionView,
  SetDigestSwitchInput,
  SetDirectoryListingInput,
  StopDigestInput,
  StopDigestOutcome,
  UpdateContactDetailsInput,
} from './types';

/**
 * The row rules hid the person's row from a write although the access check passed. Reported
 * with the database's own token for "not on the pilot list".
 */
const NO_SETTINGS_ROW: AppError = accessError('network_not_enabled');

/**
 * Says why this person may not have settings, or null when they may: the off switch must be
 * unset and they must be a founder on the pilot list (I3; spec 08 H6).
 */
function settingsRefusal(ctx: PersonContext): AppError | null {
  const refusal = checkAccess('founder_with_network', ctx.config.isNetworkEnabled, ctx.person);
  return refusal === null ? null : accessError(refusal);
}

/**
 * Reads the caller's whole settings in the transaction it is given: their row, made first if they
 * have none, and how the directory switch stands for them (F6; Laura 20 Nov, L4). The consent
 * list is read in the same transaction as the row, so the two cannot be from different moments.
 *
 * @returns null when the database gives the caller no row (no network access).
 */
async function readMySettings(sql: SqlExecutor): Promise<NetworkSettings | null> {
  const stored = await ensureMySettings(sql);
  if (stored === null) return null;
  const isOnConsentList = await readOwnDirectoryConsent(sql);
  return {
    switches: stored.switches,
    contact: stored.contact,
    directory: directoryListing(stored.directoryChoice, isOnConsentList),
  };
}

/**
 * Loads the Founders Circle's section of the Settings page (C9), or null when the section is not
 * shown to this person.
 *
 * WHO: any signed-in person; the stand-in Settings page calls it with the context from
 * `requirePerson('/settings')`.
 *
 * Rules:
 * - Null when the off switch is set, or the person is not a founder who has the network
 *   (`checkAccess('founder_with_network', …)`; I3, spec 08 H6).
 * - Calls `network.ensure_my_settings()` first, so the row exists with the defaults and the
 *   founder's OS email (`docs/database.md`, section 7). All five switches start on (spec 01
 *   E-6).
 * - F6 (Laura 20 Nov, L4): `settings.directory` says how the directory switch stands. `choice`
 *   is the row's `directory_choice` (`none` until the founder uses the switch);
 *   `isOnConsentList` comes from `readOwnDirectoryConsent(sql)` (`src/connections/os/os-data.ts`,
 *   connection C11), read in the same transaction; `isListed` is `choice === 'listed'`, or
 *   `choice === 'none'` and on the consent list. So a founder on Volta's consent list starts
 *   shown, and one not on it starts hidden.
 * - `beenThere` comes from `board.listMyBeenThere(ctx)` (spec 03 R4).
 * - G14: `isSlackLinkAvailable` is whether Volta's Slack workspace ID is set.
 *
 * Writes: `network.network_settings` (only the row `ensure_my_settings` creates or completes).
 */
export async function getNetworkSettingsSection(
  ctx: PersonContext,
): Promise<NetworkSettingsSectionView | null> {
  if (settingsRefusal(ctx) !== null) return null;
  const settings = await asPerson(ctx, readMySettings);
  if (settings === null) return null;
  const beenThere = await listMyBeenThere(ctx);
  return {
    settings,
    beenThere,
    isSlackLinkAvailable: ctx.config.slackTeamId !== null,
  };
}

/**
 * Flips one switch of the weekly email (spec 01 E-3, G-16).
 *
 * WHO: a founder who has the network, for their own row.
 *
 * Rules:
 * - One tap saves; no confirm (standards, section 5). Setting a switch to the value it already
 *   has is not an error.
 * - Only the switch named changes. The other four stay as they are.
 * - Spec 07 A3.11: nothing else is needed for it to apply to the very next digest, because the
 *   digest job reads the switches when it sends.
 * - `ensure_my_settings()` runs first in the same transaction.
 *
 * Reasons (code `not_allowed`): `network_off`, `founders_only`, `network_not_enabled`.
 *
 * @returns all five switches as they now are.
 *
 * Writes: `network.network_settings`.
 */
export async function setDigestSwitch(
  ctx: PersonContext,
  input: SetDigestSwitchInput,
): Promise<Result<DigestSwitches>> {
  const refusal = settingsRefusal(ctx);
  if (refusal !== null) return err(refusal);

  const switches = await asPerson(ctx, async (sql) => {
    await ensureMySettings(sql);
    return updateDigestSwitches(sql, ctx.person.personId, switchChange(input.name, input.isOn));
  });
  return switches === null ? err(NO_SETTINGS_ROW) : ok(switches);
}

/**
 * Reads how a founder they helped can reach this founder, for the reply and call-offer forms
 * (spec 04 M4, C3, C4).
 *
 * WHO: a founder who has the network. Called by the help feature.
 *
 * Calls `network.ensure_my_settings()`, so afterwards the founder has a row with an email
 * address and can send help (`helper_contact_details_missing` otherwise).
 *
 * @returns null when the caller is not a founder who has the network, or the off switch is set
 *   (no row is made for them).
 *
 * Writes: `network.network_settings` (only what `ensure_my_settings` creates or completes).
 */
export async function getMyContactDetails(ctx: PersonContext): Promise<ContactDetails | null> {
  if (settingsRefusal(ctx) !== null) return null;
  const settings = await asPerson(ctx, ensureMySettings);
  return settings?.contact ?? null;
}

/**
 * Changes how a founder they helped can reach this founder (spec 04 M6; G12).
 *
 * WHO: a founder who has the network, for their own row. Called by this feature's own Server
 * Action, and by `help.sendReply` and `help.offerCall` when the helper changed a detail on the
 * form. Because another feature calls it, it validates its input ITSELF and does not rely on the
 * caller's schema.
 *
 * Rules:
 * - Only the fields present in the input change. Text is trimmed; a blank optional field is
 *   saved as null.
 * - Email: must look like one (one `@`, no spaces, 3 to 254 characters) and cannot be cleared.
 * - Slack member ID: `U…` or `W…` and capitals and digits only, never a display name or "@name"
 *   (spec 07 A2.4; G18).
 * - Booking and video links: `http://` or `https://` only, up to 500 characters. There is no
 *   phone number (G17).
 * - Not in the drafts: an email address or a link that carries a control character is refused
 *   like any other bad value. The database cannot store one of them (NUL) at all, so without
 *   the check a forged request could make this function throw instead of answer.
 * - All or nothing: when one field is refused, none of the others is saved.
 * - `ensure_my_settings()` runs first in the same transaction.
 *
 * Reasons (all code `invalid_input`): `email_invalid`, `slack_member_id_invalid`,
 * `booking_url_invalid`, `video_url_invalid`, each with a message that says what to change; the
 * first field at fault in the form's order is the one reported. The database's own constraint
 * names (`network_settings_…`) are translated into the same four. Also (code `not_allowed`):
 * `network_off`, `founders_only`, `network_not_enabled`.
 *
 * @returns the contact details as they now are.
 *
 * Writes: `network.network_settings`.
 */
export async function updateContactDetails(
  ctx: PersonContext,
  input: UpdateContactDetailsInput,
): Promise<Result<ContactDetails>> {
  const refusal = settingsRefusal(ctx);
  if (refusal !== null) return err(refusal);

  const parsed = parseContactDetailsInput(input);
  if (!parsed.ok) return parsed;

  try {
    const contact = await asPerson(ctx, async (sql) => {
      await ensureMySettings(sql);
      return saveContactDetails(sql, ctx.person.personId, parsed.value);
    });
    return contact === null ? err(NO_SETTINGS_ROW) : ok(contact);
  } catch (error) {
    const refused = contactDetailsErrorFromDatabase(error);
    if (refused === undefined) throw error;
    return err(refused);
  }
}

/**
 * Lists the founder in the Founder directory, or takes them off it (F6; spec 01 P-10; Laura 20
 * Nov, L4).
 *
 * WHO: a founder who has the network, for their own row.
 *
 * Rules:
 * - The switch starts where Volta's consent list puts it (see `getNetworkSettingsSection`). A
 *   tap is the founder's own choice and is saved as one: `directory_choice` becomes `listed` for
 *   `isListed: true` and `hidden` for `isListed: false`, whatever the consent list says. A
 *   founder on the list can switch off; one not on it can switch on. Nothing sets the choice
 *   back to `none`.
 * - One tap saves. It takes effect at once: the directory is read through
 *   `network.directory_entries`. `ensure_my_settings()` runs first in the same transaction.
 * - Never writes the consent list: that is Volta's record of a form (C11).
 *
 * Reasons (code `not_allowed`): `network_off`, `founders_only`, `network_not_enabled`.
 *
 * @returns whether they are now listed.
 *
 * Writes: `network.network_settings`.
 */
export async function setDirectoryListing(
  ctx: PersonContext,
  input: SetDirectoryListingInput,
): Promise<Result<boolean>> {
  const refusal = settingsRefusal(ctx);
  if (refusal !== null) return err(refusal);

  const choice = await asPerson(ctx, async (sql) => {
    await ensureMySettings(sql);
    return updateDirectoryChoice(sql, ctx.person.personId, directoryChoiceForTap(input.isListed));
  });
  return choice === null ? err(NO_SETTINGS_ROW) : ok(choice === 'listed');
}

/**
 * Switches the whole weekly email off for one person: what "Stop these emails" does (spec 07
 * A1.3, A3.10, D2; H5).
 *
 * WHO: nobody is signed in. Called ONLY by `digest.confirmEmailLink`, after it has verified the
 * signed link that names the person. Runs as the service (`asService`).
 *
 * Rules:
 * - It works for a person who has no settings row yet: the statement of `docs/database.md`
 *   section 7 (`insert … on conflict (person_id) do update set is_digest_on = false`).
 * - Spec 07 A1.9: a repeat changes nothing and returns `wasAlreadyOff: true`.
 * - Only the whole-email switch changes. The four part switches, the contact details and the
 *   directory choice stay as they are (a row this call creates has the choice `none`).
 * - I4: the off switch is NOT applied. The link is a promise printed in an email that was
 *   already delivered, so it works while the feature is hidden.
 *
 * Reasons: none a person can cause. An id that is not a sign-in id at all, which a verified
 * link never carries, is refused as `invalid_input` / `person_id_invalid` and nothing is
 * written.
 *
 * Writes: `network.network_settings`. Never signs anyone in and never returns anything about the
 * person (spec 07 A1.10).
 */
export async function stopDigest(
  ctx: AppContext,
  input: StopDigestInput,
): Promise<Result<StopDigestOutcome>> {
  const parsed = stopDigestInputSchema.safeParse(input);
  if (!parsed.success) {
    return err(appError('invalid_input', 'person_id_invalid', settingsCopy.invalidInput));
  }
  const wasSwitchedOff = await asService(ctx, (sql) => switchDigestOff(sql, parsed.data.personId));
  return ok({ wasAlreadyOff: !wasSwitchedOff });
}

/**
 * Reads the switches of several people at once, for the weekly job (spec 07 A3.11).
 *
 * WHO: the scheduled jobs. Runs as the service. Called by `digest.runWeeklyDigest` and by
 * `matching.recordAsksForWeek` (a founder with the whole email or the asks part off is not
 * asked: spec 06 M11b). Also called by `digest.getEmailConfirmPage`, for the one person a
 * verified "Stop these emails" link names, to tell whether the email is already stopped.
 *
 * @returns one entry per id given, in the same order. A person with no row gets every switch on
 *   (`docs/database.md`, section 5: "a missing row means all defaults"); so does an id that is
 *   not a sign-in id, which can have no row.
 *
 * Uses: `network.network_settings` (read, one statement). It returns switches only: never an
 * email address.
 */
export async function listDigestPreferencesForJob(
  ctx: AppContext,
  input: DigestPreferencesInput,
): Promise<DigestPreferences[]> {
  const { personIds } = digestPreferencesInputSchema.parse(input);
  // The database would raise an error on text that is not a uuid, so such an id is not asked
  // about. Lower case, because that is how the database gives an id back.
  const knownIds = new Set(
    personIds
      .filter((personId) => personIdSchema.safeParse(personId).success)
      .map((personId) => personId.toLowerCase()),
  );
  const saved = await asService(ctx, (sql) => selectDigestSwitches(sql, [...knownIds]));
  const switchesByPersonId = new Map(saved.map((entry) => [entry.personId, entry.switches]));
  return personIds.map((personId) => ({
    personId,
    switches: switchesByPersonId.get(personId.toLowerCase()) ?? ALL_SWITCHES_ON,
  }));
}
