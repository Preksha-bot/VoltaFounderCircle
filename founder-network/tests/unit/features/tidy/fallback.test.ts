/**
 * The fallback card of the tidy step (F2; ASSUMPTIONS C8, B3, B4; spec 05 A3.8; spec 06 C9, C12,
 * C15). Pure: the card is built from a typed text, what layer 1 made of it, and a topic list.
 */

import { describe, expect, it } from 'vitest';

import type { Topic } from '@/features/topics';
import { MAX_HEADLINE_LENGTH } from '@/lib/limits';

import { HEADLINE_WHEN_NONE_CAN_BE_CUT } from '@/features/tidy/copy';
import { buildFallbackOutcome } from '@/features/tidy/fallback';
import { buildKnownNames, scrubText } from '@/features/tidy/guardrails';
import type { TidiedBlocker, TidyOutcome } from '@/features/tidy/types';

function topic(id: string, broadName: string, specificName: string): Topic {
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

const HIRING = topic('hiring', 'Talent and team', 'Hiring');
const GRANTS = topic('grants', 'Funding and fundraising', 'Grants and non-dilutive funding');
const RAISING = topic('raising', 'Funding and fundraising', 'Raising a round');
const CASHFLOW = topic('cashflow', 'Funding and fundraising', 'Cash flow and runway');
/** A topic added after the trigger words were written: the word rules have none for it. */
const ADDED: Topic = {
  ...topic('hr-payroll-benefits', 'Talent and team', 'HR, payroll and benefits'),
  isListed: true,
  origin: 'added',
};
const TOPICS: readonly Topic[] = [HIRING, GRANTS, RAISING, CASHFLOW, ADDED];

/** Leila Rahimi of Ferrybill, with Colm Byrne and Tariq Hassan. */
const KNOWN_NAMES = buildKnownNames({
  ownName: 'Leila Rahimi',
  teammateNames: ['Colm Byrne', 'Tariq Hassan'],
  companyName: 'Ferrybill',
});

function fallbackFor(typedText: string, topics: readonly Topic[] = TOPICS): TidyOutcome {
  return buildFallbackOutcome({
    typedText,
    scrubbed: scrubText(typedText, KNOWN_NAMES),
    topics,
  });
}

function cardFor(typedText: string, topics?: readonly Topic[]): TidiedBlocker {
  const outcome = fallbackFor(typedText, topics);
  if (outcome.kind !== 'blocker') throw new Error('The fallback must always give a card.');
  return outcome.asOne;
}

describe('the fallback card (C8)', () => {
  const typed =
    'Tariq wants to hire two more developers this quarter. Write to leila@ferrybill.example or call 902-555-0142.';

  it('is always one blocker made by the fallback, never a split', () => {
    const outcome = fallbackFor(typed);
    expect(outcome).toMatchObject({ kind: 'blocker', source: 'fallback', split: null });
  });

  it("keeps the founder's own words exactly as typed", () => {
    expect(cardFor(typed).ownWords).toBe(typed);
  });

  it('shows their own words as the wording, with known names and contact details still replaced', () => {
    expect(cardFor(typed).wording).toBe(
      'A colleague wants to hire two more developers this quarter. Write to an email address or call a phone number.',
    );
  });

  it('cuts the headline from the first sentence, after the names were replaced', () => {
    expect(cardFor(typed).headline).toBe(
      'A colleague wants to hire two more developers this quarter',
    );
  });

  it('never shows a placeholder: what was taken out is said in plain words on the card', () => {
    const card = cardFor(
      'Ferrybill lost its biggest customer. My co-founder Colm says see https://ferrybill.example/deck or call 902-555-0142.',
    );

    expect(card.headline).toBe('Our company lost its biggest customer');
    expect(card.wording).toBe(
      'Our company lost its biggest customer. My co-founder says see a link or call a phone number.',
    );
    expect(`${card.headline} ${card.wording}`).not.toMatch(/\[(name|company|email|phone|link)\]/);
  });

  it('keeps a headline cut from a long first sentence within 120 characters', () => {
    const headline = cardFor(`We ${'really '.repeat(30)}need to hire. And more.`).headline;
    expect(headline.length).toBeLessThanOrEqual(MAX_HEADLINE_LENGTH);
    expect(headline.endsWith('…')).toBe(true);
  });

  it('gives a plain headline when the text has nothing to cut one from', () => {
    expect(cardFor('...').headline).toBe(HEADLINE_WHEN_NONE_CAN_BE_CUT);
  });

  it('lists what our server replaced as kinds of thing, each once, never the value (C7)', () => {
    const card = cardFor(`${typed} Colm says no.`);
    expect(card.tookOut).toEqual(["a teammate's name", 'an email address', 'a phone number']);
    expect(card.tookOut.join(' ')).not.toMatch(/Tariq|Colm|ferrybill|555/i);
  });

  it('lists nothing as taken out when nothing was', () => {
    expect(cardFor('We need to hire a developer and cannot find one.').tookOut).toEqual([]);
  });

  it('has no anonymity verdict, so the recognition warning shows (B4)', () => {
    const card = cardFor(typed);
    expect(card.anonymity).toBe('not_checked');
    expect(card.showsRecognitionWarning).toBe(true);
  });

  it('never invents a "Would help" line (B3) and never marks the blocker personal', () => {
    const card = cardFor('How do other teams decide when to hire ahead of money?');
    expect(card.wouldHelp).toBeNull();
    expect(card.isPersonal).toBe(false);
  });
});

describe('the fallback topic (C8; spec 06 C9, C12, C15)', () => {
  it('says "Topic: pick one" with the word rules\' guesses first, marked as the rules\' guesses', () => {
    const card = cardFor('We need to hire a developer before the grant application is due.');
    expect(card.topic.kind).toBe('not_sure');
    if (card.topic.kind !== 'not_sure') return;
    expect(card.topic.reason).toBe('no_verdict');
    expect(card.topic.guessedBy).toBe('rules');
    expect(card.topic.guesses.map((guess) => guess.id).sort()).toEqual(['grants', 'hiring']);
    expect(card.topicCertainty).toBe('picked');
  });

  it('gives at most three guesses', () => {
    const card = cardFor(
      'We need to hire, the grant is late, investors want a pitch for the round and runway is two months.',
    );
    expect(card.topic.kind === 'not_sure' && card.topic.guesses.length).toBe(3);
  });

  it('gives no guess when no listed topic scores, and still asks the founder to pick', () => {
    const card = cardFor('Everything is slow and nothing is working at all.');
    expect(card.topic).toEqual({
      kind: 'not_sure',
      reason: 'no_verdict',
      guesses: [],
      guessedBy: 'rules',
    });
  });

  it('guesses only among the topics on the list it was given', () => {
    const card = cardFor('We need to hire a developer.', [GRANTS, RAISING]);
    expect(card.topic.kind === 'not_sure' && card.topic.guesses).toEqual([]);
  });

  it('never offers a new topic, whatever the text says (spec 06 C12)', () => {
    const texts = [
      'Need group benefits and payroll for staff in three provinces. HR is all on spreadsheets.',
      'Our landlord wants a five-year lease on the office.',
      'The insurance renewal doubled after the audit.',
    ];
    for (const text of texts) expect(cardFor(text).topic.kind).toBe('not_sure');
  });

  it('never says "nothing to share": a text is not lost because the AI was away (spec 06 C15)', () => {
    for (const text of ['Nothing this month.', 'None right now', 'n/a']) {
      expect(fallbackFor(text).kind).toBe('blocker');
    }
  });

  it('does not read a placeholder as a word when it guesses', () => {
    // "Grant" is a surname here, replaced before the rules look: no guess of the grants topic.
    const names = buildKnownNames({
      ownName: 'Hugh Grant',
      teammateNames: [],
      companyName: null,
    });
    const typed = 'My co-founder and I disagree, and Grant will not talk about it.';
    const outcome = buildFallbackOutcome({
      typedText: typed,
      scrubbed: scrubText(typed, names),
      topics: TOPICS,
    });
    const guesses =
      outcome.kind === 'blocker' && outcome.asOne.topic.kind === 'not_sure'
        ? outcome.asOne.topic.guesses.map((guess) => guess.id)
        : ['not a not-sure card'];
    expect(guesses).not.toContain('grants');
  });
});
