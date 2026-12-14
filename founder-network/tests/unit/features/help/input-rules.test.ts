/**
 * Tests for what a reply and a call offer must pass before they are saved (spec 04 C3, C5;
 * ASSUMPTIONS B8, G8; the owner's change of 27 Nov: picked times, one is enough, a link and
 * times together; the owner's change of 11 Dec: offered times need a shared contact detail).
 *
 * "Today" is 20 November 2026 (a Friday), as the server would read it from its clock.
 */

import { describe, expect, it } from 'vitest';

import {
  checkCallOffer,
  checkReplyText,
  checkTimesCanBeConfirmed,
} from '@/features/help/input-rules';
import type { OfferedTime } from '@/features/help/types';

const TODAY = '2026-11-20';

function reasonOf(result: { ok: boolean; error?: { reason: string } }): string | null {
  return result.ok ? null : (result.error?.reason ?? null);
}

const NO_OFFER = { bookingUrl: null, times: [] };

function onDate(date: string, from = '10:00', to = '11:00'): OfferedTime {
  return { kind: 'date', date, from, to };
}

describe('checkReplyText', () => {
  it('trims the reply and keeps the line breaks inside it', () => {
    expect(checkReplyText('  First line.\nSecond.  \n')).toEqual({
      ok: true,
      value: 'First line.\nSecond.',
    });
  });

  it('refuses a reply that is empty or only spaces', () => {
    expect(reasonOf(checkReplyText(''))).toBe('reply_empty');
    expect(reasonOf(checkReplyText(' \n\t '))).toBe('reply_empty');
  });

  it('accepts 600 characters and refuses 601', () => {
    expect(checkReplyText('a'.repeat(600)).ok).toBe(true);
    expect(reasonOf(checkReplyText('a'.repeat(601)))).toBe('reply_too_long');
  });

  it('counts the length after trimming', () => {
    expect(checkReplyText(`  ${'a'.repeat(600)}  `).ok).toBe(true);
  });
});

