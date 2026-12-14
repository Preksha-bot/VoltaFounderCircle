/**
 * What the logger's helpers say about a thrown value (`src/lib/logger.ts`): its kind and where it
 * came from, never its message, which may quote what a person typed (privacy rule 6).
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { consoleLogger, errorKind, errorLocation } from '@/lib/logger';

/** Words a founder might have typed, which a thrown error's message can quote. */
const TYPED_BY_A_FOUNDER = 'Dana Reyes at Harbourline rewrote our statement of work';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('describing a thrown value', () => {
  it('names the kind of an error and the type of anything else', () => {
    expect(errorKind(new TypeError(TYPED_BY_A_FOUNDER))).toBe('TypeError');
    expect(errorKind('a string')).toBe('string');
  });

  it('says where an error came from without repeating its message', () => {
    const location = errorLocation(new TypeError(TYPED_BY_A_FOUNDER));

    expect(location).toMatch(/^at /);
    expect(location).not.toContain('Dana');
    expect(location).not.toContain('statement of work');
  });

  it('keeps at most eight frames, on one line', () => {
    const error = new Error('x');
    error.stack = [
      'Error: x',
      ...Array.from({ length: 20 }, (_, i) => `    at step${i} (a.ts:1:1)`),
    ].join('\n');

    const location = errorLocation(error) ?? '';
    expect(location.split(' | ')).toHaveLength(8);
    expect(location).not.toContain('\n');
  });

  it('gives no place for a value that is not an error or has no frames', () => {
    expect(errorLocation('a string')).toBeUndefined();
    const bare = new Error(TYPED_BY_A_FOUNDER);
    bare.stack = `Error: ${TYPED_BY_A_FOUNDER}`;
    expect(errorLocation(bare)).toBeUndefined();
  });
});

describe('writing a log line', () => {
  it('keeps its own level, event and time when a field has the same name', () => {
    const written: string[] = [];
    vi.spyOn(console, 'warn').mockImplementation((line: string) => {
      written.push(line);
    });

    consoleLogger.warn('job.failed', { event: 'not this', level: 'not this', runId: 'r1' });

    const line: unknown = JSON.parse(written[0] ?? '{}');
    expect(line).toMatchObject({ level: 'warn', event: 'job.failed', runId: 'r1' });
  });
});
