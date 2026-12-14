/**
 * PROTOTYPE ONLY. Unit tests for the controls page's address: what a control writes into it and
 * what the page reads back.
 */

import { describe, expect, it } from 'vitest';

import { controlsAddress, readControlsQuery } from '@/prototype/controls/controls-query';

const RUN_ID = '6f1c2b7a-3f0e-4c57-9d8e-5a3f6d1c2b7a';

/** Reads an address the way the page does: its query as a plain record. */
function queryOf(address: string): Record<string, string> {
  return Object.fromEntries(new URL(address, 'http://controls.invalid').searchParams);
}

describe('controlsAddress', () => {
  it('names what was done and nothing else', () => {
    expect(controlsAddress({ done: 'clock_moved' })).toBe('/prototype/controls?done=clock_moved');
    expect(controlsAddress({ done: 'data_reset' })).toBe('/prototype/controls?done=data_reset');
  });

  it('carries the run of a job that ran, and the name of a job that was skipped', () => {
    expect(controlsAddress({ done: 'job_ran', runId: RUN_ID })).toBe(
      `/prototype/controls?done=job_ran&run=${RUN_ID}`,
    );
    expect(controlsAddress({ done: 'job_skipped', jobName: 'flag_check' })).toBe(
      '/prototype/controls?done=job_skipped&job=flag_check',
    );
  });
});

describe('readControlsQuery', () => {
  it('reads back what controlsAddress wrote', () => {
    expect(readControlsQuery(queryOf(controlsAddress({ done: 'job_ran', runId: RUN_ID })))).toEqual(
      { done: 'job_ran', runId: RUN_ID, jobName: null },
    );
    expect(
      readControlsQuery(queryOf(controlsAddress({ done: 'job_skipped', jobName: 'flag_check' }))),
    ).toEqual({ done: 'job_skipped', runId: null, jobName: 'flag_check' });
  });

  it('reads an address with no query as nothing done', () => {
    expect(readControlsQuery({})).toEqual({ done: null, runId: null, jobName: null });
  });

  it('reads an unknown word, a run that is not an id and a repeated parameter as not given', () => {
    expect(
      readControlsQuery({ done: 'everything_deleted', run: 'not-an-id', job: ['a', 'b'] }),
    ).toEqual({ done: null, runId: null, jobName: null });
    expect(readControlsQuery({ done: ['job_ran', 'failed'] }).done).toBeNull();
  });

  it('does not keep an over-long job value', () => {
    expect(readControlsQuery({ done: 'job_skipped', job: 'x'.repeat(65) }).jobName).toBeNull();
  });
});
