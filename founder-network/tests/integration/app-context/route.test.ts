/**
 * The `route()` helper: every route handler maps a service's `Result` to an HTTP answer in one
 * place, and an unexpected failure is logged by kind and never by message (phase2-code-standards,
 * section 8; privacy rule 6).
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createRouteRunner } from '@/app-context/route';
import type { AppContext } from '@/app-context/types';
import { appError, HTTP_STATUS_BY_ERROR_CODE, type AppErrorCode } from '@/lib/errors';
import type { LogFields, Logger } from '@/lib/logger';
import { err, ok } from '@/lib/result';

import { createTestContext, type TestContext } from '../../support/context';

interface LoggedLine {
  readonly event: string;
  readonly fields: LogFields;
}

function recordingLogger(lines: LoggedLine[]): Logger {
  return {
    info: () => undefined,
    warn: () => undefined,
    error: (event, fields = {}) => void lines.push({ event, fields }),
  };
}

describe('route()', () => {
  let ctx: TestContext;
  const route = createRouteRunner(() => Promise.resolve(ctx));

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  it('answers a success with 200 and nothing of the value unless the route says so', async () => {
    const response = await route({ name: 'test.ok' }, () =>
      Promise.resolve(ok({ secret: 'kept' })),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('lets the route choose the status and the body of a success', async () => {
    const response = await route(
      {
        name: 'test.job',
        onSuccess: (report: { status: string; sent: number }) => ({
          status: report.status === 'failed' ? 500 : 200,
          body: report,
        }),
      },
      () => Promise.resolve(ok({ status: 'failed', sent: 0 })),
    );

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ status: 'failed', sent: 0 });
  });

  it('hands the handler the app context, with nobody signed in', async () => {
    const seen: { hasPerson: boolean; isSameContext: boolean }[] = [];
    await route({ name: 'test.context' }, (appCtx: AppContext) => {
      seen.push({ hasPerson: 'person' in appCtx, isSameContext: appCtx === ctx });
      return Promise.resolve(ok(null));
    });

    expect(seen).toEqual([{ hasPerson: false, isSameContext: true }]);
  });

  it.each(Object.entries(HTTP_STATUS_BY_ERROR_CODE) as [AppErrorCode, number][])(
    'answers a %s refusal with status %i and its code, reason and message',
    async (code, status) => {
      const response = await route({ name: 'test.refused' }, () =>
        Promise.resolve(err(appError(code, 'made_up_reason', 'A plain message.'))),
      );

      expect(response.status).toBe(status);
      expect(await response.json()).toEqual({
        ok: false,
        error: { code, reason: 'made_up_reason', message: 'A plain message.' },
      });
    },
  );

  it('answers an unexpected throw with 503, and logs its kind and a request id only', async () => {
    const lines: LoggedLine[] = [];
    const loggedRoute = createRouteRunner(() =>
      Promise.resolve({ ...ctx, logger: recordingLogger(lines) }),
    );

    const response = await loggedRoute({ name: 'test.fail' }, () => {
      throw new TypeError('Mei Tanaka wrote: we cannot make payroll');
    });

    expect(response.status).toBe(503);
    const body: unknown = await response.json();
    expect(body).toMatchObject({ ok: false, error: { code: 'unavailable' } });
    expect(JSON.stringify(body)).not.toContain('payroll');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      event: 'route.failed',
      fields: { route: 'test.fail', errorKind: 'TypeError' },
    });
    expect(String(lines[0]?.fields.requestId)).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.stringify(lines)).not.toContain('payroll');
    expect(JSON.stringify(lines)).not.toContain('Mei');
  });

  it('answers 503 when the app itself cannot start', async () => {
    const brokenRoute = createRouteRunner(() => Promise.reject(new Error('no database')));

    const response = await brokenRoute({ name: 'test.down' }, () => Promise.resolve(ok(null)));

    expect(response.status).toBe(503);
  });
});
