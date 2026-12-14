/**
 * What the help feature's screens say, rendered on the server from plain data (spec 04 screens
 * U3-H, U4-H, U3-A, U4-A; spec 07 A2; spec 08 P14; ASSUMPTIONS G1, G2, G8, G9, G13, G15; Laura 20
 * Nov, L2; the owner's change of 27 Nov to the call offer; the owner's change of 11 Dec: sharing
 * an email address or a Slack member ID with an answer is the helper's choice).
 *
 * "Today" is 20 November 2026 (a Friday), as the page would hand it to the form.
 * The rules are the service's and are tested against the database in `tests/integration/help/`.
 * These tests are about the wording and about what a screen leaves out. The Server Actions are
 * replaced: nothing is saved here. Every person, company and text is made up.
 */

import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import type { ContactDetails } from '@/features/settings';

import { toContactFormValues, type ContactFormValues } from '@/features/help/form-state';
import type {
  FounderIdentity,
  HandOff,
  HelpPageView,
  HelpTextRetention,
  ReceivedCallOffer,
  ReceivedReply,
  RepliesAndOffersView,
} from '@/features/help/types';

import { CallOfferForm } from '@/features/help/components/CallOfferForm';
import { ContactRow } from '@/features/help/components/ContactRow';
import { DidYouTalkPrompt } from '@/features/help/components/DidYouTalkPrompt';
import { HelpPage } from '@/features/help/components/HelpPage';
import { MonthCalendar } from '@/features/help/components/MonthCalendar';
import { OfferedTimeField } from '@/features/help/components/OfferedTimeField';
import { OfferedTimePicker } from '@/features/help/components/OfferedTimePicker';
import { RepliesAndOffersPanel } from '@/features/help/components/RepliesAndOffersPanel';
import { ReplyForm } from '@/features/help/components/ReplyForm';
import { TimeSpanSelects } from '@/features/help/components/TimeSpanSelects';
import { WeekdayButtons } from '@/features/help/components/WeekdayButtons';

vi.mock('@/features/help/actions', () => ({
  answerDidYouTalkAction: vi.fn(),
  markReplyHelpedAction: vi.fn(),
  offerCallAction: vi.fn(),
  recordBookingTapAction: vi.fn(),
  sendReplyAction: vi.fn(),
  tapTalkMoreAction: vi.fn(),
}));

const PRIVACY_LINE =
  "Seen by the founder who asked and by Volta's team. Not shown to other founders.";
const DELETION_LINE =
  'Deleted from the OS 30 days after this blocker closes. Backup copies are gone within 7 days after that.';

/** What no screen may say: none of it is true (spec 04 M8; spec 08 P14; G6). */
const FORBIDDEN_PROMISES = [
  'Shown only to the founder who asked',
  'Only the founder who asked',
  'encrypted',
  "can't be read",
  'end to end',
];

const SENT_AT = new Date('2026-11-18T15:00:00.000Z');
const TODAY = '2026-11-20';
const FIRST_OF_DECEMBER = 'Tue 1 Dec, 10:00–11:00 am';
const MONDAYS = 'Mondays, 2:00–3:30 pm';
const RETENTION: HelpTextRetention = { keptDaysAfterClose: 30, backupRetentionDays: 7 };
const MEI: FounderIdentity = {
  personId: '5c0f6a0e-0000-4000-8000-000000000001',
  fullName: 'Mei Tanaka',
  companyName: 'Lumen Health',
};
const MEI_CONTACT: ContactDetails = {
  email: 'mei@lumen.example',
  slackMemberId: null,
  bookingUrl: null,
  videoUrl: null,
};
const BLOCKER_ID = '5c0f6a0e-0000-4000-8000-0000000000b1';

/** An element's markup with the quotes and apostrophes React escapes turned back into text. */
function render(element: ReactElement): string {
  return renderToStaticMarkup(element)
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
}

