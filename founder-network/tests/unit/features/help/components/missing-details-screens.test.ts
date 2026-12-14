/**
 * What the help feature's screens say about a call offer on record with no details although none
 * were deleted (spec 08 P2; ASSUMPTIONS G7), rendered on the server from plain data.
 *
 * It should not happen: an offer and its details are saved together. When it does, each screen
 * says so in the one line a reply with no words already gets, "The words of this message are
 * missing.", and the rest of the screen is there as usual: the helper's page, their "Help you've
 * given" list, and the asker's panel. The service's side is tested against the database in
 * `tests/integration/help/broken-records.test.ts`. Every person, company and text is made up.
 */

import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import type {
  FounderIdentity,
  HelpGivenEntry,
  HelpPageView,
  ReceivedCallOffer,
  ReceivedReply,
} from '@/features/help/types';

import { HelpGivenPanel } from '@/features/help/components/HelpGivenPanel';
import { HelpPage } from '@/features/help/components/HelpPage';
import { RepliesAndOffersPanel } from '@/features/help/components/RepliesAndOffersPanel';

vi.mock('@/features/help/actions', () => ({
  answerDidYouTalkAction: vi.fn(),
  markReplyHelpedAction: vi.fn(),
  offerCallAction: vi.fn(),
  recordBookingTapAction: vi.fn(),
  sendReplyAction: vi.fn(),
  tapTalkMoreAction: vi.fn(),
}));

const MISSING_LINE = 'The words of this message are missing.';
const SENT_AT = new Date('2026-11-18T15:00:00.000Z');
const NOW = new Date('2026-11-20T15:00:00.000Z');
const BLOCKER_ID = '5c0f6a0e-0000-4000-8000-0000000000b1';
const OFFER_ID = '5c0f6a0e-0000-4000-8000-0000000000d1';
const HEADLINE = 'Enterprise buyer has gone quiet after a pilot';
const TOPIC = { id: 'b2b-sales', broadName: 'Sales', specificName: 'B2B and enterprise sales' };
const MEI: FounderIdentity = {
  personId: '5c0f6a0e-0000-4000-8000-000000000001',
  fullName: 'Mei Tanaka',
  companyName: 'Lumen Health',
};

/** The words of an element's markup, with every tag taken out and React's escapes undone. */
function wordsOf(element: ReactElement): string {
  return renderToStaticMarkup(element)
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
}

describe('a call offer with no details and no deletion date', () => {
  it('says so on the helper\'s own page, under "Your call offer", with the rest of the card', () => {
    const view: HelpPageView = {
      blocker: {
        blockerId: BLOCKER_ID,
        headline: HEADLINE,
        wording: 'Our pilot ended well and then procurement stopped answering.',
        wouldHelp: null,
        topic: TOPIC,
        author: { kind: 'unnamed' },
        sharedOn: '2026-11-17',
        isOpen: true,
      },
      me: MEI,
      contact: {
        email: 'mei@lumen.example',
        slackMemberId: null,
        bookingUrl: null,
        videoUrl: null,
      },
      isSlackLinkAvailable: true,
      myReply: null,
      myCallOffer: {
        offerId: OFFER_ID,
        sentAt: SENT_AT,
        content: { kind: 'missing' },
        bookingTappedAt: SENT_AT,
        wasThanked: false,
      },
      revealedAsker: null,
      retention: { keptDaysAfterClose: 30, backupRetentionDays: 7 },
      today: '2026-11-20',
    };

    const page = wordsOf(createElement(HelpPage, { view }));

    expect(page).toContain('Your call offer');
    expect(page).toContain(MISSING_LINE);
    expect(page).not.toContain('Deleted on');
    expect(page).not.toContain('How to book');
    expect(page).toContain('The founder who asked tapped to book.');
    expect(page).toContain(HEADLINE);
  });

  it('says so in its entry of "Help you\'ve given", beside an entry that is whole', () => {
    const blocker = {
      blockerId: BLOCKER_ID,
      headline: HEADLINE,
      topic: TOPIC,
      author: { kind: 'unnamed' as const },
      isOpen: true,
    };
    const entries: HelpGivenEntry[] = [
      {
        kind: 'call_offer',
        id: OFFER_ID,
        blocker,
        sentAt: SENT_AT,
        content: { kind: 'missing' },
        outcome: 'still_open',
      },
      {
        kind: 'reply',
        id: '5c0f6a0e-0000-4000-8000-0000000000c1',
        blocker,
        sentAt: SENT_AT,
        text: { kind: 'available', text: 'Ask for the board’s meeting calendar.' },
        outcome: 'helped',
      },
    ];

    const list = wordsOf(createElement(HelpGivenPanel, { view: { entries, now: NOW } }));

    expect(list).toContain('Your call offer');
    expect(list).toContain(MISSING_LINE);
    expect(list).not.toContain('Deleted on');
    expect(list).toContain('Ask for the board’s meeting calendar.');
    expect(list).toContain('It helped');
  });

  it("says so on the asker's panel, with no button to book, and still shows the reply beside it", () => {
    const offer: ReceivedCallOffer = {
      offerId: OFFER_ID,
      helper: MEI,
      sentAt: SENT_AT,
      content: { kind: 'missing' },
      bookingTappedAt: null,
      didTalkAnswer: null,
    };
    const reply: ReceivedReply = {
      replyId: '5c0f6a0e-0000-4000-8000-0000000000c1',
      helper: MEI,
      sentAt: SENT_AT,
      text: { kind: 'available', text: 'We asked our champion to book 15 minutes.' },
      helpedAt: null,
      talkMore: { kind: 'not_tapped' },
    };

    const panel = wordsOf(
      createElement(RepliesAndOffersPanel, {
        view: {
          viewer: 'asker',
          blockerId: BLOCKER_ID,
          headline: HEADLINE,
          replies: [reply],
          callOffers: [offer],
          retention: { keptDaysAfterClose: 30, backupRetentionDays: 7 },
        },
      }),
    );

    expect(panel).toContain('Mei Tanaka, Lumen Health can talk for about 30 minutes.');
    expect(panel).toContain(MISSING_LINE);
    expect(panel).not.toContain('Deleted on');
    expect(panel).not.toContain('Book a time');
    expect(panel).not.toContain('None of these work');
    expect(panel).toContain('We asked our champion to book 15 minutes.');
  });
});
