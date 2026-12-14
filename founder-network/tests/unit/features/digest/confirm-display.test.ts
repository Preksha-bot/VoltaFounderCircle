/**
 * What a no-login Confirm page puts on screen in each of its three states, for each of the three
 * links (F8; spec 07 A1.6, A1.10, table (b); ASSUMPTIONS H4; CONTRACTS, position 16).
 */

import { describe, expect, it } from 'vitest';

import { confirmPageDisplayOf } from '@/features/digest/confirm-display';
import { readConfirmForm, CONFIRM_FORM_FIELDS } from '@/features/digest/confirm-form';
import { emailConfirmResultPath, wasNotSaved } from '@/features/digest/link-addresses';
import type { EmailConfirmPageView, EmailLinkProblem } from '@/features/digest/types';

const HEADLINE = 'Enterprise buyer has gone quiet after a pilot';

const STOP_READY: EmailConfirmPageView = { kind: 'ready', prompt: { action: 'stop' } };
const NOT_THIS_TIME_READY: EmailConfirmPageView = {
  kind: 'ready',
  prompt: { action: 'not_this_time', headline: HEADLINE },
};

function didYouTalk(
  kind: 'ready' | 'done',
  currentAnswer: 'not_yet' | 'yes_it_helped' | null,
): EmailConfirmPageView {
  return {
    kind,
    prompt: {
      action: 'did_you_talk',
      helperFirstName: 'Mei',
      answer: 'yes_it_helped',
      currentAnswer,
    },
  };
}

describe('confirmPageDisplayOf', () => {
  it('gives a link that can still be answered its one Confirm button', () => {
    const ready = [
      [STOP_READY, 'stop'],
      [NOT_THIS_TIME_READY, 'not_this_time'],
      [didYouTalk('ready', null), 'did_you_talk'],
    ] as const;

    for (const [view, action] of ready) {
      expect(confirmPageDisplayOf(view, action).hasConfirmButton).toBe(true);
    }
  });

  it('gives an answer already on record no button, and says what is on record', () => {
    const stopped = confirmPageDisplayOf({ kind: 'done', prompt: { action: 'stop' } }, 'stop');
    const passed = confirmPageDisplayOf(
      { kind: 'done', prompt: { action: 'not_this_time', headline: HEADLINE } },
      'not_this_time',
    );
    const answered = confirmPageDisplayOf(didYouTalk('done', 'yes_it_helped'), 'did_you_talk');

    expect(stopped).toMatchObject({ title: 'Stop these emails', hasConfirmButton: false });
    expect(stopped.line).toContain('is stopped');
    expect(passed).toMatchObject({ title: 'Not this time', hasConfirmButton: false });
    expect(passed.line).toContain(HEADLINE);
    expect(answered).toMatchObject({
      title: 'Did you and Mei talk?',
      line: 'Your answer is saved: Yes, it helped.',
      hasConfirmButton: false,
    });
  });

  it('shows "Not this time" with the headline the email already showed', () => {
    const display = confirmPageDisplayOf(NOT_THIS_TIME_READY, 'not_this_time');

    expect(display.title).toBe('Not this time');
    expect(display.line).toContain(HEADLINE);
  });

  it('shows the choice of a "Did you and … talk?" link again above Confirm', () => {
    const display = confirmPageDisplayOf(didYouTalk('ready', null), 'did_you_talk');

    expect(display.title).toBe('Did you and Mei talk?');
    expect(display.line).toBe('Your answer: Yes, it helped. Press Confirm to save it.');
  });

  it('names the earlier answer a later link would replace', () => {
    const display = confirmPageDisplayOf(didYouTalk('ready', 'not_yet'), 'did_you_talk');

    expect(display.line).toContain('Yes, it helped');
    expect(display.line).toContain('in place of "Not yet"');
  });

  it('gives a link that cannot be used a plain title and line, and no button', () => {
    const problems: readonly EmailLinkProblem[] = [
      'invalid',
      'expired',
      'closed',
      'already_helping',
    ];

    const displays = problems.map((problem) =>
      confirmPageDisplayOf({ kind: 'not_usable', problem }, 'not_this_time'),
    );

    for (const display of displays) {
      expect(display.hasConfirmButton).toBe(false);
      expect(display.title.length).toBeGreaterThan(0);
      expect(display.line.length).toBeGreaterThan(0);
    }
    expect(new Set(displays.map((display) => display.title)).size).toBe(problems.length);
  });

  it('leads the sign-in link to Settings for the stop link and to the network page for an answer', () => {
    expect(confirmPageDisplayOf(STOP_READY, 'stop').signInReturnTo).toBe(
      '/settings#founder-network',
    );
    expect(confirmPageDisplayOf(NOT_THIS_TIME_READY, 'not_this_time').signInReturnTo).toBe(
      '/network',
    );
    expect(confirmPageDisplayOf(didYouTalk('ready', null), 'did_you_talk').signInReturnTo).toBe(
      '/network',
    );
  });

  it('picks the sign-in link of an unreadable link by the word in its address', () => {
    const unusable: EmailConfirmPageView = { kind: 'not_usable', problem: 'expired' };

    expect(confirmPageDisplayOf(unusable, 'stop').signInReturnTo).toBe('/settings#founder-network');
    expect(confirmPageDisplayOf(unusable, 'anything else').signInReturnTo).toBe('/network');
  });

  it('tells the holder of a stop link that cannot be used where the email is stopped, not where to answer', () => {
    for (const problem of ['invalid', 'expired'] as const) {
      const stop = confirmPageDisplayOf({ kind: 'not_usable', problem }, 'stop');
      const answer = confirmPageDisplayOf({ kind: 'not_usable', problem }, 'not_this_time');

      expect(stop.title).toBe(answer.title);
      expect(stop.line).toContain('stop the email in Settings');
      expect(stop.line).not.toContain('answer');
      expect(answer.line).toContain('answer there');
      expect(stop.hasConfirmButton).toBe(false);
    }
  });
});

