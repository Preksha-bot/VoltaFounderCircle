/**
 * Searching Find help's answers and the board in the browser, as the founder types (Preksha,
 * 30 Nov; 11 Dec: any typed word, related forms included, best matches first): what a query
 * finds, and the Topic and Subtopic lists made from the items. The word rules themselves are
 * tested in `src/lib/word-search.test.ts`.
 */

import { describe, expect, it } from 'vitest';

import { searchTermsOf, searchTextOf } from '@/lib/word-search';

import {
  EVERY_TOPIC,
  filterSearchable,
  matchesSelection,
  selectionOf,
  topicChoicesOf,
  type Searchable,
  type TopicSelection,
} from '@/features/board/topic-search';
import type { TopicRef } from '@/features/board/types';

const HIRING: TopicRef = { id: 'hiring', broadName: 'Talent and team', specificName: 'Hiring' };
const FIRST: TopicRef = {
  id: 'first-customer',
  broadName: 'Sales',
  specificName: 'First paying customer',
};
const B2B: TopicRef = { id: 'b2b', broadName: 'Sales', specificName: 'B2B and enterprise sales' };
/** A subtopic a founder added, not on Laura's main list (migration 0015). */
const TENDERS: TopicRef = {
  id: 'hospital-tenders',
  broadName: 'Sales',
  specificName: 'Hospital tenders',
};

function searchable(text: string, topic: TopicRef): Searchable<string> {
  return { item: text, topic, searchText: searchTextOf(text, topic.broadName, topic.specificName) };
}

const ITEMS = [
  searchable('Paid a recruiter for the first café hire.', HIRING),
  searchable('Offered a smaller first order to get past the freeze.', FIRST),
  searchable('Found the procurement lead on LinkedIn.', B2B),
  searchable('Asked for the tender calendar early.', TENDERS),
];

/** What a query finds among the items, inside the picked topic. */
function find(query: string, selection: TopicSelection = EVERY_TOPIC): string[] {
  return filterSearchable(ITEMS, searchTermsOf(query), selection);
}

describe('what a query finds', () => {
  it('finds an item by its words, its topic or its subtopic', () => {
    expect(find('cafe')).toEqual(['Paid a recruiter for the first café hire.']);
    expect(find('talent')).toHaveLength(1);
    expect(find('sales')).toHaveLength(3);
    expect(find('first')).toEqual([
      'Paid a recruiter for the first café hire.',
      'Offered a smaller first order to get past the freeze.',
    ]);
  });

  it('finds an item when any one of the typed words is in it (11 Dec)', () => {
    expect(find('recruiter calendar')).toEqual([
      'Paid a recruiter for the first café hire.',
      'Asked for the tender calendar early.',
    ]);
    expect(find('procurement quayside')).toEqual(['Found the procurement lead on LinkedIn.']);
  });

  it('finds an item by a related form of one of its words', () => {
    expect(find('hiring')).toEqual(['Paid a recruiter for the first café hire.']);
    expect(find('orders')).toEqual(['Offered a smaller first order to get past the freeze.']);
    expect(find('tenders')).toEqual(['Asked for the tender calendar early.']);
  });

  it('puts the items that hold more of the typed words first, the rest in the order given', () => {
    expect(find('first order freeze')).toEqual([
      'Offered a smaller first order to get past the freeze.',
      'Paid a recruiter for the first café hire.',
    ]);
  });

  it('leaves joining words out, so "how to" does not bring up every item', () => {
    expect(find('what is the tender for')).toEqual(['Asked for the tender calendar early.']);
  });

  it('finds nothing for words that are in no item', () => {
    expect(find('quayside')).toEqual([]);
  });
});

describe('the Topic and Subtopic lists', () => {
  it('lists each topic once and its subtopics once each, in name order, a founder-added one too', () => {
    expect(topicChoicesOf([HIRING, TENDERS, FIRST, B2B, FIRST])).toEqual([
      {
        topicName: 'Sales',
        subtopics: [
          { id: 'b2b', name: 'B2B and enterprise sales' },
          { id: 'first-customer', name: 'First paying customer' },
          { id: 'hospital-tenders', name: 'Hospital tenders' },
        ],
      },
      { topicName: 'Talent and team', subtopics: [{ id: 'hiring', name: 'Hiring' }] },
    ]);
  });

  it('narrows to a topic, or to one subtopic under it, and keeps the order given', () => {
    const sales = { topicName: 'Sales', subtopicId: '' };

    expect(filterSearchable(ITEMS, [], sales)).toEqual([
      'Offered a smaller first order to get past the freeze.',
      'Found the procurement lead on LinkedIn.',
      'Asked for the tender calendar early.',
    ]);
    expect(filterSearchable(ITEMS, [], selectionOf(TENDERS))).toEqual([
      'Asked for the tender calendar early.',
    ]);
    expect(find('linkedin', sales)).toEqual(['Found the procurement lead on LinkedIn.']);
    expect(find('recruiter', sales)).toEqual([]);
  });

  it('starts on every topic, or on the subtopic a link named', () => {
    expect(selectionOf(null)).toEqual(EVERY_TOPIC);
    expect(selectionOf(HIRING)).toEqual({ topicName: 'Talent and team', subtopicId: 'hiring' });
    expect(matchesSelection(B2B, EVERY_TOPIC)).toBe(true);
    expect(matchesSelection(B2B, selectionOf(FIRST))).toBe(false);
  });
});
