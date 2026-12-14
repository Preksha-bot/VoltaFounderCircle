/**
 * What `/staff/dashboard` shows, rendered on the server from made-up rows (F14; spec 01 L-1,
 * L-3; ASSUMPTIONS I1, I3, I6, D4 to D6; Laura 20 Nov, L2, L5; Laura's main list, 30 Nov): the
 * numbers, the search above the table, one table row per blocker, the topics waiting off the
 * main list, and for staff only the links to each blocker's page, the "New topics" and "Subtopic
 * pile" sections, the record of changes to topics and the pilot list with its search.
 *
 * The page is rendered once, as the server sends it: nothing is picked or typed here. What the
 * two searches show once something is, is tested on their rules (`src/features/staff/blocker-search.test.ts`,
 * `src/features/staff/blocker-categories.test.ts`, `src/features/staff/pilot-search.test.ts`).
 *
 * What the services return is tested against the database in `tests/integration/staff/`. Here
 * the Server Actions are replaced, so nothing but this feature's own components is rendered.
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import type { TopicGroup } from '@/features/topics';

import {
  daysAgo,
  MEI,
  PRIYA,
  ROWS_READ_AT,
  SAM,
  staffRow,
  staffView,
} from '../../../../integration/staff/staff-rows';

import { BLOCKER_CATEGORIES, countByCategory } from '@/features/staff/blocker-categories';
import { staffCopy } from '@/features/staff/copy';
import type { AddedTopicsReview, PilotMember, StaffDashboardView } from '@/features/staff/types';

import { StaffDashboard, type StaffOnlyParts } from '@/features/staff/components/StaffDashboard';

vi.mock('@/features/staff/actions', () => ({
  setPilotMembershipAction: vi.fn(),
  listAddedTopicAction: vi.fn(),
  renameAddedTopicAction: vi.fn(),
  mergeAddedTopicAction: vi.fn(),
}));

const OPEN_WITH_HELP = staffRow({
  blockerId: 'open-with-help',
  headline: 'Pilot customer will not sign',
  asker: MEI,
  sharingChoice: 'with_name',
  postedAt: daysAgo(33),
  daysOpen: 33,
  isOpenTooLong: true,
  asksSentCount: 3,
  help: [
    { kind: 'reply', helper: SAM, sentAt: daysAgo(30), helpedAt: daysAgo(29), talkMoreAt: null },
    {
      kind: 'call_offer',
      helper: PRIYA,
      sentAt: daysAgo(28),
      bookingTappedAt: daysAgo(27),
      didTalkAnswer: 'yes_it_helped',
    },
  ],
  firstHelpAt: daysAgo(30),
});

const CLOSED = staffRow({
  blockerId: 'closed',
  headline: 'Grant deadline in two weeks',
  asker: SAM,
  sharingChoice: 'volta_only',
  status: 'solved_with_help',
  postedAt: daysAgo(20),
  closedAt: daysAgo(8),
  daysOpen: 12,
  outcome: {
    finalStatus: 'solved_with_help',
    closedAt: daysAgo(8),
    helpedByName: 'Priya Raman',
    whatHelped: 'A template from another founder.',
    isWhatHelpedShared: true,
    closedBy: 'founder',
  },
});

const VIEW: StaffDashboardView = {
  ...staffView([OPEN_WITH_HELP, CLOSED]),
  totals: {
    openBlockers: 1,
    openSharedBlockers: 1,
    openTooLong: 1,
    openWithoutHelp: 0,
    closedBlockers: 1,
    closedWithFoundersHelp: 1,
    repliesSent: 1,
    callOffersSent: 1,
    sharedAnswers: 1,
  },
  addedTopics: [
    {
      topic: { id: 'us-expansion', broadName: 'Sales', specificName: 'Selling into the US' },
      addedOn: '2026-11-18',
    },
  ],
};

const MEI_ON_THE_PILOT: PilotMember = { founder: MEI, addedAt: daysAgo(40) };

const NOTHING_TO_REVIEW: AddedTopicsReview = { newTopics: [], subtopicPile: [], changes: [] };

const US_EXPANSION = {
  id: 'us-expansion',
  broadName: 'Sales',
  specificName: 'Selling into the US',
};

/**
 * A new topic that has no blocker under it, a subtopic of the pile that came from a blocker, an
 * addition to the main list, one rename and one merge.
 */
