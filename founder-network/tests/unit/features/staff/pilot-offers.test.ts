/**
 * Which founders the pilot list's editor offers to put on the list (ASSUMPTIONS I3).
 */

import { describe, expect, it } from 'vitest';

import { foundersToOffer } from '@/features/staff/pilot-offers';

const ADA = { personId: 'ada', fullName: 'Ada LeBlanc' };
const BEN = { personId: 'ben', fullName: 'Ben Comeau' };
const ZOE = { personId: 'zoe', fullName: 'Zoe Arsenault' };

describe('foundersToOffer', () => {
  it('offers the founders the page names as off the list, in the order given', () => {
    expect(foundersToOffer([ADA, ZOE], [], [BEN])).toEqual([ADA, ZOE]);
  });

  it('keeps a founder removed during this visit, after the ones the page names', () => {
    expect(foundersToOffer([ADA], [ZOE], [BEN])).toEqual([ADA, ZOE]);
  });

  it('offers a founder once when the page names them and they were removed just now', () => {
    expect(foundersToOffer([ZOE], [ZOE, ZOE], [])).toEqual([ZOE]);
  });

  it('does not offer a founder who is on the list again', () => {
    expect(foundersToOffer([ADA], [ZOE], [ZOE, ADA])).toEqual([]);
  });

  it('offers nobody when nobody is off the list', () => {
    expect(foundersToOffer([], [], [ADA, BEN])).toEqual([]);
  });
});
