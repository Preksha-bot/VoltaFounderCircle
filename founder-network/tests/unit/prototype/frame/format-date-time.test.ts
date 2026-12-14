/**
 * PROTOTYPE ONLY. Unit tests for the prototype pages' date-and-time format.
 */

import { describe, expect, it } from 'vitest';

import { formatDateTime } from '@/prototype/frame/format-date-time';

describe('formatDateTime', () => {
  it('shows the day and the time of day in Atlantic time', () => {
    expect(formatDateTime(new Date('2026-11-20T15:00:00.000Z'))).toBe('20 Nov 2026, 11:00');
  });

  it('shows the evening before when it is already the next day in UTC', () => {
    expect(formatDateTime(new Date('2026-11-21T02:30:00.000Z'))).toBe('20 Nov 2026, 22:30');
  });

  it('writes midnight as 00:00, not 24:00', () => {
    expect(formatDateTime(new Date('2026-07-01T03:00:00.000Z'))).toBe('1 Jul 2026, 00:00');
  });

  it('reads the instant in another time zone when asked to', () => {
    expect(formatDateTime(new Date('2026-11-20T15:00:00.000Z'), 'UTC')).toBe('20 Nov 2026, 15:00');
  });
});