const REVIEW: AddedTopicsReview = {
  newTopics: [
    {
      topic: { id: 'seeded-topic', broadName: 'Operations', specificName: 'Cold-chain logistics' },
      addedOn: '2026-11-10',
      cameFrom: null,
      blockerCount: 0,
    },
  ],
  subtopicPile: [
    {
      broadName: 'Sales',
      subtopics: [
        {
          topic: US_EXPANSION,
          addedOn: '2026-11-18',
          cameFrom: {
            blockerId: 'source-blocker',
            headline: 'No US distributor will take our calls',
            asker: PRIYA,
            sharingChoice: 'without_name',
            postedAt: daysAgo(2),
          },
          blockerCount: 2,
        },
      ],
    },
  ],
  changes: [
    {
      kind: 'listed',
      topicId: 'pilot-to-paid',
      topic: { broadName: 'Sales', specificName: 'Pilot to paid' },
      changedByName: 'Laura Okafor',
      changedAt: daysAgo(0),
    },
    {
      kind: 'renamed',
      topicId: 'us-expansion',
      from: { broadName: 'Sales', specificName: 'US sales' },
      to: { broadName: 'Sales', specificName: 'Selling into the US' },
      changedByName: 'Laura Okafor',
      changedAt: daysAgo(1),
    },
    {
      kind: 'merged',
      topicId: 'us-channel',
      from: { broadName: 'Sales', specificName: 'US channel partners' },
      intoTopicId: 'us-expansion',
      into: { broadName: 'Sales', specificName: 'US sales' },
      changedByName: 'A member of staff no longer in the Founder OS',
      changedAt: daysAgo(3),
    },
  ],
};

function topic(id: string, broadName: string, specificName: string): TopicGroup['topics'][number] {
  return {
    id,
    broadName,
    specificName,
    example: null,
    isActive: true,
    isCatchAll: false,
    isListed: true,
    origin: 'starting_list',
    addedOn: '2026-11-01',
  };
}

/**
 * The list a topic can be merged into: the main list (30 Nov), an added subtopic staff put on it
 * included. A waiting row is never on it.
 */
const MERGE_TARGETS: readonly TopicGroup[] = [
  {
    broadName: 'Sales',
    isCatchAll: false,
    topics: [
      topic('first-customer', 'Sales', 'First paying customer'),
      { ...topic('pilot-to-paid', 'Sales', 'Pilot to paid'), origin: 'added' },
    ],
  },
  {
    broadName: 'Talent and team',
    isCatchAll: false,
    topics: [topic('hiring', 'Talent and team', 'Hiring')],
  },
];

/** What staff get on top of the dashboard, with nothing to review unless a test says so. */
function staffParts(
  pilotMembers: readonly PilotMember[],
  topicsReview: AddedTopicsReview = NOTHING_TO_REVIEW,
): StaffOnlyParts {
  return { pilotMembers, topicsReview, mergeTargets: MERGE_TARGETS };
}

/** The dashboard's markup with the quotes and apostrophes React escapes turned back into text. */
function render(view: StaffDashboardView, staffOnly: StaffOnlyParts | null): string {
  return renderToStaticMarkup(createElement(StaffDashboard, { view, staffOnly }))
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
}

/** The markup of the page from the heading `from` to the heading `to` (both `<h2>`). */
function between(markup: string, from: string, to: string): string {
  const start = markup.indexOf(`>${from}</h2>`);
  const end = markup.indexOf(`>${to}</h2>`);
  if (start === -1 || end === -1) throw new Error(`The page has no "${from}" section.`);
  return markup.slice(start, end);
}

/** The markup of the "New topics" section: from its heading to the pile's. */
function newTopicsSectionOf(markup: string): string {
  return between(markup, 'New topics', 'Subtopic pile');
}

/** The markup of the "Subtopic pile" section: from its heading to the record of changes. */
function pileSectionOf(markup: string): string {
  return between(markup, 'Subtopic pile', 'Changes to topics');
}

