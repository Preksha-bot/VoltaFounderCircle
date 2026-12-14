/**
 * PROTOTYPE ONLY. Unit tests for finding the links of a kept email.
 */

import { describe, expect, it } from 'vitest';

import { findEmailLinks } from '@/prototype/emails/email-links';

describe('findEmailLinks', () => {
  it('lists the links of the plain-text body in the order they appear', () => {
    const text = [
      'Someone could use your help.',
      'I can help: http://localhost:4330/network/board/1b2c',
      'Not this time: http://localhost:4330/email/not_this_time/abc.def',
    ].join('\n');

    expect(findEmailLinks(text, null)).toEqual([
      'http://localhost:4330/network/board/1b2c',
      'http://localhost:4330/email/not_this_time/abc.def',
    ]);
  });

  it('leaves the full stop or bracket after a link out of it', () => {
    const text = 'Open Settings (https://os.example/settings#founder-network). Thanks.';
    expect(findEmailLinks(text, null)).toEqual(['https://os.example/settings#founder-network']);
  });

  it('lists a link once when both bodies carry it', () => {
    const link = 'https://os.example/email/stop/token-1';
    expect(findEmailLinks(`Stop: ${link}`, `<a href="${link}">Stop these emails</a>`)).toEqual([
      link,
    ]);
  });

  it('adds a link only the HTML body has, with its ampersands read as a browser reads them', () => {
    const html = `<a href='https://os.example/network?tab=find&amp;topic=hiring'>Find help</a>`;
    expect(findEmailLinks('No links here.', html)).toEqual([
      'https://os.example/network?tab=find&topic=hiring',
    ]);
  });

  it('never returns an address that is not a web link', () => {
    const html = '<a href="javascript:alert(1)">x</a> <a href="data:text/html,hi">y</a>';
    expect(findEmailLinks('mailto:someone@made-up.example or ftp://files.example', html)).toEqual(
      [],
    );
  });

  it('returns nothing for an email with no links', () => {
    expect(findEmailLinks('Nothing to open this week.', null)).toEqual([]);
  });
});