describe('the Confirm form', () => {
  function formWith(fields: Readonly<Record<string, string | Blob>>): FormData {
    const formData = new FormData();
    for (const [name, value] of Object.entries(fields)) formData.set(name, value);
    return formData;
  }

  it('reads the two segments of the address back from its two hidden fields', () => {
    const formData = formWith({
      [CONFIRM_FORM_FIELDS.action]: 'stop',
      [CONFIRM_FORM_FIELDS.token]: 'v1.body.signature',
    });

    expect(readConfirmForm(formData)).toEqual({ action: 'stop', token: 'v1.body.signature' });
  });

  it('reads a field that is missing, or was sent as a file, as empty text', () => {
    const formData = formWith({ [CONFIRM_FORM_FIELDS.token]: new Blob(['v1.body.signature']) });

    expect(readConfirmForm(formData)).toEqual({ action: '', token: '' });
  });

  it('does not name a field "action", which would hide the form\'s own action', () => {
    expect(Object.values(CONFIRM_FORM_FIELDS)).not.toContain('action');
  });
});

describe('where Confirm sends the browser back to', () => {
  it('returns to the same Confirm page after a save', () => {
    expect(emailConfirmResultPath('stop', 'v1.body.signature', true)).toBe(
      '/email/stop/v1.body.signature',
    );
  });

  it('marks the address after a Confirm that did not save, and the page reads the mark', () => {
    const path = emailConfirmResultPath('stop', 'v1.body.signature', false);
    const query = Object.fromEntries(new URL(path, 'http://confirm.invalid').searchParams);

    expect(path).toBe('/email/stop/v1.body.signature?notSaved=1');
    expect(wasNotSaved(query)).toBe(true);
    expect(wasNotSaved({})).toBe(false);
    expect(wasNotSaved({ notSaved: ['1', '1'] })).toBe(false);
  });

  it('stays on this site and under /email/ whatever a form sent as the two segments', () => {
    const hostile = [
      ['//elsewhere.example', 'x'],
      ['..', '..'],
      ['', ''],
      ['stop/../../network', 'a?b#c'],
      ['https://elsewhere.example', '\\\\elsewhere.example'],
    ] as const;

    for (const [action, token] of hostile) {
      const resolved = new URL(
        emailConfirmResultPath(action, token, false),
        'http://confirm.invalid',
      );

      expect(resolved.origin).toBe('http://confirm.invalid');
      expect(resolved.pathname.startsWith('/email/')).toBe(true);
      expect(resolved.pathname.split('/')).toHaveLength(4);
    }
  });
});
