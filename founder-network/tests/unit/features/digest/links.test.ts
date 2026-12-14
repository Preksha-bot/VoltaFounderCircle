/**
 * The links of the weekly email: where each goes, how long the three signed ones work, and what
 * a code that was changed, borrowed or left too long is taken for (spec 07 A1, D1; ASSUMPTIONS
 * H2, H3; CONTRACTS, section 0 rule 8).
 */

import { describe, expect, it } from 'vitest';

import { addDays, fixedClock } from '@/lib/clock';
import { createTokenSigner } from '@/lib/signed-token';

import { emailConfirmPath, oneClickUrlOf } from '@/features/digest/link-addresses';
import { createDigestLinks, readEmailLink } from '@/features/digest/links';
import { emailLinkPayloadSchema } from '@/features/digest/schemas';

const BASE = 'http://localhost:4330';
const SENT_AT = new Date('2026-11-17T13:00:00.000Z');

const PERSON_ID = '0b1c2d3e-4f50-4a61-8b72-9c83d4e5f601';
const ASK_ID = '1b1c2d3e-4f50-4a61-8b72-9c83d4e5f602';
const OFFER_ID = '2b1c2d3e-4f50-4a61-8b72-9c83d4e5f603';

const linkSigner = createTokenSigner(Buffer.alloc(32, 7));
const otherSigner = createTokenSigner(Buffer.alloc(32, 8));
const config = { appBaseUrl: BASE };
const links = createDigestLinks({ config, linkSigner }, SENT_AT);

/** The `[action]` and `[token]` segments of a no-login link, as a page receives them. */
function segmentsOf(url: string): { action: string; token: string } {
  const [, action = '', token = ''] = /\/email\/([^/]+)\/([^/]+)$/.exec(url) ?? [];
  return { action, token };
}

function readAt(now: Date, url: string) {
  return readEmailLink({ clock: fixedClock(now), linkSigner }, segmentsOf(url));
}

describe('createDigestLinks', () => {
  it('links a page behind sign-in by its own address and nothing more', () => {
    expect(links.boardBlocker('blocker-1')).toBe(`${BASE}/network/board/blocker-1`);
    expect(links.ownBlocker('blocker-1')).toBe(`${BASE}/network/blockers/blocker-1`);
    expect(links.settings()).toBe(`${BASE}/settings#founder-network`);
  });

  it('makes each no-login link as /email/<action>/<token>, with no query string', () => {
    const made = [
      links.stop(PERSON_ID),
      links.notThisTime(PERSON_ID, ASK_ID),
      links.didYouTalk(PERSON_ID, OFFER_ID, 'not_yet'),
    ];

    expect(made.map((url) => segmentsOf(url).action)).toEqual([
      'stop',
      'not_this_time',
      'did_you_talk',
    ]);
    for (const url of made) {
      expect(url.startsWith(`${BASE}/email/`)).toBe(true);
      expect(url).not.toContain('?');
    }
  });

  it('signs what the link is for, for whom and about which one item, and nothing else', () => {
    expect(readAt(SENT_AT, links.stop(PERSON_ID))).toEqual({
      ok: true,
      payload: { purpose: 'email_link', action: 'stop', personId: PERSON_ID },
    });
    expect(readAt(SENT_AT, links.notThisTime(PERSON_ID, ASK_ID))).toEqual({
      ok: true,
      payload: {
        purpose: 'email_link',
        action: 'not_this_time',
        personId: PERSON_ID,
        askId: ASK_ID,
      },
    });
    expect(readAt(SENT_AT, links.didYouTalk(PERSON_ID, OFFER_ID, 'yes_it_helped'))).toEqual({
      ok: true,
      payload: {
        purpose: 'email_link',
        action: 'did_you_talk',
        personId: PERSON_ID,
        offerId: OFFER_ID,
        answer: 'yes_it_helped',
      },
    });
  });
});

describe('how long a no-login link works (H3)', () => {
  it('accepts an answer link until 14 days after the email was sent, and not at that moment', () => {
    const answerLinks = [
      links.notThisTime(PERSON_ID, ASK_ID),
      links.didYouTalk(PERSON_ID, OFFER_ID, 'yes'),
    ];

    for (const url of answerLinks) {
      expect(readAt(addDays(SENT_AT, 13.99), url).ok).toBe(true);
      expect(readAt(addDays(SENT_AT, 14), url)).toEqual({ ok: false, problem: 'expired' });
    }
  });

  it('accepts the stop link for 90 days', () => {
    const url = links.stop(PERSON_ID);

    expect(readAt(addDays(SENT_AT, 60), url).ok).toBe(true);
    expect(readAt(addDays(SENT_AT, 89.99), url).ok).toBe(true);
    expect(readAt(addDays(SENT_AT, 90), url)).toEqual({ ok: false, problem: 'expired' });
  });
});

