/**
 * Tests for the pure part of "Who to ask next" (F14; ASSUMPTIONS E14, E9): which blocker can
 * have a name, and how the names are put beside the ids and into order. No database: the ids
 * and the names are written by hand.
 */

import { describe, expect, it } from 'vitest';

import type { StaffAskRequest } from '@/features/matching';

import {
  buildAskNextView,
  whyNobodyCanBeNamed,
  type AskNextNames,
} from '@/features/staff/ask-next';
import { createNameBook } from '@/features/staff/dashboard-view';

const NAMED_AT = new Date('2026-11-20T15:00:00.000Z');
const STAFF_ID = 'staff-1';

const NAMES: AskNextNames = {
  book: createNameBook({
    founders: [
      { personId: 'sam', companyId: 'tidewrack', fullName: 'Sam Oduya' },
      { personId: 'priya', companyId: 'kelpline', fullName: 'Priya Raman' },
      { personId: 'aiko', companyId: 'kelpline', fullName: 'Aiko Mori' },
    ],
    companies: [
      { companyId: 'tidewrack', name: 'Tidewrack Labs' },
      { companyId: 'kelpline', name: 'Kelpline Systems' },
    ],
    unknownFounder: 'A founder no longer in the Founder OS',
    unknownCompany: 'Unknown company',
  }),
  staffPeople: [{ personId: STAFF_ID, fullName: 'Laura Bell' }],
  unknownStaffMember: 'A member of staff no longer in the Founder OS',
};

const WAITING: StaffAskRequest = {
  blockerId: 'blocker-1',
  helperId: 'sam',
  requestedByPersonId: STAFF_ID,
  requestedAt: NAMED_AT,
  state: 'waiting',
  lastNotSent: null,
};

describe('whyNobodyCanBeNamed', () => {
  it('lets a founder be named for an open blocker shared with or without a name (E9)', () => {
    expect(whyNobodyCanBeNamed({ sharingChoice: 'with_name', status: 'open' })).toBeNull();
    expect(whyNobodyCanBeNamed({ sharingChoice: 'without_name', status: 'open' })).toBeNull();
  });

  it('says "Only Volta" for a blocker kept with Volta, open or closed', () => {
    expect(whyNobodyCanBeNamed({ sharingChoice: 'volta_only', status: 'open' })).toBe('only_volta');
    expect(whyNobodyCanBeNamed({ sharingChoice: 'volta_only', status: 'solved' })).toBe(
      'only_volta',
    );
  });

  it('says "closed" for a shared blocker with any final status', () => {
    for (const status of ['solved', 'solved_with_help', 'no_longer_priority'] as const) {
      expect(whyNobodyCanBeNamed({ sharingChoice: 'without_name', status })).toBe('closed');
    }
  });
});

describe('buildAskNextView', () => {
  it('lists the founders by company name, then by name, whatever order the ids come in', () => {
    const view = buildAskNextView(
      null,
      [
        { personId: 'sam', companyId: 'tidewrack' },
        { personId: 'priya', companyId: 'kelpline' },
        { personId: 'aiko', companyId: 'kelpline' },
      ],
      NAMES,
    );

    expect(view).toEqual({
      kind: 'available',
      named: null,
      candidates: [
        { personId: 'aiko', fullName: 'Aiko Mori', companyName: 'Kelpline Systems' },
        { personId: 'priya', fullName: 'Priya Raman', companyName: 'Kelpline Systems' },
        { personId: 'sam', fullName: 'Sam Oduya', companyName: 'Tidewrack Labs' },
      ],
    });
  });

  it('names the founder who is waiting and the member of staff who named them', () => {
    const lastNotSent = { reason: 'had_this_weeks_email' as const, at: NAMED_AT };

    const view = buildAskNextView({ ...WAITING, lastNotSent }, [], NAMES);

    expect(view).toMatchObject({
      named: {
        state: 'waiting',
        founder: { personId: 'sam', fullName: 'Sam Oduya', companyName: 'Tidewrack Labs' },
        namedByName: 'Laura Bell',
        namedAt: NAMED_AT,
        lastNotSent,
      },
    });
  });

  it('carries when the ask went out for a name that was sent', () => {
    const sentAt = new Date('2026-11-24T13:00:00.000Z');

    const view = buildAskNextView(
      {
        blockerId: 'blocker-1',
        helperId: 'sam',
        requestedByPersonId: STAFF_ID,
        requestedAt: NAMED_AT,
        state: 'sent',
        sentAt,
      },
      [],
      NAMES,
    );

    expect(view).toMatchObject({ named: { state: 'sent', sentAt, namedByName: 'Laura Bell' } });
  });

  it('writes the fallback for a founder or a member of staff the Founder OS no longer knows', () => {
    const view = buildAskNextView(
      { ...WAITING, helperId: 'gone', requestedByPersonId: 'left-volta' },
      [],
      NAMES,
    );

    expect(view).toMatchObject({
      named: {
        founder: {
          personId: 'gone',
          fullName: 'A founder no longer in the Founder OS',
          companyName: 'Unknown company',
        },
        namedByName: 'A member of staff no longer in the Founder OS',
      },
    });
  });
});
