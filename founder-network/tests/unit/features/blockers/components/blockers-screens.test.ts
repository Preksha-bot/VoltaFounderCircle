/**
 * What the blockers feature's screens say, rendered on the server from plain data (spec 01 P-1 to
 * P-5, b.1, b.2; spec 02 B1; spec 03 B3 to B5, R36 to R44; ASSUMPTIONS B2, B11, B12, B13, E11,
 * F4; Laura 20 Nov, L1 and L3).
 *
 * The rules are the service's and are tested against the database in
 * `tests/integration/blockers/`. These tests are about the wording, about what sits where, and
 * about what a screen leaves out. The Server Actions and the help feature are replaced: nothing
 * is saved here. Every person, company and text is made up.
 */

import { createElement, Fragment, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import type { SharedAnswer, TopicRef } from '@/features/board';
import type { DidYouTalkQuestion, FounderIdentity } from '@/features/help';

import type {
  BlockerOutcome,
  BlockersFormView,
  MyBlockerView,
  MyOpenBlockerCard,
  MyOpenBlockersSectionView,
  NetworkDashboardCardView,
  PastBlocker,
} from '@/features/blockers/types';

import { AddBlockerPanel } from '@/features/blockers/components/AddBlockerPanel';
import { BlockerQuestion } from '@/features/blockers/components/BlockerQuestion';
import { BlockersFormSection } from '@/features/blockers/components/BlockersFormSection';
import { BlockersNextButton } from '@/features/blockers/components/BlockersNextButton';
import { MyBlockerPanel } from '@/features/blockers/components/MyBlockerPanel';
import { MyOpenBlockersSection } from '@/features/blockers/components/MyOpenBlockersSection';
import { NetworkDashboardCard } from '@/features/blockers/components/NetworkDashboardCard';
import { PastBlockersPanel } from '@/features/blockers/components/PastBlockersPanel';

vi.mock('@/features/blockers/actions', () => ({
  postBlockerAction: vi.fn(),
  previewBlockersAction: vi.fn(),
  setBlockerStatusAction: vi.fn(),
  submitUpdateWithBlockersAction: vi.fn(),
  takeDownBlockerAction: vi.fn(),
}));

vi.mock('@/features/help', () => ({
  DidYouTalkPrompt: ({ question }: { readonly question: DidYouTalkQuestion }): ReactElement =>
    createElement('div', { 'data-part': 'did-you-talk' }, `question:${question.offerId}`),
}));

const NOW = new Date('2026-11-20T15:00:00.000Z');
const SALES: TopicRef = {
  id: 'b2b-and-enterprise-sales',
  broadName: 'Sales',
  specificName: 'B2B and enterprise sales',
};
const PRICING: TopicRef = { id: 'pricing', broadName: 'Sales', specificName: 'Pricing' };
const BLOCKER_ID = '5c0f6a0e-0000-4000-8000-0000000000b1';
const MEI: FounderIdentity = {
  personId: '5c0f6a0e-0000-4000-8000-000000000001',
  fullName: 'Mei Tanaka',
  companyName: 'Lumen Health',
};
const STATUS_BUTTONS = [
  'Still stuck',
  'Solved',
  "Solved with a founder's help",
  'No longer a priority',
];
const REPLIES_MARK = 'the-replies-and-call-offers';

/** An element's markup with the quotes and apostrophes React escapes turned back into text. */
function render(node: ReactNode): string {
  return renderToStaticMarkup(node)
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
}

/** The words of the markup alone, with every tag taken out. */
function wordsOf(markup: string): string {
  return markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

function answer(suffix: string, whatHelped: string, topic: TopicRef = SALES): SharedAnswer {
  return { answerId: `answer-${suffix}`, whatHelped, topic, sharedOn: '2026-11-10' };
}

function ownCard(overrides: Partial<MyOpenBlockerCard> = {}): MyOpenBlockerCard {
  return {
    blockerId: BLOCKER_ID,
    topic: SALES,
    sharingChoice: 'without_name',
    headline: 'Enterprise buyer has gone quiet after a pilot',
    standing: { kind: 'waiting' },
    postedAt: NOW,
    bestAnswers: [],
    ...overrides,
  };
}

function ownSection(
  cards: readonly MyOpenBlockerCard[],
  remaining = 4 - cards.length,
): MyOpenBlockersSectionView {
  return { cards, slots: { openCount: 4 - remaining, maxOpen: 4, remaining }, now: NOW };
}

function myBlocker(overrides: Partial<MyBlockerView> = {}): MyBlockerView {
  return {
    blockerId: BLOCKER_ID,
    topic: SALES,
    sharingChoice: 'with_name',
    headline: 'Enterprise buyer has gone quiet after a pilot',
    wording: 'Our pilot ended well and then procurement stopped answering.',
    wouldHelp: 'Hearing how someone got a buyer talking again.',
    postedAt: NOW,
    status: 'open',
    standing: { kind: 'asked', askedCount: 1 },
    outcome: null,
    helpers: [MEI],
    ...overrides,
  };
}

const SOLVED_WITH_HELP: BlockerOutcome = {
  finalStatus: 'solved_with_help',
  closedAt: new Date('2026-11-18T15:00:00.000Z'),
  helpedByName: 'Mei Tanaka',
  whatHelped: 'Asked our champion to book 15 minutes with procurement.',
  isWhatHelpedShared: true,
  closedBy: 'founder',
};

describe('the founder’s own blockers at the top of the network page', () => {
  it('shows the topic, who sees it, the headline, where it stands, when it was shared and "Open"', () => {
    const markup = render(createElement(MyOpenBlockersSection, { view: ownSection([ownCard()]) }));
    const words = wordsOf(markup);

    expect(words).toContain('Your blocker · Sales › B2B and enterprise sales');
    // B20: the topic and who sees it are in the bold italic top-line look, not a small grey line.
    expect(markup).toMatch(/<span class="[^"]*topLine[^"]*"><span[^>]*>Sales<span/);
    expect(markup).toMatch(/<p class="[^"]*topLine[^"]*">Shared without your name<\/p>/);
    expect(words).toContain('Shared without your name');
    expect(words).toContain('Enterprise buyer has gone quiet after a pilot');
    expect(words).toContain("Waiting for a founder who's been through this");
    expect(words).toContain('Shared today');
    expect(markup).toContain(`href="/network/blockers/${BLOCKER_ID}"`);
    expect(words).toContain('Open');
  });

  it('says "Asked 1 founder" after the first ask and "Asked 2 founders" after the second', () => {
    const first = ownCard({ standing: { kind: 'asked', askedCount: 1 } });
    const second = ownCard({
      blockerId: '5c0f6a0e-0000-4000-8000-0000000000b2',
      standing: { kind: 'asked', askedCount: 2 },
    });

    const words = wordsOf(
      render(createElement(MyOpenBlockersSection, { view: ownSection([first, second]) })),
    );

    expect(words).toContain("Asked 1 founder who's been through this. Waiting for a reply.");
    expect(words).toContain("Asked 2 founders who've been through this. Waiting for a reply.");
  });

  it('shows the best two answers under the label, with a link into Find help for the topic', () => {
    const card = ownCard({
      bestAnswers: [
        answer('1', 'Asked our champion to book 15 minutes with procurement and us together.'),
        answer('2', 'Offered a smaller first order to get past the freeze.'),
      ],
    });

    const markup = render(createElement(MyOpenBlockersSection, { view: ownSection([card]) }));
    const words = wordsOf(markup);

    expect(words).toContain('Founders who solved this said:');
    expect(words).toContain(
      '· “Asked our champion to book 15 minutes with procurement and us together.”',
    );
    expect(words).toContain('· “Offered a smaller first order to get past the freeze.”');
    expect(words).toContain('See all answers on this topic');
    expect(markup).toContain('href="/network?tab=find&topic=b2b-and-enterprise-sales"');
  });

  it('shows nothing extra on a card whose topic has no answers', () => {
    const markup = render(createElement(MyOpenBlockersSection, { view: ownSection([ownCard()]) }));

    expect(markup).not.toContain('Founders who solved this said');
    expect(markup).not.toContain('See all answers');
    expect(markup).not.toContain('answers on this topic');
    expect(markup).not.toContain('tab=find');
  });

  it('gives each card its own topic’s answers, an Only Volta card included', () => {
    const onlyVolta = ownCard({
      blockerId: '5c0f6a0e-0000-4000-8000-0000000000b2',
      topic: PRICING,
      sharingChoice: 'volta_only',
      standing: { kind: 'only_volta' },
      bestAnswers: [answer('3', 'Tested two prices with five customers each.', PRICING)],
    });
    const shared = ownCard({ bestAnswers: [answer('1', 'Offered a smaller first order.')] });

    const markup = render(
      createElement(MyOpenBlockersSection, { view: ownSection([onlyVolta, shared]) }),
    );
    const words = wordsOf(markup);

    expect(words).toContain('Only Volta sees this');
    expect(words).toContain('Added today');
    expect(words).toContain('“Tested two prices with five customers each.”');
    expect(markup).toContain('href="/network?tab=find&topic=pricing"');
    expect(markup).toContain('href="/network?tab=find&topic=b2b-and-enterprise-sales"');
  });

  it('folds the answers to one line on all but the newest card once there are three cards', () => {
    const cards = ['b1', 'b2', 'b3'].map((suffix, index) =>
      ownCard({
        blockerId: `5c0f6a0e-0000-4000-8000-0000000000${suffix}`,
        bestAnswers: [answer(`${index}-a`, `Answer one of card ${index}.`)].concat(
          index === 1 ? [answer(`${index}-b`, 'A second answer.')] : [],
        ),
      }),
    );

    const words = wordsOf(
      render(createElement(MyOpenBlockersSection, { view: ownSection(cards) })),
    );

    expect(words).toContain('“Answer one of card 0.”');
    expect(words).not.toContain('Answer one of card 1.');
    expect(words).not.toContain('Answer one of card 2.');
    expect(words).toContain('2 answers on this topic · Show');
    expect(words).toContain('1 answer on this topic · Show');
  });

  it('offers "+ Add blocker" with the number left, only while a slot is free', () => {
    const withRoom = render(
      createElement(MyOpenBlockersSection, { view: ownSection([ownCard()]) }),
    );
    const atTheCap = render(
      createElement(MyOpenBlockersSection, { view: ownSection([ownCard()], 0) }),
    );

    expect(wordsOf(withRoom)).toContain('+ Add blocker (3)');
    expect(withRoom).toContain('href="/network/blockers/new"');
    expect(atTheCap).not.toContain('Add blocker');
    expect(atTheCap).not.toContain('href="/network/blockers/new"');
  });

  it('always offers "Past blockers", with no card too', () => {
    const markup = render(createElement(MyOpenBlockersSection, { view: ownSection([]) }));

    expect(wordsOf(markup)).toContain('Past blockers');
    expect(markup).toContain('href="/network/past"');
    expect(wordsOf(markup)).toContain('+ Add blocker (4)');
  });

  it('offers "Help you\'ve given" beside "Past blockers", in the same look, with no card and at the cap (G19)', () => {
    const empty = render(createElement(MyOpenBlockersSection, { view: ownSection([]) }));
    const atTheCap = render(
      createElement(MyOpenBlockersSection, { view: ownSection([ownCard()], 0) }),
    );
    /** The anchor of a link, from its opening tag to its closing tag. */
    const linkTo = (markup: string, href: string): string =>
      new RegExp(`<a[^>]*href="${href}"[^>]*>[^<]*</a>`).exec(markup)?.[0] ?? '';

    for (const markup of [empty, atTheCap]) {
      const past = linkTo(markup, '/network/past');
      const helpGiven = linkTo(markup, '/network/help-given');
      expect(wordsOf(past)).toContain('Past blockers');
      expect(wordsOf(helpGiven)).toContain("Help you've given");
      // The same button look: the two anchors differ in their address and words only.
      expect(helpGiven.replace(/href="[^"]*"/, '').replace(/>[^<]*</, '><')).toBe(
        past.replace(/href="[^"]*"/, '').replace(/>[^<]*</, '><'),
      );
      // Beside it: "Past blockers" first, then "Help you've given".
      expect(markup.indexOf(past)).toBeLessThan(markup.indexOf(helpGiven));
    }
  });

  it('has no control to edit a blocker or to change who sees it', () => {
    const markup = render(createElement(MyOpenBlockersSection, { view: ownSection([ownCard()]) }));

    expect(markup).not.toMatch(/<(input|textarea|select)\b/);
    expect(wordsOf(markup)).not.toMatch(/\b(Edit|Change)\b/);
  });
});

describe('the dashboard card', () => {
  function dashboardCard(
    overrides: Partial<NetworkDashboardCardView> = {},
  ): NetworkDashboardCardView {
    return { beenThereCount: 0, openBlockers: [], didYouTalkQuestions: [], ...overrides };
  }

  it('says how many founders are stuck on something the founder has been through', () => {
    const two = render(
      createElement(NetworkDashboardCard, { card: dashboardCard({ beenThereCount: 2 }) }),
    );
    const one = render(
      createElement(NetworkDashboardCard, { card: dashboardCard({ beenThereCount: 1 }) }),
    );

    expect(wordsOf(two)).toContain("2 founders are stuck on something you've been through.");
    expect(two).toContain('href="/network?tab=help"');
    expect(wordsOf(one)).toContain("1 founder is stuck on something you've been through.");
  });

  it('leaves the count out when it is 0', () => {
    const markup = render(
      createElement(NetworkDashboardCard, {
        card: dashboardCard({
          openBlockers: [
            { blockerId: BLOCKER_ID, headline: 'Pricing a pilot', standing: { kind: 'waiting' } },
          ],
        }),
      }),
    );

    expect(markup).not.toContain('stuck on something');
    expect(markup).not.toContain('tab=help');
  });

  it('shows each open blocker with where it stands and a link to it: that there is a reply, never its words', () => {
    const markup = render(
      createElement(NetworkDashboardCard, {
        card: dashboardCard({
          openBlockers: [
            {
              blockerId: BLOCKER_ID,
              headline: 'Enterprise buyer has gone quiet after a pilot',
              standing: { kind: 'has_help', replyCount: 1, callOfferCount: 2 },
            },
          ],
        }),
      }),
    );

    expect(wordsOf(markup)).toContain('Enterprise buyer has gone quiet after a pilot');
    expect(wordsOf(markup)).toContain('1 reply and 2 call offers');
    expect(markup).toContain(`href="/network/blockers/${BLOCKER_ID}"`);
  });

  it('asks each waiting "Did you and … talk?" with the help feature’s own prompt', () => {
    const question: DidYouTalkQuestion = {
      offerId: 'offer-1',
      blockerId: BLOCKER_ID,
      headline: 'Pricing a pilot',
      helperFirstName: 'Mei',
      currentAnswer: null,
    };

    const markup = render(
      createElement(NetworkDashboardCard, {
        card: dashboardCard({ didYouTalkQuestions: [question] }),
      }),
    );

    expect(markup).toContain('question:offer-1');
    expect(markup).not.toContain('Nothing is waiting');
  });

  it('shows one plain line and a link to the network page when there is nothing', () => {
    const markup = render(createElement(NetworkDashboardCard, { card: dashboardCard() }));

    expect(wordsOf(markup)).toContain('Nothing is waiting for you in the Founders Circle.');
    expect(markup).toContain('href="/network"');
  });
});

describe('the founder’s own blocker page', () => {
  function openPage(view: MyBlockerView = myBlocker()): string {
    return render(
      createElement(
        MyBlockerPanel,
        { view, now: NOW },
        createElement('div', { 'data-part': 'replies' }, REPLIES_MARK),
      ),
    );
  }

  it('shows an open blocker as posted, with where it stands and who sees it', () => {
    const words = wordsOf(openPage());

    expect(words).toContain('Sales › B2B and enterprise sales · Shared with your name and company');
    expect(words).toContain('Enterprise buyer has gone quiet after a pilot');
    expect(words).toContain('Our pilot ended well and then procurement stopped answering.');
    expect(words).toContain('Would help: Hearing how someone got a buyer talking again.');
    expect(words).toContain("Asked 1 founder who's been through this. Waiting for a reply.");
    expect(words).toContain('Shared today');
  });

  it('writes the topic and who sees it as one line in the bold italic top-line look (B20)', () => {
    const topLine = /<p class="[^"]*topLine[^"]*">.*?<\/p>/.exec(openPage())?.[0] ?? '';

    expect(wordsOf(topLine).trim()).toBe(
      'Sales › B2B and enterprise sales · Shared with your name and company',
    );
  });

  it('says a one-sentence blocker once: the headline, with no description under it (B20)', () => {
    const sentence = 'My customers are moving to other faster services and leaving the platform';
    const open: Partial<MyBlockerView> = {};
    const closed: Partial<MyBlockerView> = {
      status: 'solved_with_help',
      standing: null,
      outcome: SOLVED_WITH_HELP,
      helpers: [],
    };

    for (const state of [open, closed]) {
      const words = wordsOf(
        openPage(myBlocker({ headline: sentence, wording: `${sentence}.`, ...state })),
      );

      expect(words.split(sentence)).toHaveLength(2);
    }
  });

  it('shows only the rest of the description under a headline it starts with (B20)', () => {
    const words = wordsOf(
      openPage(
        myBlocker({
          headline: 'Our buyer stopped replying',
          wording: 'Our buyer stopped replying. We sent the contract in May.',
        }),
      ),
    );

    expect(words.split('Our buyer stopped replying')).toHaveLength(2);
    expect(words).toContain('We sent the contract in May.');
  });

  it('shows the replies, then exactly the four status buttons, then "Take down"', () => {
    const words = wordsOf(openPage());

    const places = [REPLIES_MARK, ...STATUS_BUTTONS, 'Take down'].map((text) =>
      words.indexOf(text),
    );
    expect(places.every((place) => place >= 0)).toBe(true);
    expect(places).toEqual([...places].sort((left, right) => left - right));
  });

  it('pre-selects no status and asks nothing until a button is tapped', () => {
    const markup = openPage();

    expect(markup).not.toContain('aria-checked="true"');
    expect(markup).not.toContain('What helped?');
    expect(markup).not.toContain('How did it end?');
    // B18: the warning opens only once "Take down" is pressed.
    expect(markup).not.toContain('Take this blocker down?');
  });

  it('has no control to edit a posted blocker or to change who sees it', () => {
    const markup = openPage();

    expect(markup).not.toMatch(/<(input|textarea|select)\b/);
    expect(wordsOf(markup)).not.toMatch(/\b(Edit|Change|Use my own words)\b/);
    expect(wordsOf(markup)).toContain(
      "A blocker can't be edited once it is posted. To reword it, take it down and add a new one.",
    );
  });

  it('shows a closed blocker with how it ended, and no buttons', () => {
    const markup = render(
      createElement(MyBlockerPanel, {
        view: myBlocker({
          status: 'solved_with_help',
          standing: null,
          outcome: SOLVED_WITH_HELP,
          helpers: [],
        }),
        now: NOW,
      }),
    );
    const words = wordsOf(markup);

    expect(words).toContain('How it ended');
    expect(words).toContain("Solved with a founder's help");
    expect(words).toContain('Closed 18 Nov 2026');
    expect(words).toContain('Helped by Mei Tanaka');
    expect(words).toContain('What helped? Asked our champion to book 15 minutes with procurement.');
    expect(words).toContain('Shared with founders');
    expect(markup).not.toContain('<button');
    expect(words).not.toContain('Take down');
    expect(words).not.toContain('Still stuck');
  });

  it('never shows a conversation on a closed blocker, even when one is handed to it', () => {
    const markup = openPage(
      myBlocker({
        status: 'no_longer_priority',
        standing: null,
        outcome: {
          finalStatus: 'no_longer_priority',
          closedAt: new Date('2026-11-18T15:00:00.000Z'),
          helpedByName: null,
          whatHelped: null,
          isWhatHelpedShared: false,
          closedBy: 'founder',
        },
        helpers: [],
      }),
    );

    expect(markup).not.toContain(REPLIES_MARK);
    expect(wordsOf(markup)).toContain('No longer a priority');
    expect(markup).not.toContain('Helped by');
    expect(markup).not.toContain('What helped?');
  });

  it('says so plainly when Volta’s team closed the blocker, and only then (I5)', () => {
    const closedBlocker = (closedBy: BlockerOutcome['closedBy']): string =>
      wordsOf(
        openPage(
          myBlocker({
            status: 'solved',
            standing: null,
            outcome: { ...SOLVED_WITH_HELP, finalStatus: 'solved', helpedByName: null, closedBy },
            helpers: [],
          }),
        ),
      );

    expect(closedBlocker('staff')).toContain("Closed by Volta's team");
    expect(closedBlocker('founder')).not.toContain('Closed by Volta');
  });
});

describe('the Past blockers page', () => {
  const PAST: PastBlocker = {
    blockerId: BLOCKER_ID,
    headline: 'Enterprise buyer has gone quiet after a pilot',
    topic: SALES,
    outcome: SOLVED_WITH_HELP,
  };

  it('shows the headline and topic, the final status, the close date, who helped and what helped', () => {
    const words = wordsOf(render(createElement(PastBlockersPanel, { blockers: [PAST] })));

    expect(words).toContain('Past blockers');
    expect(words).toContain('Enterprise buyer has gone quiet after a pilot');
    expect(words).toContain('Sales › B2B and enterprise sales');
    expect(words).toContain("Solved with a founder's help");
    expect(words).toContain('Closed 18 Nov 2026');
    expect(words).toContain('Helped by Mei Tanaka');
    expect(words).toContain('Asked our champion to book 15 minutes with procurement.');
  });

  it('leaves out who helped and the line when the founder gave neither', () => {
    const quiet: PastBlocker = {
      ...PAST,
      outcome: {
        finalStatus: 'solved',
        closedAt: new Date('2026-11-18T15:00:00.000Z'),
        helpedByName: null,
        whatHelped: null,
        isWhatHelpedShared: false,
        closedBy: 'founder',
      },
    };

    const words = wordsOf(render(createElement(PastBlockersPanel, { blockers: [quiet] })));

    expect(words).toContain('Solved');
    expect(words).not.toContain('Helped by');
    expect(words).not.toContain('What helped?');
    expect(words).not.toContain('Shared with founders');
  });

  it('says that a "What helped?" line the founder kept was not shared', () => {
    const kept: PastBlocker = {
      ...PAST,
      outcome: { ...SOLVED_WITH_HELP, isWhatHelpedShared: false },
    };

    const words = wordsOf(render(createElement(PastBlockersPanel, { blockers: [kept] })));

    expect(words).toContain('Not shared');
    expect(words).not.toContain('Shared with founders');
  });

  it('opens no conversation: an entry is not a link and has no button', () => {
    const markup = render(createElement(PastBlockersPanel, { blockers: [PAST] }));

    expect(markup).not.toContain('/network/blockers/');
    expect(markup).not.toContain('/network/board/');
    expect(markup).not.toContain('<button');
  });

  it('says so when no blocker has ended yet', () => {
    const words = wordsOf(render(createElement(PastBlockersPanel, { blockers: [] })));

    expect(words).toContain('No past blockers yet');
  });

  it('says in its lead that blockers stay for 6 months after they close (B19)', () => {
    const withOne = wordsOf(render(createElement(PastBlockersPanel, { blockers: [PAST] })));
    const empty = wordsOf(render(createElement(PastBlockersPanel, { blockers: [] })));

    for (const words of [withOne, empty]) {
      expect(words).toContain(
        "How each of your company's blockers ended. They stay here for 6 months after they close.",
      );
    }
  });

  it('says on the list when Volta’s team closed a blocker, and only then (I5)', () => {
    const byStaff: PastBlocker = {
      ...PAST,
      outcome: {
        finalStatus: 'no_longer_priority',
        closedAt: new Date('2026-11-18T15:00:00.000Z'),
        helpedByName: null,
        whatHelped: null,
        isWhatHelpedShared: false,
        closedBy: 'staff',
      },
    };

    const staffWords = wordsOf(render(createElement(PastBlockersPanel, { blockers: [byStaff] })));
    const founderWords = wordsOf(render(createElement(PastBlockersPanel, { blockers: [PAST] })));

    expect(staffWords).toContain("Closed by Volta's team");
    expect(founderWords).not.toContain('Closed by Volta');
  });
});

describe('the add-a-blocker page', () => {
  it('shows one box with its hint, and a button that reads "Next", never "Submit"', () => {
    const markup = render(
      createElement(AddBlockerPanel, {
        view: { slots: { openCount: 1, maxOpen: 4, remaining: 3 } },
      }),
    );
    const words = wordsOf(markup);

    expect(words).toContain('Add a blocker');
    expect(words).toContain('Anything new?');
    expect(words).toContain("One problem per box. Say what you're stuck on and what would help.");
    expect(markup.match(/<textarea\b/g)).toHaveLength(1);
    expect(words).toContain('+ Add blocker (2)');
    expect(words).toContain('Next');
    expect(words).not.toContain('Submit');
  });

  it('shows the cap message in place of the box at 4 open blockers', () => {
    const markup = render(
      createElement(AddBlockerPanel, {
        view: { slots: { openCount: 4, maxOpen: 4, remaining: 0 } },
      }),
    );

    expect(wordsOf(markup)).toContain('You have 4 open blockers. Close one to add another.');
    expect(markup).not.toContain('<textarea');
    expect(wordsOf(markup)).not.toContain('Next');
  });
});

describe('the blocker section of the monthly form', () => {
  const VIEW: BlockersFormView = {
    updateMonth: '2026-11',
    openBlockers: [
      {
        blockerId: BLOCKER_ID,
        headline: 'Enterprise buyer has gone quiet after a pilot',
        topic: SALES,
        postedAt: new Date('2026-10-12T15:00:00.000Z'),
        needsStatusTap: true,
        helpers: [MEI],
      },
    ],
    slots: { openCount: 1, maxOpen: 4, remaining: 3 },
  };

  /**
   * The monthly form as a host lays it out: a question of its own, our blocker question, another
   * question of its own, then our "Next" where its Submit was.
   */
  function monthlyForm(view: BlockersFormView = VIEW): string {
    return render(
      // Called as a function: its `children` are required, and it is a Server Component that
      // only hands them on.
      BlockersFormSection({
        view,
        children: createElement(
          Fragment,
          null,
          createElement('input', { name: 'wins', defaultValue: 'Signed a pilot.' }),
          createElement(BlockerQuestion),
          createElement('input', { name: 'help', defaultValue: 'An intro to a buyer.' }),
          createElement(BlockersNextButton),
        ),
      }),
    );
  }

  it('renders the one form around the host’s layout, with the blocker question where the host put it', () => {
    const markup = monthlyForm();

    expect(markup.match(/<form\b/g)).toHaveLength(1);
    expect(markup.indexOf('name="wins"')).toBeGreaterThan(markup.indexOf('<form'));
    expect(markup.indexOf('name="wins"')).toBeLessThan(markup.indexOf('Still open from before'));
    expect(markup.indexOf('name="help"')).toBeGreaterThan(markup.indexOf('Anything new?'));
    expect(markup.indexOf('>Next<')).toBeGreaterThan(markup.indexOf('name="help"'));
  });

  it('refuses a blocker question placed outside the form section', () => {
    expect(() => render(createElement(BlockerQuestion))).toThrow(/inside BlockersFormSection/);
  });

  it('lists an open blocker with "(since Oct)" and the four status buttons, none selected', () => {
    const markup = monthlyForm();
    const words = wordsOf(markup);

    expect(words).toContain('What is the biggest thing standing in your way?');
    expect(words).toContain('Still open from before');
    expect(words).toContain('Enterprise buyer has gone quiet after a pilot (since Oct)');
    for (const label of STATUS_BUTTONS) expect(words).toContain(label);
    expect(markup).not.toContain('aria-checked="true"');
  });

  it('shows one box with the hint always visible, and how many more blockers are possible', () => {
    const markup = monthlyForm();
    const words = wordsOf(markup);

    expect(words).toContain('Anything new?');
    expect(words).toContain("One problem per box. Say what you're stuck on and what would help.");
    expect(markup).not.toContain('placeholder=');
    expect(markup.match(/<textarea\b/g)).toHaveLength(1);
    expect(words).toContain('+ Add blocker (2)');
  });

  it('reads "Next" on the form’s one button, even while no new blocker is typed', () => {
    const markup = monthlyForm();

    expect(markup.match(/type="submit"/g)).toHaveLength(1);
    expect(wordsOf(markup)).toContain('Next');
    expect(wordsOf(markup)).not.toContain('Submit');
  });

  it('shows the cap message in place of the box at 4 open blockers', () => {
    const markup = monthlyForm({ ...VIEW, slots: { openCount: 4, maxOpen: 4, remaining: 0 } });

    expect(wordsOf(markup)).toContain('You have 4 open blockers. Close one to add another.');
    expect(markup).not.toContain('<textarea');
  });

  it('gives none of its own controls a name, so nothing unfinished travels as a host answer', () => {
    const markup = monthlyForm();

    expect(markup.match(/\sname="[^"]*"/g)).toEqual([' name="wins"', ' name="help"']);
  });
});
