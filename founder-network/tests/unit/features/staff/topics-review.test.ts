/**
 * The "New topics" and "Subtopic pile" sections, put together from made-up facts (F14;
 * ASSUMPTIONS D4 to D6; Laura 20 Nov, L5; Laura's main list, 30 Nov).
 */

import { describe, expect, it } from 'vitest';

import type { Topic, TopicGroup } from '@/features/topics';

import { daysAgo, MEI } from '../../../integration/staff/staff-rows';

import { createNameBook } from '@/features/staff/dashboard-view';
import type { AddedTopicFact, TopicChangeFact } from '@/features/staff/repository';
import {
  buildAddedTopicsReview,
  sourceBlockersOf,
  type TopicsReviewNames,
} from '@/features/staff/topics-review';

const MEI_COMPANY_ID = 'company-brightwater';
const LAURA_ID = 'staff-laura';

const NAMES: TopicsReviewNames = {
  book: createNameBook({
    founders: [{ personId: MEI.personId, companyId: MEI_COMPANY_ID, fullName: MEI.fullName }],
    companies: [{ companyId: MEI_COMPANY_ID, name: MEI.companyName }],
    unknownFounder: 'A founder no longer in the Founder OS',
    unknownCompany: 'Unknown company',
  }),
  staffPeople: [{ personId: LAURA_ID, fullName: 'Laura Okafor' }],
  unknownStaffMember: 'A member of staff no longer in the Founder OS',
};

function listedTopic(id: string, broadName: string, specificName: string): Topic {
  return {
    id,
    broadName,
    specificName,
    example: null,
    isActive: true,
    isCatchAll: false,
    isListed: true,
    origin: 'starting_list',
    addedOn: '2026-09-01',
  };
}

/** The main list as the topics feature groups it: Sales, Talent and team, "Something else". */
const MAIN_LIST: readonly TopicGroup[] = [
  {
    broadName: 'Sales',
    isCatchAll: false,
    topics: [listedTopic('first-customer', 'Sales', 'First paying customer')],
  },
  {
    broadName: 'Talent and team',
    isCatchAll: false,
    topics: [listedTopic('hiring', 'Talent and team', 'Hiring')],
  },
  {
    broadName: 'Something else',
    isCatchAll: true,
    topics: [{ ...listedTopic('other', 'Something else', 'Something else'), isCatchAll: true }],
  },
];

/** A waiting row: by default a subtopic under Sales, with no blocker. */
function waiting(
  id: string,
  broadName: string,
  specificName: string,
  overrides: Partial<AddedTopicFact> = {},
): AddedTopicFact {
  return {
    topic: { id, broadName, specificName },
    addedOn: '2026-11-18',
    cameFrom: null,
    blockerCount: 1,
    ...overrides,
  };
}

const WITH_A_BLOCKER: AddedTopicFact = waiting('hardware-safety', 'Hardware', 'Safety marks', {
  cameFrom: {
    blockerId: 'source-blocker',
    headline: 'No lab will test our charger',
    founderId: MEI.personId,
    companyId: MEI_COMPANY_ID,
    sharingChoice: 'volta_only',
    postedAt: daysAgo(2),
  },
  blockerCount: 3,
});

const RENAME: TopicChangeFact = {
  kind: 'renamed',
  topicId: 'us-expansion',
  from: { broadName: 'Sales', specificName: 'US sales' },
  to: { broadName: 'Sales', specificName: 'Selling into the US' },
  changedByPersonId: LAURA_ID,
  changedAt: daysAgo(1),
};

const MERGE: TopicChangeFact = {
  kind: 'merged',
  topicId: 'us-channel',
  from: { broadName: 'Sales', specificName: 'US channel partners' },
  intoTopicId: 'us-expansion',
  into: { broadName: 'Sales', specificName: 'US sales' },
  changedByPersonId: 'staff-who-left',
  changedAt: daysAgo(3),
};