/** The markup of the record of changes: from its heading to the pilot list's. */
function changesSectionOf(markup: string): string {
  return between(markup, 'Changes to topics', 'Pilot list');
}

/** The markup of each `<form>` of the page whose accessible name starts with `name`. */
function formNamed(markup: string, name: string): string {
  const form = (markup.match(/<form.*?<\/form>/gs) ?? []).find((candidate) =>
    candidate.startsWith(`<form aria-label="${name}`),
  );
  if (form === undefined) throw new Error(`No form is named "${name}".`);
  return form;
}

/** The markup of the table row whose header cell holds `headline`. */
function rowOf(markup: string, headline: string): string {
  const row = (markup.match(/<tr>.*?<\/tr>/gs) ?? []).find((candidate) =>
    candidate.includes(headline),
  );
  if (row === undefined) throw new Error(`No table row shows "${headline}".`);
  return row;
}

/** The markup of the "Every blocker" section: from its heading to the next `<h2>`. */
function blockersSectionOf(markup: string): string {
  const start = markup.indexOf('>Every blocker</h2>');
  if (start === -1) throw new Error('The page has no "Every blocker" section.');
  const end = markup.indexOf('<h2', start);
  return end === -1 ? markup.slice(start) : markup.slice(start, end);
}

/** The markup of the pilot list's section: from its heading to the end of the page. */
function pilotSectionOf(markup: string): string {
  const start = markup.indexOf('>Pilot list</h2>');
  if (start === -1) throw new Error('The page has no "Pilot list" section.');
  return markup.slice(start);
}

