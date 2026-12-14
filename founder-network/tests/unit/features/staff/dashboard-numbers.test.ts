/**
 * The dashboard's extra numbers, worked out from made-up rows (F14; spec 01 L-1; ASSUMPTIONS
 * I6: a tile that counts blockers shows its category's count).
 */

import { describe, expect, it } from 'vitest';

import {
  daysAgo,
  MEI,
  PRIYA,
  SAM,
  staffRow,
  staffView,
} from '../../../integration/staff/staff-rows';

import { countByCategory } from '@/features/staff/blocker-categories';
import { daysToFirstHelp, medianOf, summariseDashboard } from '@/features/staff/dashboard-numbers';
import type { StaffHelpFact } from '@/features/staff/types';

function reply(sentDaysAgo: number): StaffHelpFact {
  return {
    kind: 'reply',
    helper: SAM,
    sentAt: daysAgo(sentDaysAgo),
    helpedAt: null,
    talkMoreAt: null,
  };
}

function callOffer(
  sentDaysAgo: number,
  didTalkAnswer: Extract<StaffHelpFact, { kind: 'call_offer' }>['didTalkAnswer'] = null,
): StaffHelpFact {
  return {
    kind: 'call_offer',
    helper: PRIYA,
    sentAt: daysAgo(sentDaysAgo),
    bookingTappedAt: didTalkAnswer === null ? null : daysAgo(sentDaysAgo - 1),
    didTalkAnswer,
  };
}

describe('medianOf', () => {
  it('has no median of nothing', () => {
    expect(medianOf([])).toBeNull();
  });

  it('takes the middle value of an odd count, whatever order they come in', () => {
    expect(medianOf([9, 1, 4])).toBe(4);
  });

  it('takes the mean of the two middle values of an even count', () => {
    expect(medianOf([10, 1, 4, 3])).toBe(3.5);
  });

  it('sorts numbers as numbers, not as text', () => {
    expect(medianOf([10, 9, 100])).toBe(10);
  });
});

describe('daysToFirstHelp', () => {
  it('counts whole days from the post to the first reply or call offer', () => {
    const row = staffRow({ postedAt: daysAgo(10), help: [reply(7)], firstHelpAt: daysAgo(7) });

    expect(daysToFirstHelp(row)).toBe(3);
  });

  it('is null for a blocker nobody has helped on yet', () => {
    expect(daysToFirstHelp(staffRow())).toBeNull();
  });
});

describe('summariseDashboard', () => {
  it('counts nothing on an empty dashboard and has no medians', () => {
    expect(summariseDashboard(staffView([]))).toEqual({
      openOnlyVolta: 0,
      blockersByCategory: {
        all: 0,
        open: 0,
        open_too_long: 0,
        open_without_help: 0,
        closed: 0,
        solved: 0,
        solved_with_help: 0,
        no_longer_priority: 0,
      },
      blockersWithReplies: 0,
      blockersWithCallOffers: 0,
      didTalkAnswers: { yes_it_helped: 0, yes: 0, not_yet: 0, did_not_happen: 0 },
      medianDaysToFirstHelp: null,
      medianDaysToClose: null,
    });
  });

  it('counts open blockers kept with Only Volta, and not closed ones', () => {
    const numbers = summariseDashboard(
      staffView([
        staffRow({ sharingChoice: 'volta_only' }),
        staffRow({ sharingChoice: 'with_name' }),
        staffRow({ sharingChoice: 'volta_only', status: 'solved', closedAt: daysAgo(1) }),
      ]),
    );

    expect(numbers.openOnlyVolta).toBe(1);
  });

  it('counts closed blockers by how they ended', () => {
    const numbers = summariseDashboard(
      staffView([
        staffRow(),
        staffRow({ status: 'solved' }),
        staffRow({ status: 'solved_with_help' }),
        staffRow({ status: 'solved_with_help' }),
        staffRow({ status: 'no_longer_priority' }),
      ]),
    );

    expect(numbers.blockersByCategory).toMatchObject({
      closed: 4,
      solved: 1,
      solved_with_help: 2,
      no_longer_priority: 1,
    });
  });

  it('gives each tile that counts blockers the number its category holds (I6)', () => {
    const rows = [
      staffRow(),
      staffRow({ sharingChoice: 'volta_only' }),
      staffRow({ daysOpen: 40, isOpenTooLong: true, help: [reply(3)] }),
      staffRow({ status: 'solved' }),
      staffRow({ status: 'no_longer_priority' }),
    ];

    const numbers = summariseDashboard(staffView(rows));

    expect(numbers.blockersByCategory).toEqual(countByCategory(rows));
    expect(numbers.blockersByCategory).toEqual({
      all: 5,
      open: 3,
      open_too_long: 1,
      open_without_help: 1,
      closed: 2,
      solved: 1,
      solved_with_help: 0,
      no_longer_priority: 1,
    });
  });

  it('counts a blocker once however many replies or call offers it has', () => {
    const numbers = summariseDashboard(
      staffView([
        staffRow({ help: [reply(2), reply(1), callOffer(1)] }),
        staffRow({ help: [callOffer(2)] }),
        staffRow(),
      ]),
    );

    expect(numbers.blockersWithReplies).toBe(1);
    expect(numbers.blockersWithCallOffers).toBe(2);
  });

  it('counts the answers to "Did you talk?" by answer, leaving out offers with no answer', () => {
    const numbers = summariseDashboard(
      staffView([
        staffRow({ help: [callOffer(5, 'yes_it_helped'), callOffer(4, 'did_not_happen')] }),
        staffRow({ help: [callOffer(3, 'yes_it_helped'), callOffer(2)] }),
      ]),
    );

    expect(numbers.didTalkAnswers).toEqual({
      yes_it_helped: 2,
      yes: 0,
      not_yet: 0,
      did_not_happen: 1,
    });
  });

  it('takes the median days to the first help over the blockers that got help only', () => {
    const numbers = summariseDashboard(
      staffView([
        staffRow({ postedAt: daysAgo(10), help: [reply(9)], firstHelpAt: daysAgo(9) }),
        staffRow({ postedAt: daysAgo(10), help: [reply(4)], firstHelpAt: daysAgo(4) }),
        staffRow({ postedAt: daysAgo(40), asker: MEI }),
      ]),
    );

    expect(numbers.medianDaysToFirstHelp).toBe(3.5);
  });

  it('takes the median days to close over closed blockers only', () => {
    const numbers = summariseDashboard(
      staffView([
        staffRow({ status: 'solved', daysOpen: 2 }),
        staffRow({ status: 'no_longer_priority', daysOpen: 20 }),
        staffRow({ status: 'solved_with_help', daysOpen: 8 }),
        staffRow({ status: 'open', daysOpen: 300 }),
      ]),
    );

    expect(numbers.medianDaysToClose).toBe(8);
  });
});