const LISTED: TopicChangeFact = {
  kind: 'listed',
  topicId: 'hardware-tooling',
  topic: { broadName: 'Hardware', specificName: 'Tooling' },
  changedByPersonId: LAURA_ID,
  changedAt: daysAgo(0),
};

describe('sourceBlockersOf', () => {
  it('lists the blockers the topics came from and skips a topic that has none', () => {
    const withNone = waiting('pilot-to-paid', 'Sales', 'Pilot to paid');

    expect(sourceBlockersOf([WITH_A_BLOCKER, withNone])).toEqual([WITH_A_BLOCKER.cameFrom]);
  });
});

describe('buildAddedTopicsReview: new topics and the pile (30 Nov)', () => {
  it('splits waiting rows into new topics and the subtopic pile by whether their topic is on the main list', () => {
    const review = buildAddedTopicsReview(
      [
        waiting('hardware-safety', 'Hardware', 'Safety marks'),
        waiting('pilot-to-paid', 'Sales', 'Pilot to paid'),
        waiting('payroll-abroad', 'Talent and team', 'Payroll abroad'),
      ],
      MAIN_LIST,
      [],
      NAMES,
    );

    expect(review.newTopics.map((entry) => entry.topic.id)).toEqual(['hardware-safety']);
    expect(review.subtopicPile.map((group) => group.broadName)).toEqual([
      'Sales',
      'Talent and team',
    ]);
    expect(review.subtopicPile[0]?.subtopics.map((entry) => entry.topic.id)).toEqual([
      'pilot-to-paid',
    ]);
  });

  it('compares a waiting row’s topic with the main list ignoring capitals and spacing, and names the group as the list spells it', () => {
    const review = buildAddedTopicsReview(
      [waiting('pilot-to-paid', '  SALES ', 'Pilot to paid')],
      MAIN_LIST,
      [],
      NAMES,
    );

    expect(review.newTopics).toEqual([]);
    expect(review.subtopicPile.map((group) => group.broadName)).toEqual(['Sales']);
  });

  it('counts a topic typed under "Something else" as new: the catch-all is not a topic of the list', () => {
    const review = buildAddedTopicsReview(
      [waiting('typed-under-catch-all', 'Something else', 'Grain storage')],
      MAIN_LIST,
      [],
      NAMES,
    );

    expect(review.newTopics.map((entry) => entry.topic.id)).toEqual(['typed-under-catch-all']);
    expect(review.subtopicPile).toEqual([]);
  });

  it('keeps new topics oldest first, in the order the facts came in', () => {
    const review = buildAddedTopicsReview(
      [
        waiting('older', 'Hardware', 'Safety marks', { addedOn: '2026-11-10' }),
        waiting('newer', 'Regulation', 'Food labels', { addedOn: '2026-11-18' }),
      ],
      MAIN_LIST,
      [],
      NAMES,
    );

    expect(review.newTopics.map((entry) => entry.topic.id)).toEqual(['older', 'newer']);
  });

  it('puts the most used subtopics of a topic first, then the oldest first', () => {
    const review = buildAddedTopicsReview(
      [
        waiting('oldest-once', 'Sales', 'Trade shows', { blockerCount: 1 }),
        waiting('used-thrice', 'Sales', 'Pilot to paid', { blockerCount: 3 }),
        waiting('newest-once', 'Sales', 'Reseller margins', { blockerCount: 1 }),
      ],
      MAIN_LIST,
      [],
      NAMES,
    );

    expect(review.subtopicPile[0]?.subtopics.map((entry) => entry.topic.id)).toEqual([
      'used-thrice',
      'oldest-once',
      'newest-once',
    ]);
  });

  it('orders the pile’s topics as the main list orders them, whatever order the rows came in', () => {
    const review = buildAddedTopicsReview(
      [
        waiting('payroll-abroad', 'Talent and team', 'Payroll abroad'),
        waiting('pilot-to-paid', 'Sales', 'Pilot to paid'),
      ],
      MAIN_LIST,
      [],
      NAMES,
    );

    expect(review.subtopicPile.map((group) => group.broadName)).toEqual([
      'Sales',
      'Talent and team',
    ]);
  });

  it('names the founder who posted the blocker a row came from, with the blocker’s company', () => {
    const review = buildAddedTopicsReview([WITH_A_BLOCKER], MAIN_LIST, [], NAMES);

    expect(review.newTopics).toEqual([
      {
        topic: WITH_A_BLOCKER.topic,
        addedOn: '2026-11-18',
        cameFrom: {
          blockerId: 'source-blocker',
          headline: 'No lab will test our charger',
          asker: MEI,
          sharingChoice: 'volta_only',
          postedAt: daysAgo(2),
        },
        blockerCount: 3,
      },
    ]);
  });

  it('keeps a row with no blocker under it, as having come from none', () => {
    const review = buildAddedTopicsReview(
      [waiting('seeded', 'Operations', 'Cold-chain logistics', { blockerCount: 0 })],
      MAIN_LIST,
      [],
      NAMES,
    );

    expect(review.newTopics).toEqual([
      {
        topic: { id: 'seeded', broadName: 'Operations', specificName: 'Cold-chain logistics' },
        addedOn: '2026-11-18',
        cameFrom: null,
        blockerCount: 0,
      },
    ]);
  });

  it('shows nothing when nothing waits', () => {
    const review = buildAddedTopicsReview([], MAIN_LIST, [], NAMES);

    expect(review).toEqual({ newTopics: [], subtopicPile: [], changes: [] });
  });
});