describe('checkCallOffer', () => {
  it('accepts an offer with one time, saved as its label', () => {
    const offer = checkCallOffer({ ...NO_OFFER, times: [onDate('2026-12-01')] }, TODAY);

    expect(offer).toEqual({
      ok: true,
      value: { bookingUrl: null, times: ['Tue 1 Dec, 10:00–11:00 am'] },
    });
  });

  it('accepts a link only, trimmed', () => {
    const offer = checkCallOffer({ ...NO_OFFER, bookingUrl: ' https://book.example/mei ' }, TODAY);

    expect(offer).toEqual({
      ok: true,
      value: { bookingUrl: 'https://book.example/mei', times: [] },
    });
  });

  it('accepts a link and times, and keeps both', () => {
    const offer = checkCallOffer(
      {
        bookingUrl: 'https://book.example/mei',
        times: [
          onDate('2026-12-01'),
          { kind: 'weekday', weekday: 'monday', from: '14:00', to: '15:30' },
        ],
      },
      TODAY,
    );

    expect(offer).toEqual({
      ok: true,
      value: {
        bookingUrl: 'https://book.example/mei',
        times: ['Tue 1 Dec, 10:00–11:00 am', 'Mondays, 2:00–3:30 pm'],
      },
    });
  });

  it('keeps three times in the helper’s order', () => {
    const offer = checkCallOffer(
      {
        ...NO_OFFER,
        times: [
          onDate('2026-12-03', '11:30', '12:30'),
          onDate('2026-12-01'),
          { kind: 'weekday', weekday: 'sunday', from: '07:00', to: '07:30' },
        ],
      },
      TODAY,
    );

    expect(offer.ok && offer.value.times).toEqual([
      'Thu 3 Dec, 11:30 am–12:30 pm',
      'Tue 1 Dec, 10:00–11:00 am',
      'Sundays, 7:00–7:30 am',
    ]);
  });

  it('refuses an offer with neither a link nor a time', () => {
    expect(reasonOf(checkCallOffer(NO_OFFER, TODAY))).toBe('call_needs_a_way_to_book');
    expect(reasonOf(checkCallOffer({ ...NO_OFFER, bookingUrl: '   ' }, TODAY))).toBe(
      'call_needs_a_way_to_book',
    );
  });

  it('refuses a date before today, and accepts today', () => {
    expect(reasonOf(checkCallOffer({ ...NO_OFFER, times: [onDate('2026-11-19')] }, TODAY))).toBe(
      'call_time_date_past',
    );
    expect(checkCallOffer({ ...NO_OFFER, times: [onDate(TODAY)] }, TODAY).ok).toBe(true);
  });

  it('refuses a date more than 60 days ahead, and accepts the 60th day', () => {
    expect(checkCallOffer({ ...NO_OFFER, times: [onDate('2027-01-19')] }, TODAY).ok).toBe(true);
    expect(reasonOf(checkCallOffer({ ...NO_OFFER, times: [onDate('2027-01-20')] }, TODAY))).toBe(
      'call_time_date_too_far',
    );
  });

  it.each(['2026-11-31', '2026-02-30', '2026-12-1', 'next Tuesday'])(
    'refuses %j as not a real date',
    (date) => {
      expect(reasonOf(checkCallOffer({ ...NO_OFFER, times: [onDate(date)] }, TODAY))).toBe(
        'call_time_date_invalid',
      );
    },
  );

  it.each([
    ['ends when it starts', '10:00', '10:00'],
    ['ends before it starts', '11:00', '10:00'],
  ])('refuses To not after From: a time that %s', (_label, from, to) => {
    const weekday: OfferedTime = { kind: 'weekday', weekday: 'tuesday', from, to };

    expect(reasonOf(checkCallOffer({ ...NO_OFFER, times: [weekday] }, TODAY))).toBe(
      'call_time_ends_before_it_starts',
    );
    expect(
      reasonOf(checkCallOffer({ ...NO_OFFER, times: [onDate('2026-12-01', from, to)] }, TODAY)),
    ).toBe('call_time_ends_before_it_starts');
  });

  it.each([
    ['a quarter past', '10:15', '11:00'],
    ['before 7:00 am', '06:30', '08:00'],
    ['after 9:00 pm', '20:00', '21:30'],
    ['no leading zero', '7:00', '08:00'],
    ['not a time', 'noon', '13:00'],
  ])('refuses a time off the 30-minute grid: %s', (_label, from, to) => {
    expect(
      reasonOf(checkCallOffer({ ...NO_OFFER, times: [onDate('2026-12-01', from, to)] }, TODAY)),
    ).toBe('call_time_off_grid');
  });

  it('accepts the widest span, 7:00 am to 9:00 pm', () => {
    const offer = checkCallOffer(
      {
        ...NO_OFFER,
        times: [{ kind: 'weekday', weekday: 'saturday', from: '07:00', to: '21:00' }],
      },
      TODAY,
    );

    expect(offer.ok && offer.value.times).toEqual(['Saturdays, 7:00 am–9:00 pm']);
  });

  it('refuses a bad time even when there is a booking link', () => {
    const offer = checkCallOffer(
      { bookingUrl: 'https://book.example/mei', times: [onDate('2026-11-01')] },
      TODAY,
    );

    expect(reasonOf(offer)).toBe('call_time_date_past');
  });

  it('names the first time at fault, the times before the link', () => {
    const offer = checkCallOffer(
      {
        bookingUrl: 'not a link',
        times: [onDate('2026-12-01'), onDate('2026-12-02', '10:15', '11:00'), onDate('2020-01-01')],
      },
      TODAY,
    );

    expect(reasonOf(offer)).toBe('call_time_off_grid');
  });

  it.each([
    ['not a real date', '2026-11-31', 'call_time_date_invalid'],
    ['a date that has passed', '2026-11-19', 'call_time_date_past'],
    ['a date too far ahead', '2027-01-20', 'call_time_date_too_far'],
  ])(
    'names what is wrong with the date before anything wrong with its span: %s',
    (_label, date, reason) => {
      const offGrid = checkCallOffer(
        { ...NO_OFFER, times: [onDate(date, '10:15', '09:00')] },
        TODAY,
      );
      const backwards = checkCallOffer(
        { ...NO_OFFER, times: [onDate(date, '11:00', '10:00')] },
        TODAY,
      );

      expect(reasonOf(offGrid)).toBe(reason);
      expect(reasonOf(backwards)).toBe(reason);
    },
  );

  it('names a time off the grid before a span that ends before it starts, whichever end is off', () => {
    const fromIsOff = onDate('2026-12-01', '11:15', '10:00');
    const toIsOff: OfferedTime = { kind: 'weekday', weekday: 'friday', from: '11:00', to: '10:45' };

    expect(reasonOf(checkCallOffer({ ...NO_OFFER, times: [fromIsOff] }, TODAY))).toBe(
      'call_time_off_grid',
    );
    expect(reasonOf(checkCallOffer({ ...NO_OFFER, times: [toIsOff] }, TODAY))).toBe(
      'call_time_off_grid',
    );
  });

  it.each([
    'javascript:alert(1)',
    'mailto:mei@lumen.example',
    'book.example/mei',
    'HTTPS://book.example/mei',
    'https://book.example/a b',
    `https://book.example/${'a'.repeat(500)}`,
  ])('refuses the booking link %s', (bookingUrl) => {
    expect(reasonOf(checkCallOffer({ ...NO_OFFER, bookingUrl }, TODAY))).toBe(
      'booking_url_invalid',
    );
  });
});

describe('checkTimesCanBeConfirmed', () => {
  const WITH_TIMES = { bookingUrl: null, times: ['Mondays, 2:00–3:30 pm'] };
  const LINK_ONLY = { bookingUrl: 'https://book.example/mei', times: [] };
  const NOTHING = { email: false, slackMemberId: false };

  it('refuses offered times when neither the email address nor Slack is shared', () => {
    expect(reasonOf(checkTimesCanBeConfirmed(WITH_TIMES, NOTHING))).toBe('call_times_need_contact');
  });

  it('refuses them beside a booking link too: a time is still confirmed by message', () => {
    const both = { ...WITH_TIMES, bookingUrl: 'https://book.example/mei' };

    expect(reasonOf(checkTimesCanBeConfirmed(both, NOTHING))).toBe('call_times_need_contact');
  });

  it('accepts offered times that share one of the two, or both', () => {
    for (const shares of [
      { email: true, slackMemberId: false },
      { email: false, slackMemberId: true },
      { email: true, slackMemberId: true },
    ]) {
      expect(checkTimesCanBeConfirmed(WITH_TIMES, shares)).toEqual({ ok: true, value: WITH_TIMES });
    }
  });

  it('accepts an offer with only a booking link that shares nothing', () => {
    expect(checkTimesCanBeConfirmed(LINK_ONLY, NOTHING)).toEqual({ ok: true, value: LINK_ONLY });
  });
});
