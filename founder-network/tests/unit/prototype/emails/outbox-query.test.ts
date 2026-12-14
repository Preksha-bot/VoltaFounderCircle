/**
 * PROTOTYPE ONLY. Unit tests for reading the outbox page's address.
 */

import { describe, expect, it } from 'vitest';

import { outboxReturnTo, readOutboxQuery } from '@/prototype/emails/outbox-query';

describe('readOutboxQuery', () => {
  it('reads the email the address asks for, as it arrived', () => {
    expect(readOutboxQuery({ email: 'abc' })).toEqual({ openEmailId: 'abc' });
  });

  it('asks for no email when the address names none', () => {
    expect(readOutboxQuery({})).toEqual({ openEmailId: null });
  });

  it('asks for no email when the parameter is repeated', () => {
    expect(readOutboxQuery({ email: ['one', 'two'] })).toEqual({ openEmailId: null });
  });
});

describe('outboxReturnTo', () => {
  it('is the outbox itself when no email is open', () => {
    expect(outboxReturnTo({ openEmailId: null })).toBe('/prototype/emails');
  });

  it('keeps the open email in the address, safely written', () => {
    expect(outboxReturnTo({ openEmailId: 'a b&c' })).toBe('/prototype/emails?email=a%20b%26c');
  });
});
