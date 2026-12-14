/**
 * The stand-ins on a deployed copy (`src/app-context/standins-gate.ts`): in production the
 * made-up sign-in page and the prototype's two tools answer "not found", and the accessor every
 * stand-in Server Action goes through refuses, unless the deployment says it is a demo.
 *
 * Nothing here opens a database: the gate is checked before anything is loaded, which is the
 * point of it.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { getPrototypeStandins } from '@/app-context';
import { StandinsNotAllowedError } from '@/app-context/standins-gate';

import PrototypeControlsPage, { dynamic as controlsRendering } from '@/app/prototype/controls/page';
import PrototypeEmailsPage, { dynamic as emailsRendering } from '@/app/prototype/emails/page';
import SignInPage, { dynamic as signInRendering } from '@/app/sign-in/page';

/** What Next.js throws for `notFound()`. */
const NOT_FOUND_SIGNAL = { digest: 'NEXT_HTTP_ERROR_FALLBACK;404' };

const NO_QUERY = { searchParams: Promise.resolve({}) };

const STANDIN_PAGES = [
  ['/sign-in', SignInPage],
  ['/prototype/controls', PrototypeControlsPage],
  ['/prototype/emails', PrototypeEmailsPage],
] as const;

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the stand-in pages in production', () => {
  it.each(STANDIN_PAGES)('%s answers "not found"', async (_address, Page) => {
    vi.stubEnv('NODE_ENV', 'production');

    await expect(Page(NO_QUERY)).rejects.toMatchObject(NOT_FOUND_SIGNAL);
  });

  it('are rendered on each request, so the answer follows the running server’s settings', () => {
    expect([signInRendering, controlsRendering, emailsRendering]).toEqual([
      'force-dynamic',
      'force-dynamic',
      'force-dynamic',
    ]);
  });
});

describe('the stand-ins behind every stand-in Server Action in production', () => {
  it('refuses to hand them over, so a direct POST gets nothing', async () => {
    vi.stubEnv('NODE_ENV', 'production');

    await expect(getPrototypeStandins()).rejects.toBeInstanceOf(StandinsNotAllowedError);
  });

  it('is past the gate for a deployment that says it is a demo', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('ALLOW_STANDINS', 'true');
    // Past the gate the app starts for real, and in production that needs its secrets. None is
    // set here, so the start stops at the configuration: a different error, raised after the gate.
    await expect(getPrototypeStandins()).rejects.not.toBeInstanceOf(StandinsNotAllowedError);
  });
});
