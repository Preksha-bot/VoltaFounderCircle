/**
 * Tests for the weekly email's five switches as plain data (spec 01 E-2, E-3, E-6): every name
 * sets its own field and no other, and a founder with no settings row has every switch on.
 */

import { describe, expect, it } from 'vitest';

import {
  ALL_SWITCHES_ON,
  DIGEST_PART_SWITCH_NAMES,
  DIGEST_SWITCH_NAMES,
  shownSwitch,
  SWITCH_FIELD_BY_NAME,
  switchChange,
  withSwitch,
  withTapAnswered,
} from '@/features/settings/digest-switches';

describe('the five switches of the weekly email', () => {
  it('has one switch for the whole email and one for each of its four parts (E-3)', () => {
    expect(DIGEST_SWITCH_NAMES).toEqual([
      'digest',
      'replies_part',
      'asks_part',
      'thanks_part',
      'status_part',
    ]);
  });

  it("lists the four part switches in the email's own order (E-2), without the whole-email one", () => {
    expect(DIGEST_PART_SWITCH_NAMES).toEqual([
      'replies_part',
      'asks_part',
      'thanks_part',
      'status_part',
    ]);
  });

  it('gives every switch a field of its own', () => {
    const fields = DIGEST_SWITCH_NAMES.map((name) => SWITCH_FIELD_BY_NAME[name]);

    expect(new Set(fields).size).toBe(DIGEST_SWITCH_NAMES.length);
    expect([...fields].sort()).toEqual(Object.keys(ALL_SWITCHES_ON).sort());
  });

  it('has every switch on for a founder with no settings row (E-6)', () => {
    expect(Object.values(ALL_SWITCHES_ON)).toEqual([true, true, true, true, true]);
  });
});

describe('switchChange', () => {
  it.each(DIGEST_SWITCH_NAMES)('sets the one field of "%s" and names no other', (name) => {
    expect(switchChange(name, false)).toEqual({ [SWITCH_FIELD_BY_NAME[name]]: false });
    expect(switchChange(name, true)).toEqual({ [SWITCH_FIELD_BY_NAME[name]]: true });
  });
});

describe('withSwitch', () => {
  it('returns the switches with one of them set, and does not change the ones it was given', () => {
    const shown = withSwitch(ALL_SWITCHES_ON, 'asks_part', false);

    expect(shown).toEqual({ ...ALL_SWITCHES_ON, isAsksPartOn: false });
    expect(ALL_SWITCHES_ON.isAsksPartOn).toBe(true);
  });

  it('keeps the part switches when the whole email is switched off', () => {
    const partsChosen = withSwitch(ALL_SWITCHES_ON, 'thanks_part', false);

    expect(withSwitch(partsChosen, 'digest', false)).toEqual({
      ...ALL_SWITCHES_ON,
      isThanksPartOn: false,
      isDigestOn: false,
    });
  });
});

describe('what a switch shows while a tap is being saved', () => {
  it('shows what is saved when no tap is waiting', () => {
    const saved = withSwitch(ALL_SWITCHES_ON, 'asks_part', false);

    expect(shownSwitch(saved, {}, 'asks_part')).toBe(false);
    expect(shownSwitch(saved, {}, 'digest')).toBe(true);
  });

  it('shows the tap while its save is on its way, on that switch only', () => {
    const waiting = switchChange('digest', false);

    expect(shownSwitch(ALL_SWITCHES_ON, waiting, 'digest')).toBe(false);
    expect(shownSwitch(ALL_SWITCHES_ON, waiting, 'thanks_part')).toBe(true);
  });

  it('goes back to what is saved once a refused save has answered', () => {
    const waiting = switchChange('digest', false);

    const afterRefusal = withTapAnswered(waiting, 'digest', false);

    expect(shownSwitch(ALL_SWITCHES_ON, afterRefusal, 'digest')).toBe(true);
  });

  it('keeps a later tap on the same switch waiting when an earlier one answers', () => {
    // Tapped off, then on again before the first save answered: the tap waiting is "on".
    const waiting = switchChange('status_part', true);

    const afterFirstAnswer = withTapAnswered(waiting, 'status_part', false);

    expect(afterFirstAnswer).toEqual(waiting);
    expect(
      shownSwitch(
        withSwitch(ALL_SWITCHES_ON, 'status_part', false),
        afterFirstAnswer,
        'status_part',
      ),
    ).toBe(true);
  });

  it('leaves the taps on other switches waiting when one answers', () => {
    const waiting = { ...switchChange('digest', false), ...switchChange('asks_part', false) };

    const afterAnswer = withTapAnswered(waiting, 'digest', false);

    expect(shownSwitch(ALL_SWITCHES_ON, afterAnswer, 'asks_part')).toBe(false);
    expect(shownSwitch(ALL_SWITCHES_ON, afterAnswer, 'digest')).toBe(true);
  });
});