/** A text as a regular expression reads it literally. */
function literal(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The number on the tile named `label`, as text. */
function tileNumber(markup: string, label: string): string | undefined {
  return new RegExp(`>${literal(label)}</p><p[^>]*>(\\d+)</p>`).exec(markup)?.[1];
}

/** The words of the "Show" list's choice whose value is `category`. */
function showChoice(markup: string, category: string): string | undefined {
  return new RegExp(`<option value="${category}"[^>]*>([^<]*)</option>`).exec(markup)?.[1];
}

/** Every `<button>` of the markup, as its own tag text. */
function buttonLabels(markup: string): string[] {
  return [...markup.matchAll(/<button[^>]*aria-label="([^"]+)"/g)].map((match) => match[1] ?? '');
}

describe('the staff dashboard (I1)', () => {
  it('has one title and says when it was read', () => {
    const markup = render(VIEW, null);

    expect(markup.match(/<h1/g)).toHaveLength(1);
    expect(markup).toMatch(/<h1[^>]*>Blockers and outcomes<\/h1>/);
    expect(markup).toContain('as of 20 Nov 2026');
    expect(VIEW.asOf).toEqual(ROWS_READ_AT);
  });

  it('shows the numbers: open, how closed blockers ended, the help, and how long it took', () => {
    const markup = render(VIEW, null);

    expect(markup).toContain('1 shared with founders, 0 Only Volta');
    expect(markup).toContain('Open 30 days or more');
    expect(markup).toContain('on 1 blocker');
    expect(markup).toContain("Yes, it helped: 1 · Yes: 0 · Not yet: 0 · It didn't happen: 0");
    expect(markup).toContain('Median days to the first reply or call offer');
    expect(markup).toContain('Median days to close');
  });

  it('says "None yet" in place of a median when there is nothing to take one of', () => {
    const markup = render(staffView([staffRow()]), null);

    expect(markup.match(/None yet/g)).toHaveLength(2);
  });

  it('lists one row per blocker, in the order the view gives them', () => {
    const markup = render(VIEW, null);

    expect(markup.match(/<th scope="row"/g)).toHaveLength(2);
    expect(markup.indexOf(OPEN_WITH_HELP.headline)).toBeLessThan(markup.indexOf(CLOSED.headline));
  });

  it('says on an open row who asked, the topic, who sees it, how long, and who helped', () => {
    const row = rowOf(render(VIEW, null), OPEN_WITH_HELP.headline);

    expect(row).toContain('Mei Tanaka, Brightwater AI');
    expect(row).toContain('First paying customer');
    expect(row).toContain('Founders, with name and company');
    expect(row).toContain('Open');
    expect(row).toContain('30 days or more');
    expect(row).toMatch(/>33<\/td>/);
    expect(row).toMatch(/>3<\/td>/);
    expect(row).toContain('Reply from Sam Oduya (Tidewrack Labs), ');
    expect(row).toContain('This helped');
    expect(row).toContain('Call offer from Priya Raman (Kelpline Systems), ');
    expect(row).toContain('Tapped to book');
    expect(row).toContain('Did you talk? Yes, it helped');
    expect(row).toContain('First after 3 days');
    expect(row).toContain('Still open');
  });

  it('says on a closed row how it ended, who was named as helping and what helped', () => {
    const row = rowOf(render(VIEW, null), CLOSED.headline);

    expect(row).toContain('Only Volta');
    expect(row).toContain("Solved with a founder's help");
    expect(row).toContain('Helped by Priya Raman');
    expect(row).toContain('A template from another founder.');
    expect(row).toContain('Shared with founders');
    expect(row).toContain('None');
  });

  it('says so when no blocker has been posted and no topic waits', () => {
    const markup = render(staffView([]), null);

    expect(markup).toContain('No blocker has been posted yet.');
    expect(markup).toContain('No topic is waiting.');
  });

  it('lists a topic waiting off the main list for a coach, with the day it was added (30 Nov)', () => {
    const markup = render(VIEW, null);

    expect(markup).toMatch(/<h2[^>]*>Topics waiting for the list<\/h2>/);
    expect(markup).toContain('Selling into the US');
    expect(markup).toContain('Waiting since 18 Nov 2026');
  });

  it('is read-only for a coach: no pilot list, no form and no button on the page (L-3, I3)', () => {
    const markup = render(VIEW, null);

    expect(markup).not.toContain('Pilot list');
    expect(markup).not.toContain('New topics');
    expect(markup).not.toContain('Subtopic pile');
    expect(markup).not.toContain('Add to the list');
    expect(markup).not.toContain('<button');
    expect(markup).not.toContain('<form');
    // I6: the search above the table is a coach's too, and it is all a coach can operate.
    expect(markup.match(/<input/g)).toHaveLength(1);
    expect(markup).toMatch(/<input[^>]*type="search"/);
    expect(markup.match(/<select/g)).toHaveLength(1);
  });

  it('gives a coach no link to a blocker\u2019s page (L2)', () => {
    const markup = render(VIEW, null);

    expect(markup).not.toContain('/staff/blockers/');
    expect(markup).not.toContain('<a ');
  });

  it('links each headline to the blocker\u2019s own page for staff (L2)', () => {
    const markup = render(VIEW, staffParts([]));

    expect(markup).toContain(
      `<a href="/staff/blockers/open-with-help">${OPEN_WITH_HELP.headline}</a>`,
    );
    expect(markup).toContain(`<a href="/staff/blockers/closed">${CLOSED.headline}</a>`);
  });
});

describe('the search above the table of blockers (I6)', () => {
  /** One blocker of every kind the numbers tell apart, and two that are open with no help. */
  const MIXED = staffView([
    staffRow({ headline: 'Open and shared, nobody has answered' }),
    staffRow({ headline: 'Open and shared, nobody has answered either' }),
    staffRow({ headline: 'Open for a long time', daysOpen: 41, isOpenTooLong: true }),
    staffRow({ headline: 'Kept with Volta', sharingChoice: 'volta_only' }),
    staffRow({ headline: 'Solved alone', status: 'solved', closedAt: daysAgo(2) }),
    staffRow({ headline: 'Solved with help', status: 'solved_with_help', closedAt: daysAgo(2) }),
    staffRow({ headline: 'Dropped', status: 'no_longer_priority', closedAt: daysAgo(2) }),
  ]);

  it('has a "Show" list and a "Search blockers" box, each with a label, and no form', () => {
    const section = blockersSectionOf(render(MIXED, null));

    expect(section).toMatch(/<div role="search" aria-label="Every blocker">/);
    expect(section).toMatch(/<label for="([^"]+)"[^>]*>Show<\/label>.*<select[^>]*id="\1"/s);
    expect(section).toMatch(
      /<label for="([^"]+)"[^>]*>Search blockers<\/label>.*<input[^>]*id="\1"/s,
    );
    expect(section).toMatch(/<input[^>]*type="search"/);
    expect(section).not.toContain('<form');
  });

  it('offers "All blockers", then one choice per tile that counts blockers, in the tiles’ order', () => {
    const section = blockersSectionOf(render(MIXED, null));

    expect([...section.matchAll(/<option value="([^"]*)"/g)].map((match) => match[1])).toEqual([
      'all',
      'open',
      'open_too_long',
      'open_without_help',
      'closed',
      'solved',
      'solved_with_help',
      'no_longer_priority',
    ]);
    expect(showChoice(section, 'all')).toBe('All blockers (7)');
    expect(section).toContain('<option value="all" selected="">');
  });

  it('names each choice as its tile is named and gives it the tile’s number', () => {
    const markup = render(MIXED, null);
    const section = blockersSectionOf(markup);
    const expected = countByCategory(MIXED.blockers);

    for (const category of BLOCKER_CATEGORIES.filter((each) => each !== 'all')) {
      const label = staffCopy.categoryLabels[category];
      const onTile = tileNumber(markup, label);

      expect(onTile).toBe(String(expected[category]));
      expect(showChoice(section, category)).toBe(`${label} (${onTile})`);
    }
    expect(expected).toMatchObject({ open: 4, open_too_long: 1, open_without_help: 3, closed: 3 });
  });

  it('gives no choice to the tiles that count replies, call offers or answers', () => {
    const section = blockersSectionOf(render(VIEW, null));

    expect(section.match(/<option/g)).toHaveLength(8);
    expect(section).not.toMatch(/<option[^>]*>Replies sent/);
    expect(section).not.toMatch(/<option[^>]*>Call offers sent/);
  });

  it('says how many blockers there are, in a line a screen reader is told of', () => {
    const section = blockersSectionOf(render(MIXED, null));

    expect(section).toMatch(/<div role="status"><p[^>]*>7 blockers<\/p><\/div>/);
    expect(blockersSectionOf(render(staffView([staffRow()]), null))).toContain('>1 blocker</p>');
  });

  it('opens on every blocker, with no "Clear search" button', () => {
    const section = blockersSectionOf(render(MIXED, null));

    expect(section.match(/<th scope="row"/g)).toHaveLength(7);
    expect(section).not.toContain('Clear search');
    expect(section).not.toContain('No blockers match');
  });

  it('is the same for staff, whose rows keep their links (L2)', () => {
    const section = blockersSectionOf(render(VIEW, staffParts([])));

    expect(section).toContain('>Show</label>');
    expect(section).toContain('>Search blockers</label>');
    expect(section).toContain('<a href="/staff/blockers/open-with-help">');
  });

  it('is left out while no blocker has been posted', () => {
    const section = blockersSectionOf(render(staffView([]), null));

    expect(section).toContain('No blocker has been posted yet.');
    expect(section).not.toContain('<select');
    expect(section).not.toContain('<input');
    expect(section).not.toContain('role="status"');
  });
});