/** The words of the markup alone, with every tag taken out. */
function wordsOf(markup: string): string {
  return markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

function helpPageView(overrides: Partial<HelpPageView> = {}): HelpPageView {
  return {
    blocker: {
      blockerId: BLOCKER_ID,
      headline: 'Enterprise buyer has gone quiet after a pilot',
      wording: 'Our pilot ended well and then procurement stopped answering.',
      wouldHelp: 'how others got procurement moving again',
      topic: { id: 'b2b-sales', broadName: 'Sales', specificName: 'B2B and enterprise sales' },
      author: { kind: 'unnamed' },
      sharedOn: '2026-11-17',
      isOpen: true,
    },
    me: MEI,
    contact: MEI_CONTACT,
    isSlackLinkAvailable: true,
    myReply: null,
    myCallOffer: null,
    revealedAsker: null,
    retention: RETENTION,
    today: TODAY,
    ...overrides,
  };
}

function renderHelpPage(overrides: Partial<HelpPageView> = {}): string {
  return wordsOf(render(createElement(HelpPage, { view: helpPageView(overrides) })));
}

function renderReplyForm(
  contactValues: ContactFormValues = toContactFormValues(MEI_CONTACT),
): string {
  return wordsOf(
    render(
      createElement(ReplyForm, {
        blockerId: BLOCKER_ID,
        me: MEI,
        savedContact: MEI_CONTACT,
        contactValues,
        onContactChange: () => undefined,
        isSlackLinkAvailable: true,
        retention: RETENTION,
        onSent: () => undefined,
      }),
    ),
  );
}

function renderCallOfferForm(savedContact: ContactDetails): string {
  return render(
    createElement(CallOfferForm, {
      blockerId: BLOCKER_ID,
      me: MEI,
      savedContact,
      contactValues: toContactFormValues(savedContact),
      onContactChange: () => undefined,
      isSlackLinkAvailable: true,
      retention: RETENTION,
      today: TODAY,
      onSent: () => undefined,
    }),
  );
}

function handOff(slackUrl: string | null): HandOff {
  return {
    helper: MEI,
    helperFirstName: 'Mei',
    emailAddress: 'mei@lumen.example',
    message: 'Hi Mei, Tue 2 pm works for me. Sam, Brightwater AI.',
    mailtoUrl: 'mailto:mei@lumen.example?subject=A%20call&body=Hi%20Mei',
    slackUrl,
  };
}

/** A hand-off to a helper who shared their Slack member ID and not their email address. */
function slackOnlyHandOff(): HandOff {
  return {
    ...handOff('slack://user?team=T0001&id=U0002'),
    emailAddress: null,
    mailtoUrl: null,
  };
}

function receivedReply(overrides: Partial<ReceivedReply> = {}): ReceivedReply {
  return {
    replyId: '5c0f6a0e-0000-4000-8000-0000000000c1',
    helper: MEI,
    sentAt: SENT_AT,
    text: { kind: 'available', text: 'We asked our champion to book 15 minutes with procurement.' },
    helpedAt: null,
    talkMore: { kind: 'not_tapped' },
    ...overrides,
  };
}

function receivedCallOffer(overrides: Partial<ReceivedCallOffer> = {}): ReceivedCallOffer {
  return {
    offerId: '5c0f6a0e-0000-4000-8000-0000000000d1',
    helper: MEI,
    sentAt: SENT_AT,
    content: {
      kind: 'available',
      booking: {
        bookingUrl: null,
        times: {
          kind: 'reachable',
          options: [
            { label: FIRST_OF_DECEMBER, handOff: handOff(null) },
            { label: MONDAYS, handOff: handOff(null) },
          ],
          noneOfTheseWork: handOff(null),
        },
      },
      videoUrl: null,
      note: { kind: 'available', text: 'Happy to walk you through what we did.' },
    },
    bookingTappedAt: null,
    didTalkAnswer: null,
    ...overrides,
  };
}

function renderPanel(view: RepliesAndOffersView): string {
  return wordsOf(render(createElement(RepliesAndOffersPanel, { view })));
}

function askerView(
  replies: readonly ReceivedReply[],
  callOffers: readonly ReceivedCallOffer[],
): RepliesAndOffersView {
  return {
    viewer: 'asker',
    blockerId: BLOCKER_ID,
    headline: 'Enterprise buyer has gone quiet after a pilot',
    replies,
    callOffers,
    retention: RETENTION,
  };
}

describe("the helper's page", () => {
  it('shows the blocker as it was shared under "You said you can help", with the two choices', () => {
    const page = renderHelpPage();

    expect(page).toContain('You said you can help');
    expect(page).toContain('Enterprise buyer has gone quiet after a pilot');
    expect(page).toContain('Our pilot ended well and then procurement stopped answering.');
    expect(page).toContain('Would help: how others got procurement moving again');
    expect(page).toContain('B2B and enterprise sales · a founder (name not shared)');
    expect(page).toContain('Write a short reply');
    expect(page).toContain('Offer a short call');
  });

  it('shows a name and company only for a blocker that was shared with a name', () => {
    const named = renderHelpPage({
      blocker: {
        ...helpPageView().blocker,
        author: { kind: 'named', fullName: 'Sam Okafor', companyName: 'Brightwater AI' },
      },
    });

    expect(named).toContain('B2B and enterprise sales · Sam Okafor, Brightwater AI');
    expect(renderHelpPage()).not.toContain('Sam Okafor');
  });

  it('says who asked only once the asker tapped "Talk more" or tapped to book', () => {
    const before = renderHelpPage();
    const after = renderHelpPage({
      revealedAsker: { fullName: 'Sam Okafor', companyName: 'Brightwater AI', revealedAt: SENT_AT },
    });

    expect(before).not.toContain('Asked by');
    expect(after).toContain('Asked by: Sam Okafor, Brightwater AI');
  });

  it('shows the helper their own reply again in place of the reply choice, and still offers a call', () => {
    const page = renderHelpPage({
      myReply: {
        replyId: '5c0f6a0e-0000-4000-8000-0000000000c1',
        sentAt: SENT_AT,
        text: { kind: 'available', text: 'We asked our champion to book 15 minutes.' },
        helpedAt: SENT_AT,
        talkMoreAt: null,
      },
    });

    expect(page).toContain('Your reply');
    expect(page).toContain('We asked our champion to book 15 minutes.');
    expect(page).toContain('The founder who asked said this helped.');
    expect(page).toContain(DELETION_LINE);
    expect(page).not.toContain('Write a short reply');
    expect(page).toContain('Offer a short call');
  });

  it('shows the helper their own call offer again in place of the call choice', () => {
    const page = renderHelpPage({
      myCallOffer: {
        offerId: '5c0f6a0e-0000-4000-8000-0000000000d1',
        sentAt: SENT_AT,
        content: {
          kind: 'available',
          booking: { bookingUrl: null, times: [FIRST_OF_DECEMBER, MONDAYS] },
          videoUrl: null,
          note: null,
        },
        bookingTappedAt: SENT_AT,
        wasThanked: true,
      },
    });

    expect(page).toContain('Your call offer');
    expect(page).toContain(`${FIRST_OF_DECEMBER} · ${MONDAYS}`);
    expect(page).not.toContain('How to talk');
    expect(page).toContain('The founder who asked tapped to book.');
    expect(page).toContain('The founder who asked said the call helped.');
    expect(page).toContain('Write a short reply');
    expect(page).not.toContain('Offer a short call');
  });

  it('shows the helper both the booking link and the times of an offer that has both', () => {
    const page = renderHelpPage({
      myCallOffer: {
        offerId: '5c0f6a0e-0000-4000-8000-0000000000d1',
        sentAt: SENT_AT,
        content: {
          kind: 'available',
          booking: { bookingUrl: 'https://book.example/mei', times: [FIRST_OF_DECEMBER] },
          videoUrl: null,
          note: null,
        },
        bookingTappedAt: null,
        wasThanked: false,
      },
    });

    expect(page).toContain('https://book.example/mei');
    expect(page).toContain(FIRST_OF_DECEMBER);
  });

  it('still shows the video link and the line of an offer made before they were dropped', () => {
    const page = renderHelpPage({
      myCallOffer: {
        offerId: '5c0f6a0e-0000-4000-8000-0000000000d1',
        sentAt: SENT_AT,
        content: {
          kind: 'available',
          booking: { bookingUrl: 'https://book.example/mei', times: [] },
          videoUrl: 'https://video.example/mei',
          note: { kind: 'available', text: 'Happy to walk you through what we did.' },
        },
        bookingTappedAt: null,
        wasThanked: false,
      },
    });

    expect(page).toContain('How to talk:');
    expect(page).toContain('https://video.example/mei');
    expect(page).toContain('“Happy to walk you through what we did.”');
  });

  it('says when the words were deleted instead of showing them', () => {
    const page = renderHelpPage({
      myReply: {
        replyId: '5c0f6a0e-0000-4000-8000-0000000000c1',
        sentAt: SENT_AT,
        text: { kind: 'deleted', deletedAt: new Date('2026-12-20T15:00:00.000Z') },
        helpedAt: null,
        talkMoreAt: null,
      },
    });

    expect(page).toMatch(/Deleted on .*2026\./);
  });

  it('says the words are missing, with no deletion date, for a reply on record with no words (L2)', () => {
    const page = renderHelpPage({
      myReply: {
        replyId: '5c0f6a0e-0000-4000-8000-0000000000c1',
        sentAt: SENT_AT,
        text: { kind: 'missing' },
        helpedAt: null,
        talkMoreAt: null,
      },
    });

    expect(page).toContain('Your reply');
    expect(page).toContain('The words of this message are missing.');
    expect(page).not.toContain('Deleted on');
  });

  it('offers no way to send anything on a blocker that has closed', () => {
    const page = renderHelpPage({
      blocker: { ...helpPageView().blocker, isOpen: false },
      myReply: {
        replyId: '5c0f6a0e-0000-4000-8000-0000000000c1',
        sentAt: SENT_AT,
        text: { kind: 'available', text: 'We asked our champion to book 15 minutes.' },
        helpedAt: null,
        talkMoreAt: null,
      },
    });

    expect(page).toContain('This blocker has closed. Nothing more can be sent on it.');
    expect(page).toContain('We asked our champion to book 15 minutes.');
    expect(page).not.toContain('Write a short reply');
    expect(page).not.toContain('Offer a short call');
  });
});

describe('the reply form', () => {
  it('carries the hint, the line that names every reader, how to reach the helper and the two deletion dates', () => {
    const form = renderReplyForm();

    expect(form).toContain('Share what you tried and what happened. A few lines is enough.');
    expect(form).toContain(PRIVACY_LINE);
    expect(form).toContain('How they can reach you:');
    expect(form).toContain('Mei Tanaka, Lumen Health · mei@lumen.example');
    expect(form).toContain('Change');
    expect(form).toContain('Send reply');
    expect(form).toContain(DELETION_LINE);
  });

  it('never promises that only the asker reads a reply, or that it is encrypted', () => {
    const screens = [
      renderReplyForm(),
      wordsOf(renderCallOfferForm(MEI_CONTACT)),
      renderHelpPage(),
    ];

    for (const screen of screens) {
      for (const promise of FORBIDDEN_PROMISES) expect(screen).not.toContain(promise);
    }
  });
});

describe('"How they can reach you": sharing is the helper\'s choice (11 Dec)', () => {
  const NOT_SHARED_LINE = 'Optional. Leave your email or Slack empty and it is not shared.';
  const NOTHING_SHARED_LINE = 'Nothing is shared: they cannot message you about this.';

  function renderContactFields(values: ContactFormValues): string {
    return wordsOf(
      render(
        createElement(ContactRow, {
          me: MEI,
          values,
          onChange: () => undefined,
          isSlackLinkAvailable: true,
          // A refusal about a box opens the two boxes, which "Change" otherwise does.
          emailError: 'That does not look like an email address.',
          slackMemberIdError: undefined,
        }),
      ),
    );
  }

  it('always says, on both forms, that an empty box is not shared', () => {
    expect(renderReplyForm()).toContain(NOT_SHARED_LINE);
    expect(wordsOf(renderCallOfferForm(MEI_CONTACT))).toContain(NOT_SHARED_LINE);
    expect(renderReplyForm({ email: '', slackMemberId: '' })).toContain(NOT_SHARED_LINE);
  });

  it('marks both the email box and the Slack box as optional', () => {
    const fields = renderContactFields({ email: 'not an address', slackMemberId: '' });

    expect(fields).toContain('Email address (optional)');
    expect(fields).toContain('Slack member ID (optional)');
  });

  it('shows the name and company alone once the email box is empty', () => {
    const form = renderReplyForm({ email: '  ', slackMemberId: 'U1H63D8SZ' });

    expect(form).toContain('Mei Tanaka, Lumen Health');
    expect(form).not.toContain('Mei Tanaka, Lumen Health ·');
    expect(form).not.toContain('mei@lumen.example');
    expect(form).toContain('They also get a “Message on Slack” button.');
    expect(form).not.toContain(NOTHING_SHARED_LINE);
  });

  it('says nothing is shared, in place of the Slack note, when both boxes are empty', () => {
    const form = renderReplyForm({ email: '', slackMemberId: '' });

    expect(form).toContain(NOTHING_SHARED_LINE);
    expect(form).not.toContain('They also get a “Message on Slack” button.');
    expect(form).toContain('Send reply');
  });

  it('does not say nothing is shared while the email address is', () => {
    expect(renderReplyForm()).not.toContain(NOTHING_SHARED_LINE);
  });
});

describe('the call-offer form', () => {
  it('says "about 30 minutes", carries the same line as the reply box, and ends in "Send offer"', () => {
    const form = wordsOf(renderCallOfferForm(MEI_CONTACT));

    expect(form).toContain('Offer a short call, about 30 minutes');
    expect(form).toContain('How to book:');
    expect(form).toContain('How they can reach you:');
    expect(form).toContain(PRIVACY_LINE);
    expect(form).toContain('Send offer');
    expect(form).toContain(DELETION_LINE);
  });

  it('shows the three time boxes and the optional booking link together, each empty to start', () => {
    const markup = renderCallOfferForm(MEI_CONTACT);
    const form = wordsOf(markup);

    for (const label of ['Time 1', 'Time 2', 'Time 3']) expect(form).toContain(label);
    expect(form).not.toContain('Time 4');
    expect(form.split('Pick a date or day').length - 1).toBe(3);
    expect(form).toContain('Up to three times that suit you');
    expect(form).toContain('Booking link (optional)');
    expect(markup).toContain('name="bookingUrl"');
    expect(markup).toContain('value=""');
    expect(markup.match(/aria-expanded="false"/g)).toHaveLength(3);
  });

  it('asks for no video link and no optional line any more', () => {
    const form = wordsOf(
      renderCallOfferForm({ ...MEI_CONTACT, videoUrl: 'https://video.example/mei' }),
    );

    expect(form).not.toContain('How to talk');
    expect(form).not.toContain('Video link');
    expect(form).not.toContain('Add a line');
    expect(form).not.toContain('https://video.example/mei');
  });

  it("fills the booking link in from the helper's Settings", () => {
    const markup = renderCallOfferForm({ ...MEI_CONTACT, bookingUrl: 'https://book.example/mei' });

    expect(markup).toContain('value="https://book.example/mei"');
    expect(wordsOf(markup).split('Pick a date or day').length - 1).toBe(3);
  });

  it('keeps "Send offer" off, and says why, until there is a time or a booking link', () => {
    const empty = renderCallOfferForm(MEI_CONTACT);
    const withLink = renderCallOfferForm({
      ...MEI_CONTACT,
      bookingUrl: 'https://book.example/mei',
    });

    expect(empty).toMatch(/<button[^>]*type="submit"[^>]*disabled=""/);
    expect(wordsOf(empty)).toContain('Pick a time or add a booking link to send.');
    expect(withLink).not.toMatch(/<button[^>]*type="submit"[^>]*disabled=""/);
    expect(wordsOf(withLink)).not.toContain('Pick a time or add a booking link to send.');
  });
});

describe('a time box and its picker', () => {
  it('shows a picked time as the asker will see it, with a × to clear it', () => {
    const markup = render(
      createElement(OfferedTimeField, {
        position: 2,
        value: { kind: 'date', date: '2026-12-01', from: '10:00', to: '11:00' },
        onChange: () => undefined,
        today: TODAY,
      }),
    );

    expect(wordsOf(markup)).toContain('Time 2');
    expect(wordsOf(markup)).toContain(FIRST_OF_DECEMBER);
    expect(markup).toContain('aria-label="Clear time 2"');
    expect(wordsOf(markup)).not.toContain('Pick a date or day');
  });

  it('opens on the box’s own time: a date in its month, the span chosen, "Done" on', () => {
    const markup = render(
      createElement(OfferedTimePicker, {
        id: 'picker',
        labelledBy: 'time-1',
        initial: { kind: 'date', date: '2026-12-01', from: '10:00', to: '11:00' },
        today: TODAY,
        onDone: () => undefined,
        onCancel: () => undefined,
      }),
    );
    const words = wordsOf(markup);

    expect(words).toContain('A date');
    expect(words).toContain('A day of the week');
    expect(words).toContain('December 2026');
    expect(markup).toMatch(/aria-pressed="true"[^>]*aria-label="Tuesday 1 December"/);
    expect(words).toContain('From');
    expect(words).toContain('To');
    expect(markup).toMatch(/<option value="10:00" selected="">10:00 am<\/option>/);
    expect(markup).toMatch(/<button[^>]*>Done<\/button>/);
    expect(markup).not.toMatch(/<button[^>]*disabled=""[^>]*>Done<\/button>/);
    expect(words).toContain('Cancel');
  });

  it('opens an empty box on the calendar of this month, with "Done" off while nothing is picked', () => {
    const markup = render(
      createElement(OfferedTimePicker, {
        id: 'picker',
        labelledBy: 'time-1',
        initial: null,
        today: TODAY,
        onDone: () => undefined,
        onCancel: () => undefined,
      }),
    );

    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*>Done<\/button>/);
    expect(wordsOf(markup)).toContain('November 2026');
  });

  it('marks today, and lets no day before it or more than 60 days after it be picked', () => {
    const november = render(
      createElement(MonthCalendar, {
        month: '2026-11',
        onMonthChange: () => undefined,
        today: TODAY,
        selected: null,
        onSelect: () => undefined,
      }),
    );
    const january = render(
      createElement(MonthCalendar, {
        month: '2027-01',
        onMonthChange: () => undefined,
        today: TODAY,
        selected: null,
        onSelect: () => undefined,
      }),
    );

    expect(november).toMatch(/aria-current="date" aria-label="Friday 20 November"/);
    expect(november).toMatch(/disabled="" aria-pressed="false" aria-label="Thursday 19 November"/);
    expect(november).not.toMatch(/disabled=""[^>]*aria-label="Friday 20 November"/);
    expect(november).toMatch(/aria-label="Previous month"[^>]*disabled=""/);
    expect(january).not.toMatch(/disabled=""[^>]*aria-label="Tuesday 19 January"/);
    expect(january).toMatch(/disabled=""[^>]*aria-label="Wednesday 20 January"/);
    expect(january).toMatch(/aria-label="Next month"[^>]*disabled=""/);
  });

  it('starts the calendar on Monday', () => {
    const words = wordsOf(
      render(
        createElement(MonthCalendar, {
          month: '2026-12',
          onMonthChange: () => undefined,
          today: TODAY,
          selected: null,
          onSelect: () => undefined,
        }),
      ),
    );

    expect(words.indexOf('Monday')).toBeLessThan(words.indexOf('Tuesday'));
    expect(words.indexOf('Saturday')).toBeLessThan(words.indexOf('Sunday'));
  });

  it('marks the picked day of the week with aria-pressed and a check, not colour alone', () => {
    const markup = render(
      createElement(WeekdayButtons, { selected: 'wednesday', onSelect: () => undefined }),
    );

    expect(markup.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(markup.match(/aria-pressed="false"/g)).toHaveLength(6);
    expect(markup).toMatch(/aria-pressed="true"[^>]*><svg[^]*?Wednesday<\/button>/);
    expect(wordsOf(markup).indexOf('Monday')).toBeLessThan(wordsOf(markup).indexOf('Sunday'));
  });

  it('offers half hours from 7:00 am to 8:30 pm for "From", and only later times for "To"', () => {
    const markup = render(
      createElement(TimeSpanSelects, {
        from: '11:30',
        to: null,
        onFromChange: () => undefined,
        onToChange: () => undefined,
      }),
    );
    const [fromList = '', toList = ''] = markup.split('</select>');

    expect(fromList).toContain('<option value="07:00">7:00 am</option>');
    expect(fromList).toContain('<option value="20:30">8:30 pm</option>');
    expect(fromList).not.toContain('<option value="21:00">');
    expect(toList).not.toContain('<option value="11:30">');
    expect(toList).toContain('<option value="12:00">12:00 pm</option>');
    expect(toList).toContain('<option value="21:00">9:00 pm</option>');
  });
});

describe("the asker's panel", () => {
  it("shows a reply under the helper's name and company, with the two buttons and the line before the tap", () => {
    const panel = renderPanel(askerView([receivedReply()], []));

    expect(panel).toContain('Mei Tanaka, Lumen Health');
    expect(panel).toContain('We asked our champion to book 15 minutes with procurement.');
    expect(panel).toContain('This helped');
    expect(panel).toContain('Talk more');
    expect(panel).toContain(
      'Talk more shows you how to reach Mei. Mei will see your name and company.',
    );
    expect(panel).toContain(DELETION_LINE);
    expect(panel).not.toContain('mei@lumen.example');
  });

  it('after "Talk more" shows the name, the address and the message as text, each with "Copy", and "Email Mei"', () => {
    const markup = render(
      createElement(RepliesAndOffersPanel, {
        view: askerView(
          [
            receivedReply({
              talkMore: { kind: 'tapped', tappedAt: SENT_AT, handOff: handOff(null) },
            }),
          ],
          [],
        ),
      }),
    );
    const panel = wordsOf(markup);

    expect(panel).toContain('mei@lumen.example');
    expect(panel).toContain('Hi Mei, Tue 2 pm works for me. Sam, Brightwater AI.');
    expect(panel).toContain('Email Mei');
    expect(panel.split('Copy').length - 1).toBeGreaterThanOrEqual(3);
    expect(markup).toContain('href="mailto:mei@lumen.example?subject=A%20call&body=Hi%20Mei"');
    expect(panel).toContain("We don't see or keep any of it.");
    expect(panel).not.toContain('Message on Slack');
  });

  it('shows "Message on Slack", with no name on it, only when there is a Slack link', () => {
    const panel = renderPanel(
      askerView(
        [
          receivedReply({
            talkMore: {
              kind: 'tapped',
              tappedAt: SENT_AT,
              handOff: handOff('slack://user?team=T0001&id=U0002'),
            },
          }),
        ],
        [],
      ),
    );

    expect(panel).toContain('Message on Slack');
    expect(panel).not.toContain('Message Mei on Slack');
  });

  it('shows no "Talk more" button, and says so in one line, when the helper shared nothing', () => {
    const panel = renderPanel(askerView([receivedReply({ talkMore: { kind: 'no_contact' } })], []));

    expect(panel).toContain('We asked our champion to book 15 minutes with procurement.');
    expect(panel).toContain('Mei did not share contact details.');
    expect(panel).not.toContain('Talk more');
    expect(panel).toContain('This helped');
    expect(panel).not.toContain('How to reach Mei');
    expect(panel).not.toContain('mei@lumen.example');
  });

  it('does not say the helper shared nothing while "Talk more" can still be tapped', () => {
    const panel = renderPanel(askerView([receivedReply()], []));

    expect(panel).not.toContain('did not share contact details');
  });

  it('after "Talk more" shows no address line and no "Email Mei" when only Slack was shared', () => {
    const markup = render(
      createElement(RepliesAndOffersPanel, {
        view: askerView(
          [
            receivedReply({
              talkMore: { kind: 'tapped', tappedAt: SENT_AT, handOff: slackOnlyHandOff() },
            }),
          ],
          [],
        ),
      }),
    );
    const panel = wordsOf(markup);

    expect(panel).toContain('How to reach Mei');
    expect(panel).toContain('Message on Slack');
    expect(panel).toContain('Hi Mei, Tue 2 pm works for me. Sam, Brightwater AI.');
    expect(panel).not.toContain('Email Mei');
    expect(panel).not.toContain('Email address');
    expect(markup).not.toContain('mailto:');
    expect(panel).not.toContain('did not share contact details');
  });

  it('shows offered times as text, with the same line, when the helper can no longer be reached', () => {
    const offer = receivedCallOffer({
      content: {
        kind: 'available',
        booking: {
          bookingUrl: null,
          times: { kind: 'no_contact', labels: [FIRST_OF_DECEMBER, MONDAYS] },
        },
        videoUrl: null,
        note: null,
      },
    });

    const markup = render(createElement(RepliesAndOffersPanel, { view: askerView([], [offer]) }));
    const panel = wordsOf(markup);

    expect(panel).toContain(`${FIRST_OF_DECEMBER} · ${MONDAYS}`);
    expect(panel).toContain('Mei did not share contact details.');
    expect(panel).not.toContain('None of these work');
    expect(markup).not.toMatch(/<button[^>]*>Tue 1 Dec/);
  });

  it('shows a call offer with times as one button per time, then "None of these work"', () => {
    const panel = renderPanel(askerView([], [receivedCallOffer()]));

    expect(panel).toContain('Mei Tanaka, Lumen Health can talk for about 30 minutes.');
    expect(panel).toContain('“Happy to walk you through what we did.”');
    expect(panel).toContain('Booking tells Mei your name and company.');
    expect(panel).toContain(FIRST_OF_DECEMBER);
    expect(panel).toContain(MONDAYS);
    expect(panel).toContain('None of these work');
    expect(panel).not.toContain('Book a time');
    expect(panel).not.toContain('Did you and Mei talk?');
  });

  it('shows a call offer with a booking link as "Book a time"', () => {
    const offer = receivedCallOffer({
      content: {
        kind: 'available',
        booking: { bookingUrl: 'https://book.example/mei', times: null },
        videoUrl: 'https://video.example/mei',
        note: null,
      },
    });

    const panel = renderPanel(askerView([], [offer]));

    expect(panel).toContain('Book a time');
    expect(panel).toContain('Booking tells Mei your name and company.');
    expect(panel).toContain('How to talk: https://video.example/mei');
    expect(panel).not.toContain('None of these work');
  });

  it('shows "Book a time" and the time buttons together for an offer with both', () => {
    const offer = receivedCallOffer({
      content: {
        kind: 'available',
        booking: {
          bookingUrl: 'https://book.example/mei',
          times: {
            kind: 'reachable',
            options: [{ label: MONDAYS, handOff: handOff(null) }],
            noneOfTheseWork: handOff(null),
          },
        },
        videoUrl: null,
        note: null,
      },
    });

    const panel = renderPanel(askerView([], [offer]));

    expect(panel).toContain('Book a time');
    expect(panel).toContain(MONDAYS);
    expect(panel).toContain('None of these work');
    expect(panel).not.toContain('How to talk');
  });

  it('asks "Did you and Mei talk?" with the four answers in order, only after a booking tap', () => {
    const panel = renderPanel(askerView([], [receivedCallOffer({ bookingTappedAt: SENT_AT })]));

    expect(panel).toContain('Did you and Mei talk?');
    const positions = ['Yes, it helped', 'Yes', 'Not yet', "It didn't happen"].map((answer) =>
      panel.lastIndexOf(answer),
    );
    expect(positions.every((position) => position !== -1)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it('shows a co-founder that help came, from whom and when, with no word and no button', () => {
    const fact = { id: '5c0f6a0e-0000-4000-8000-0000000000c1', helper: MEI, sentAt: SENT_AT };

    const panel = renderPanel({
      viewer: 'co_founder',
      blockerId: BLOCKER_ID,
      replies: [fact],
      callOffers: [{ ...fact, id: '5c0f6a0e-0000-4000-8000-0000000000d1' }],
    });

    expect(panel).toMatch(/Mei Tanaka, Lumen Health replied on .*2026\./);
    expect(panel).toMatch(/Mei Tanaka, Lumen Health offered a call on .*2026\./);
    for (const button of ['This helped', 'Talk more', 'Book a time', 'Did you and']) {
      expect(panel).not.toContain(button);
    }
  });

  it('renders nothing when there is no reply and no call offer', () => {
    expect(renderPanel(askerView([], []))).toBe('');
  });
});

describe('DidYouTalkPrompt', () => {
  it("asks the one question under the blocker's headline, with the four answers", () => {
    const prompt = wordsOf(
      render(
        createElement(DidYouTalkPrompt, {
          question: {
            offerId: '5c0f6a0e-0000-4000-8000-0000000000d1',
            blockerId: BLOCKER_ID,
            headline: 'Enterprise buyer has gone quiet after a pilot',
            helperFirstName: 'Mei',
            currentAnswer: null,
          },
        }),
      ),
    );

    expect(prompt).toContain('Enterprise buyer has gone quiet after a pilot');
    expect(prompt).toContain('Did you and Mei talk?');
    for (const answer of ['Yes, it helped', 'Yes', 'Not yet', "It didn't happen"]) {
      expect(prompt).toContain(answer);
    }
  });
});