describe('buildAddedTopicsReview: the record of changes', () => {
  it('keeps the changes in the order the facts came in', () => {
    const review = buildAddedTopicsReview([], MAIN_LIST, [LISTED, RENAME, MERGE], NAMES);

    expect(review.changes.map((change) => change.kind)).toEqual(['listed', 'renamed', 'merged']);
  });

  it('names who added a topic to the main list, with its names then', () => {
    const review = buildAddedTopicsReview([], MAIN_LIST, [LISTED], NAMES);

    expect(review.changes).toEqual([
      {
        kind: 'listed',
        topicId: 'hardware-tooling',
        topic: { broadName: 'Hardware', specificName: 'Tooling' },
        changedByName: 'Laura Okafor',
        changedAt: daysAgo(0),
      },
    ]);
  });

  it('names who renamed a topic, with the names before and after', () => {
    const review = buildAddedTopicsReview([], MAIN_LIST, [RENAME], NAMES);

    expect(review.changes).toEqual([
      {
        kind: 'renamed',
        topicId: 'us-expansion',
        from: { broadName: 'Sales', specificName: 'US sales' },
        to: { broadName: 'Sales', specificName: 'Selling into the US' },
        changedByName: 'Laura Okafor',
        changedAt: daysAgo(1),
      },
    ]);
  });

  it('keeps a merge made by someone who no longer has the staff role, under the fallback name', () => {
    const review = buildAddedTopicsReview([], MAIN_LIST, [MERGE], NAMES);

    expect(review.changes).toEqual([
      {
        kind: 'merged',
        topicId: 'us-channel',
        from: { broadName: 'Sales', specificName: 'US channel partners' },
        intoTopicId: 'us-expansion',
        into: { broadName: 'Sales', specificName: 'US sales' },
        changedByName: 'A member of staff no longer in the Founder OS',
        changedAt: daysAgo(3),
      },
    ]);
  });

  it('never carries a person’s id for a change: the name is all the page needs', () => {
    const review = buildAddedTopicsReview([], MAIN_LIST, [LISTED, RENAME, MERGE], NAMES);

    expect(JSON.stringify(review.changes)).not.toContain(LAURA_ID);
    expect(JSON.stringify(review.changes)).not.toContain('staff-who-left');
  });
});