describe('the "New topics" and "Subtopic pile" sections, for staff (D5, D6; L5; 30 Nov)', () => {
  it('replace the read-only list a coach is shown', () => {
    const markup = render(VIEW, staffParts([], REVIEW));

    expect(markup).toMatch(/<h2[^>]*>New topics<\/h2>/);
    expect(markup).toMatch(/<h2[^>]*>Subtopic pile<\/h2>/);
    expect(markup).not.toContain('Topics waiting for the list');
  });

  it('lists a new topic with the day it was added and how many blockers use it', () => {
    const section = newTopicsSectionOf(render(VIEW, staffParts([], REVIEW)));

    expect(section).toContain('Cold-chain logistics');
    expect(section).toContain('Waiting since 10 Nov 2026');
    expect(section).toContain('0 blockers under it');
    expect(section).not.toContain('Selling into the US');
  });

  it('puts a waiting subtopic of a main-list topic in the pile, under that topic', () => {
    const section = pileSectionOf(render(VIEW, staffParts([], REVIEW)));

    expect(section).toContain(
      'Subtopics founders and the AI added under the topics of the main list',
    );
    expect(section).toMatch(/<h3[^>]*>Sales<\/h3>/);
    expect(section).toContain('Selling into the US');
    expect(section).toContain('Waiting since 18 Nov 2026');
    expect(section).toContain('2 blockers under it');
    expect(section).not.toContain('Cold-chain logistics');
  });

  it('shows the blocker a subtopic came from by its headline, linked to its page, and not who posted it', () => {
    const section = pileSectionOf(render(VIEW, staffParts([], REVIEW)));

    expect(section).toContain(
      '<a href="/staff/blockers/source-blocker">No US distributor will take our calls</a>',
    );
    expect(section).not.toContain(PRIYA.fullName);
    expect(section).not.toContain(PRIYA.companyName);
  });

  it('says so when no blocker sits under a new topic', () => {
    const section = newTopicsSectionOf(render(VIEW, staffParts([], REVIEW)));

    expect(section).toContain('No blocker sits under this topic.');
    expect(section).toContain('may be a blocker that arrived with the merge');
  });

  it('gives every waiting row an "Add to the list" button that names it', () => {
    const markup = render(VIEW, staffParts([], REVIEW));

    expect(buttonLabels(markup).filter((label) => label.startsWith('Add to the list'))).toEqual([
      'Add to the list: Operations › Cold-chain logistics',
      'Add to the list: Sales › Selling into the US',
    ]);
    expect(markup.match(/>Add to the list<\/button>/g)).toHaveLength(2);
  });

  it('has a rename form per row holding both of its names', () => {
    const form = formNamed(
      render(VIEW, staffParts([], REVIEW)),
      'Rename Sales › Selling into the US',
    );

    expect(form).toMatch(/<input[^>]*name="broadName"[^>]*value="Sales"/);
    expect(form).toMatch(/<input[^>]*name="specificName"[^>]*value="Selling into the US"/);
    expect(form).toMatch(/<button[^>]*type="submit"[^>]*>Rename<\/button>/);
  });

  it('has a merge form per row that offers the main list and says how many blockers move', () => {
    const form = formNamed(
      render(VIEW, staffParts([], REVIEW)),
      'Merge Sales › Selling into the US into another topic',
    );

    expect(form).toContain('<option value="" selected="">Pick a topic</option>');
    expect(form).toContain('<optgroup label="Sales"><option value="first-customer">');
    expect(form).toContain('<option value="pilot-to-paid">Pilot to paid</option>');
    expect(form).toContain('<optgroup label="Talent and team"><option value="hiring">');
    expect(form).not.toContain('value="us-expansion"');
    expect(form).not.toContain('value="seeded-topic"');
    expect(form).toContain('Merging moves every blocker under this topic (2 now)');
    expect(form).toContain('It cannot be undone here.');
    expect(form).toMatch(/<button[^>]*type="submit"[^>]*>Merge<\/button>/);
  });

  it('says what a merge moves in words that read right for no blocker, one and several', () => {
    const markup = render(VIEW, staffParts([], REVIEW));
    const withNoBlocker = formNamed(
      markup,
      'Merge Operations › Cold-chain logistics into another topic',
    );

    expect(withNoBlocker).toContain('Merging moves every blocker under this topic (0 now)');
    for (const count of [0, 1, 2]) {
      expect(staffCopy.newTopics.mergeMoves(count)).toBe(
        `Merging moves every blocker under this topic (${count} now), with the answers shared under it and the list of founders who have been through it, to the topic you pick. It cannot be undone here.`,
      );
    }
    // Plain words: the code's name for "who has been through it" is not on the screen.
    expect(markup).not.toContain('been-there');
  });

  it('names a typed topic that is its own subtopic once (30 Nov)', () => {
    const typed = {
      topic: {
        id: 'hospital-procurement',
        broadName: 'Hospital procurement',
        specificName: 'Hospital procurement',
      },
      addedOn: '2026-11-19',
      cameFrom: null,
      blockerCount: 1,
    };
    const markup = render(VIEW, staffParts([], { ...NOTHING_TO_REVIEW, newTopics: [typed] }));

    expect(buttonLabels(markup)).toContain('Add to the list: Hospital procurement');
    expect(formNamed(markup, 'Rename Hospital procurement')).toContain('Hospital procurement');
  });

  it('lists the changes made, additions to the list included, with who made each and when', () => {
    const section = changesSectionOf(render(VIEW, staffParts([], REVIEW)));

    expect(section).toContain('Added Sales › Pilot to paid to the list');
    expect(section).toContain('Laura Okafor, 20 Nov 2026');
    expect(section).toContain('Renamed Sales › US sales to Sales › Selling into the US');
    expect(section).toContain('Laura Okafor, 19 Nov 2026');
    expect(section).toContain('Merged Sales › US channel partners into Sales › US sales');
    expect(section).toContain('A member of staff no longer in the Founder OS, 17 Nov 2026');
  });

  it('says so when nothing waits and nothing was changed', () => {
    const markup = render(VIEW, staffParts([]));

    expect(newTopicsSectionOf(markup)).toContain('No new topic is waiting.');
    expect(pileSectionOf(markup)).toContain('No subtopic is waiting.');
    expect(changesSectionOf(markup)).toContain(
      'No topic has been added to the list, renamed or merged yet.',
    );
    expect(between(markup, 'New topics', 'Pilot list')).not.toContain('<form');
    expect(between(markup, 'New topics', 'Pilot list')).not.toContain('<button');
  });
});