describe('readEmailLink', () => {
  const stop = segmentsOf(links.stop(PERSON_ID));
  const reader = { clock: fixedClock(SENT_AT), linkSigner };
  const invalid = { ok: false, problem: 'invalid' };

  it('refuses a token with one character of its signature changed', () => {
    const [version = '', body = '', signature = ''] = stop.token.split('.');
    const changed = `${signature.startsWith('A') ? 'B' : 'A'}${signature.slice(1)}`;

    expect(
      readEmailLink(reader, { action: 'stop', token: `${version}.${body}.${changed}` }),
    ).toEqual(invalid);
  });

  it('refuses a token whose payload was rewritten for another person', () => {
    const [version = '', , signature = ''] = stop.token.split('.');
    const forgedBody = Buffer.from(
      JSON.stringify({
        p: { purpose: 'email_link', action: 'stop', personId: ASK_ID },
        e: Math.floor(addDays(SENT_AT, 90).getTime() / 1000),
      }),
    ).toString('base64url');

    expect(
      readEmailLink(reader, { action: 'stop', token: `${version}.${forgedBody}.${signature}` }),
    ).toEqual(invalid);
  });

  it('refuses a token signed with another secret', () => {
    const foreign = otherSigner.sign(
      { purpose: 'email_link', action: 'stop', personId: PERSON_ID },
      addDays(SENT_AT, 90),
    );

    expect(readEmailLink(reader, { action: 'stop', token: foreign })).toEqual(invalid);
  });

  it('refuses a genuine token used under another action', () => {
    const notThisTime = segmentsOf(links.notThisTime(PERSON_ID, ASK_ID));

    expect(readEmailLink(reader, { action: 'stop', token: notThisTime.token })).toEqual(invalid);
    expect(readEmailLink(reader, { action: 'not_this_time', token: stop.token })).toEqual(invalid);
  });

  it('refuses a token our signer made for another purpose', () => {
    const newTopicOffer = linkSigner.sign(
      { purpose: 'new_topic_offer', action: 'stop', personId: PERSON_ID },
      addDays(SENT_AT, 7),
    );

    expect(readEmailLink(reader, { action: 'stop', token: newTopicOffer })).toEqual(invalid);
  });

  it('refuses a token that carries more than a link may say', () => {
    const withExtra = linkSigner.sign(
      { purpose: 'email_link', action: 'stop', personId: PERSON_ID, askId: ASK_ID },
      addDays(SENT_AT, 90),
    );
    const withAName = linkSigner.sign(
      { purpose: 'email_link', action: 'stop', personId: 'Mei Tanaka' },
      addDays(SENT_AT, 90),
    );

    expect(readEmailLink(reader, { action: 'stop', token: withExtra })).toEqual(invalid);
    expect(readEmailLink(reader, { action: 'stop', token: withAName })).toEqual(invalid);
  });

  it('refuses an answer that is not one of the four', () => {
    const fifthAnswer = linkSigner.sign(
      {
        purpose: 'email_link',
        action: 'did_you_talk',
        personId: PERSON_ID,
        offerId: OFFER_ID,
        answer: 'maybe',
      },
      addDays(SENT_AT, 14),
    );

    expect(readEmailLink(reader, { action: 'did_you_talk', token: fifthAnswer })).toEqual(invalid);
  });

  it('refuses an action that is not one of the three, an empty token and an overlong one', () => {
    expect(readEmailLink(reader, { action: 'set_status', token: stop.token })).toEqual(invalid);
    expect(readEmailLink(reader, { action: 'stop', token: '' })).toEqual(invalid);
    expect(readEmailLink(reader, { action: 'stop', token: 'v1.'.padEnd(2000, 'a') })).toEqual(
      invalid,
    );
  });
});

describe('the payload schema', () => {
  it('accepts exactly the three shapes of CONTRACTS.md', () => {
    const shapes = [
      { purpose: 'email_link', action: 'stop', personId: PERSON_ID },
      { purpose: 'email_link', action: 'not_this_time', personId: PERSON_ID, askId: ASK_ID },
      {
        purpose: 'email_link',
        action: 'did_you_talk',
        personId: PERSON_ID,
        offerId: OFFER_ID,
        answer: 'did_not_happen',
      },
    ];

    for (const shape of shapes) expect(emailLinkPayloadSchema.parse(shape)).toEqual(shape);
  });

  it('refuses a "Not this time" link with no ask and a stop link with no person', () => {
    expect(
      emailLinkPayloadSchema.safeParse({
        purpose: 'email_link',
        action: 'not_this_time',
        personId: PERSON_ID,
      }).success,
    ).toBe(false);
    expect(
      emailLinkPayloadSchema.safeParse({ purpose: 'email_link', action: 'stop' }).success,
    ).toBe(false);
  });
});

describe('the paths', () => {
  it('builds a Confirm page path that stays under /email/ whatever the two segments hold', () => {
    expect(emailConfirmPath('stop', 'v1.abc.def')).toBe('/email/stop/v1.abc.def');
    expect(emailConfirmPath('../sign-in', 'a/b?c#d')).toBe('/email/..%2Fsign-in/a%2Fb%3Fc%23d');
    expect(emailConfirmPath('', '')).toBe('/email/-/-');
    expect(emailConfirmPath('..', '.')).toBe('/email/-/-');
  });

  it('puts the one-click address under the stop link', () => {
    expect(oneClickUrlOf(`${BASE}/email/stop/token`)).toBe(`${BASE}/email/stop/token/one-click`);
  });
});
