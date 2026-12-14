/**
 * Tests for how the section's controls send a save (connection C9; phase2-code-standards,
 * section 5: "a failed save keeps what the founder entered"): whatever happens to the request,
 * the control gets an `ActionResult` back, so it can put a switch back and say why.
 */

import { describe, expect, it } from 'vitest';

import type { ActionResult } from '@/lib/action-result';

import { settingsCopy } from '@/features/settings/copy';

import { sendSave } from '@/features/settings/components/save-request';

describe('sendSave', () => {
  it('gives back what the server answered when the save went through', async () => {
    const answer: ActionResult<boolean> = { ok: true, value: true };

    expect(await sendSave(() => Promise.resolve(answer))).toBe(answer);
  });

  it("gives back the server's own refusal, reason and message unchanged", async () => {
    const refusal: ActionResult<boolean> = {
      ok: false,
      error: { code: 'invalid_input', reason: 'booking_url_invalid', message: 'Check the link.' },
    };

    expect(await sendSave(() => Promise.resolve(refusal))).toBe(refusal);
  });

  it('turns a request that never reached the server into a failure the control can show', async () => {
    const result = await sendSave<boolean>(() => Promise.reject(new TypeError('Failed to fetch')));

    expect(result).toEqual({
      ok: false,
      error: { code: 'unavailable', reason: 'request_failed', message: settingsCopy.saveFailed },
    });
  });

  it('never shows what the failed request itself said', async () => {
    const result = await sendSave<boolean>(() =>
      Promise.reject(new Error('connect ECONNREFUSED 127.0.0.1:4330')),
    );

    expect(JSON.stringify(result)).not.toContain('ECONNREFUSED');
  });
});