describe('the pilot list on the dashboard, for staff (I3)', () => {
  it('lists who is on it, each with a "Remove" button that names the founder', () => {
    const markup = render(VIEW, staffParts([MEI_ON_THE_PILOT]));

    expect(markup).toMatch(/<h2[^>]*>Pilot list<\/h2>/);
    expect(markup).toContain('Brightwater AI · On since ');
    expect(buttonLabels(markup)).toContain('Remove Mei Tanaka from the pilot list');
  });

  it('offers to put on the list the founders the page names who are not on it', () => {
    const markup = render(VIEW, staffParts([MEI_ON_THE_PILOT]));

    expect(buttonLabels(markup)).toEqual([
      'Remove Mei Tanaka from the pilot list',
      'Put Priya Raman on the pilot list',
      'Put Sam Oduya on the pilot list',
    ]);
  });

  it('says so when nobody is on the list', () => {
    const markup = render(staffView([]), staffParts([]));

    expect(markup).toContain('No founder is on the pilot list.');
    expect(buttonLabels(markup)).toEqual([]);
  });

  it('has no control on the page but the two searches and the pilot list’s buttons while no topic was added', () => {
    const markup = render(VIEW, staffParts([MEI_ON_THE_PILOT]));

    expect(markup.match(/<button/g)).toHaveLength(3);
    expect(markup).not.toContain('<form');
    expect(markup.match(/<input/g)).toHaveLength(2);
    expect(markup.match(/<input[^>]*type="search"/g)).toHaveLength(2);
    expect(markup.match(/<select/g)).toHaveLength(1);
  });

  it('has one search box above both lists, with a label, and says how many founders they hold (I6)', () => {
    const section = pilotSectionOf(render(VIEW, staffParts([MEI_ON_THE_PILOT])));

    expect(section).toMatch(/<div role="search" aria-label="Pilot list">/);
    expect(section).toMatch(
      /<label for="([^"]+)"[^>]*>Search founders and companies<\/label>.*<input[^>]*id="\1"/s,
    );
    expect(section.match(/<input/g)).toHaveLength(1);
    expect(section.indexOf('Search founders and companies')).toBeLessThan(
      section.indexOf('Remove Mei Tanaka from the pilot list'),
    );
    expect(section.indexOf('Search founders and companies')).toBeLessThan(
      section.indexOf('>Not on the list</h3>'),
    );
    expect(section).toMatch(/<div role="status"><p[^>]*>3 founders<\/p><\/div>/);
  });

  it('opens on every founder of both lists, with no "Clear search" button (I6)', () => {
    const section = pilotSectionOf(render(VIEW, staffParts([MEI_ON_THE_PILOT])));

    expect(section).not.toContain('Clear search');
    expect(section).not.toContain('No founder matches');
    expect(section).not.toContain('No founder on the pilot list matches.');
  });

  it('has no search box while the page names no founder (I6)', () => {
    const section = pilotSectionOf(render(staffView([]), staffParts([])));

    expect(section).not.toContain('<input');
    expect(section).not.toContain('role="status"');
  });
});
