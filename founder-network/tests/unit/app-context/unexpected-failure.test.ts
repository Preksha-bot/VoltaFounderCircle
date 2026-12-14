/**
 * How a failure Next.js caught while a page was rendering is logged (`src/app-context/unexpected-failure.ts`,
 * called from `src/instrumentation.ts`; phase2-code-standards, section 8; privacy rule 6): by
 * route, kind and digest, and never by its message.
 */

import { describe, expect, it } from 'vitest';

import type { LogFields, Logger } from '@/lib/logger';

import { logRenderFailure } from '@/app-context/unexpected-failure';

interface LoggedLine {
  readonly level: string;
  readonly event: string;
  readonly fields: LogFields | undefined;
}

/** A logger that keeps what it is handed. */
function recordingLogger(): { readonly logger: Logger; readonly lines: LoggedLine[] } {
  const lines: LoggedLine[] = [];
  const keep =
    (level: string) =>
    (event: string, fields?: LogFields): void => {
      lines.push({ level, event, fields });
    };
  return { logger: { info: keep('info'), warn: keep('warn'), error: keep('error') }, lines };
}

/** Words a founder might have typed, which a thrown error's message can quote. */
const TYPED_BY_A_FOUNDER = 'Dana Reyes at Harbourline rewrote our statement of work';

describe('logRenderFailure', () => {
  it('logs one error line with the route as a pattern, the kind of error and its digest', () => {
    const { logger, lines } = recordingLogger();
    const error = Object.assign(new TypeError(TYPED_BY_A_FOUNDER), { digest: '2957331234' });

    logRenderFailure(logger, {
      routePath: '/(os)/network/blockers/[blockerId]',
      routeType: 'render',
      error,
    });

    expect(lines).toEqual([
      {
        level: 'error',
        event: 'render.failed',
        fields: {
          routePath: '/(os)/network/blockers/[blockerId]',
          routeType: 'render',
          digest: '2957331234',
          errorKind: 'TypeError',
          databaseRule: undefined,
          sqlState: undefined,
          // Where it was thrown: stack frames only, so the line can be traced to a place.
          location: expect.stringMatching(/^at /),
        },
      },
    ]);
  });

  it('never logs the message of the error, which can quote what a founder typed (privacy rule 6)', () => {
    const { logger, lines } = recordingLogger();

    logRenderFailure(logger, {
      routePath: '/email/[action]/[token]',
      routeType: 'render',
      error: new Error(TYPED_BY_A_FOUNDER),
    });

    expect(JSON.stringify(lines)).not.toContain('Dana');
    expect(JSON.stringify(lines)).not.toContain('Harbourline');
  });

  it('names the database rule and Postgres code of a refused write, as an action’s log line does', () => {
    const { logger, lines } = recordingLogger();
    // The shape PGlite gives an error raised by one of our rules.
    const refused = Object.assign(new Error('blocker_cap_reached'), { code: 'P0001' });

    logRenderFailure(logger, { routePath: '/(os)/network', routeType: 'render', error: refused });

    expect(lines[0]?.fields).toMatchObject({
      databaseRule: 'blocker_cap_reached',
      sqlState: 'P0001',
    });
  });

  it('copes with a thrown value that is not an error, and with a digest that is not text', () => {
    const { logger, lines } = recordingLogger();

    logRenderFailure(logger, { routePath: '/sign-in', routeType: 'render', error: 'a string' });
    logRenderFailure(logger, {
      routePath: '/sign-in',
      routeType: 'render',
      error: { digest: 42 },
    });

    expect(lines.map((line) => line.fields)).toMatchObject([
      { errorKind: 'string', digest: undefined },
      { errorKind: 'object', digest: undefined },
    ]);
  });
});
