/**
 * PROTOTYPE ONLY. Unit tests for writing a job's count name in words.
 */

import { describe, expect, it } from 'vitest';

import { countNameInWords } from '@/prototype/controls/count-names';

describe('countNameInWords', () => {
  it('splits a camelCase name into lower-case words', () => {
    expect(countNameInWords('emailsSent')).toBe('emails sent');
    expect(countNameInWords('callOfferDetailsDeleted')).toBe('call offer details deleted');
  });

  it('reads a snake_case name the same way', () => {
    expect(countNameInWords('reply_texts_deleted')).toBe('reply texts deleted');
  });

  it('leaves a one-word name as it is', () => {
    expect(countNameInWords('asks')).toBe('asks');
  });

  it('keeps a number with the word before it', () => {
    expect(countNameInWords('blockersOpen30Days')).toBe('blockers open30 days');
  });
});
