/**
 * The five switches of the weekly email as plain data: their names, the field each one sets, and
 * what a founder with no settings row has (spec 01 E-3, E-6; `docs/database.md`, section 5).
 *
 * Pure and client-safe: the service, the schemas and the switches on the page all use it.
 */

import type { DigestSwitchName, DigestSwitches } from './types';

/** A switch for one of the email's four parts: every switch but the one for the whole email. */
export type DigestPartSwitchName = Exclude<DigestSwitchName, 'digest'>;

/** The field of `DigestSwitches` each switch name sets. */
export const SWITCH_FIELD_BY_NAME: Readonly<Record<DigestSwitchName, keyof DigestSwitches>> = {
  digest: 'isDigestOn',
  replies_part: 'isRepliesPartOn',
  asks_part: 'isAsksPartOn',
  thanks_part: 'isThanksPartOn',
  status_part: 'isStatusPartOn',
};

/** Every switch name: the whole email first, then its parts in the email's own order (E-2). */
export const DIGEST_SWITCH_NAMES = [
  'digest',
  'replies_part',
  'asks_part',
  'thanks_part',
  'status_part',
] as const satisfies readonly DigestSwitchName[];

/** The four part switches, in the order the email shows its parts (spec 01 E-2). */
export const DIGEST_PART_SWITCH_NAMES: readonly DigestPartSwitchName[] = [
  'replies_part',
  'asks_part',
  'thanks_part',
  'status_part',
];

/**
 * What a person with no settings row has: every switch on (spec 01 E-6; `docs/database.md`,
 * section 5: "a missing row means all defaults").
 */
export const ALL_SWITCHES_ON: DigestSwitches = {
  isDigestOn: true,
  isRepliesPartOn: true,
  isAsksPartOn: true,
  isThanksPartOn: true,
  isStatusPartOn: true,
};

/** The change one tap makes: the one field of `DigestSwitches` to set, and nothing else. */
export function switchChange(name: DigestSwitchName, isOn: boolean): Partial<DigestSwitches> {
  return { [SWITCH_FIELD_BY_NAME[name]]: isOn };
}

/** Returns `switches` with one switch set and the other four as they were. */
export function withSwitch(
  switches: DigestSwitches,
  name: DigestSwitchName,
  isOn: boolean,
): DigestSwitches {
  return { ...switches, ...switchChange(name, isOn) };
}

/**
 * The taps on the page whose save has not answered yet: for each switch tapped, the position the
 * founder put it in. A switch that is not waiting is left out (or undefined).
 */
export type WaitingTaps = Partial<DigestSwitches>;

/**
 * What one switch shows on the page: the founder's tap while its save is on its way, otherwise
 * what is saved. So a refused save falls back to what is saved, never to a guess.
 */
export function shownSwitch(
  saved: DigestSwitches,
  waiting: WaitingTaps,
  name: DigestSwitchName,
): boolean {
  const field = SWITCH_FIELD_BY_NAME[name];
  return waiting[field] ?? saved[field];
}

/**
 * Takes a tap out of the waiting ones once its save has answered. A later tap on the same switch
 * that is still on its way (it holds the other position) is left waiting.
 */
export function withTapAnswered(
  waiting: WaitingTaps,
  name: DigestSwitchName,
  isOn: boolean,
): WaitingTaps {
  const field = SWITCH_FIELD_BY_NAME[name];
  return waiting[field] === isOn ? { ...waiting, [field]: undefined } : waiting;
}
