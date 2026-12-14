/**
 * Tests for the `returnTo` check: a path on this site passes, everything else falls back, so the
 * sign-in page cannot be used to send a founder to another site.
 */

import { describe, expect, it } from 'vitest';

import { DEFAULT_RETURN_TO, safeReturnTo, signInUrl } from '@/app-context/return-to';

describe('safeReturnTo', () => {
  it.each([
    '/network',
    '/network?tab=help&topic=first-customer',
    '/network/blockers/5b0c2a8e-7d0f-4c1b-9a53-1f1f6f0e2a11',
    '/settings#digest',
    '/',
  ])('keeps the local path %j', (path) => {
    expect(safeReturnTo(path)).toBe(path);
  });

  it.each([
    ['another site', 'https://evil.example/network'],
    ['another site without a scheme', '//evil.example/network'],
    ['a backslash that browsers read as a slash', '/\\evil.example'],
    ['a dot segment that resolves to another site', '/.//evil.example'],
    ['dot segments further in that resolve to another site', '/network/..//evil.example/path?x=1'],
    ['an encoded dot segment that resolves to another site', '/%2e//evil.example'],
    ['a backslash further in', '/network\\..\\evil'],
    ['a script address', 'javascript:alert(1)'],
    ['a path with no leading slash', 'network'],
    ['a tab hidden in the path', '/\t/evil.example'],
    ['a line break', '/network\nSet-Cookie: x=1'],
    ['an empty string', ''],
    ['a value far too long to be ours', `/${'a'.repeat(600)}`],
    ['the sign-in page itself', '/sign-in?returnTo=/network'],
    ['a page under the sign-in page', '/sign-in/again'],
  ])('falls back to the dashboard for %s', (_case, value) => {
    expect(safeReturnTo(value)).toBe(DEFAULT_RETURN_TO);
  });

  it.each([undefined, null, 42, ['/network'], { path: '/network' }])(
    'falls back to the dashboard for the non-string %j',
    (value) => {
      expect(safeReturnTo(value)).toBe(DEFAULT_RETURN_TO);
    },
  );

  it('removes dot segments, so the result is the path the browser would open', () => {
    expect(safeReturnTo('/network/../staff/dashboard')).toBe('/staff/dashboard');
  });
});

describe('signInUrl', () => {
  it('carries the page to come back to, encoded', () => {
    expect(signInUrl('/network?tab=help')).toBe('/sign-in?returnTo=%2Fnetwork%3Ftab%3Dhelp');
  });

  it('never carries an address on another site', () => {
    expect(signInUrl('https://evil.example')).toBe('/sign-in?returnTo=%2Fdashboard');
  });
});
