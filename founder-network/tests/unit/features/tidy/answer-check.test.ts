/**
 * Layer 3 of the tidy step: the checks on an answer of the AI seam (F2; spec 05 A3.7, D3; spec
 * 06 C7, C8, C13, C14, C18, D1.3; ASSUMPTIONS B4, B9, C5, C7, C11, D3). Pure: answers are plain
 * data written here, as a provider's raw JSON would be.
 */

import { describe, expect, it } from 'vitest';

import type { NewTopicProposal, Topic } from '@/features/topics';

import { checkTidyAnswer, type AnswerCheck } from '@/features/tidy/answer-check';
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

const B2B = topic('b2b-enterprise', 'Sales', 'B2B and enterprise sales');
const HIRING = topic('hiring', 'Talent and team', 'Hiring');
const CASHFLOW = topic('cashflow', 'Funding and fundraising', 'Cash flow and runway');
const RAISING = topic('raising', 'Funding and fundraising', 'Raising a round');
const TOPICS: readonly Topic[] = [B2B, HIRING, CASHFLOW, RAISING];

/** Leila Rahimi of Ferrybill, with Colm Byrne and Tariq Hassan. */
const KNOWN_NAMES = buildKnownNames({
  ownName: 'Leila Rahimi',
  teammateNames: ['Colm Byrne', 'Tariq Hassan'],
  companyName: 'Ferrybill',
});

const TYPED = 'Procurement at a hospital has had our bid for five months and I cannot move it.';

function cardAnswer(overrides: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    identifying: [],
    wording: 'Procurement at a hospital has had our bid for five months.',
    headline: 'Hospital procurement stuck at five months',
    would_help: null,
    anonymity: 'yes',
    is_personal: false,
    topic: { verdict: 'placed', topic_id: 'b2b-enterprise' },
    ...overrides,
  };
}

/** The card of an answer with one part left out, as a provider that skips it would send it. */
function cardAnswerWithout(part: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(cardAnswer()).filter(([key]) => key !== part));
}

function answer(card: Readonly<Record<string, unknown>> = cardAnswer(), split: unknown = null) {
  return { is_blocker: true, blocker: card, split };
}

function check(rawAnswer: unknown, typedText: string = TYPED): AnswerCheck {
  return checkTidyAnswer({
    rawAnswer,
    typedText,
    scrubbed: scrubText(typedText, KNOWN_NAMES),
    knownNames: KNOWN_NAMES,
    topics: TOPICS,
    signOffer: (proposal: NewTopicProposal) => `offer:${proposal.specificName}`,
  });
}

function outcomeOf(result: AnswerCheck): TidyOutcome {
  if (!result.ok)
    throw new Error(`Expected the answer to pass, but it failed: ${result.failedCheck}.`);
  return result.outcome;
}

function blockerOf(result: AnswerCheck): Extract<TidyOutcome, { kind: 'blocker' }> {
  const outcome = outcomeOf(result);
  if (outcome.kind !== 'blocker') throw new Error('Expected a blocker.');
  return outcome;
}

function cardOf(rawAnswer: unknown, typedText?: string): TidiedBlocker {
  return blockerOf(check(rawAnswer, typedText)).asOne;
}

describe('the shape check (spec 05 D3.1)', () => {
  it.each([
    ['nothing', undefined],
    ['text instead of an object', 'Sure! Here is the tidied blocker.'],
    ['an object with parts missing', { is_blocker: true }],
    ['a blocker without its card', { is_blocker: true, blocker: null, split: null }],
    [
      'a topic verdict that is not one of the three',
      answer(cardAnswer({ topic: { verdict: 'maybe' } })),
    ],
    [
      'a confidence number instead of a verdict',
      answer(cardAnswer({ topic: { confidence: 0.4 } })),
    ],
    ['an anonymity word that is not one of the three', answer(cardAnswer({ anonymity: 'mostly' }))],
    ['an empty wording', answer(cardAnswer({ wording: '' }))],
    ['a wording of spaces alone', answer(cardAnswer({ wording: ' \n ' }))],
    ['a headline of spaces alone', answer(cardAnswer({ headline: '   ' }))],
    ['a headline over 120 characters', answer(cardAnswer({ headline: 'x'.repeat(121) }))],
    ['a split of one part', answer(cardAnswer(), [{ own_words: 'x', ...cardAnswer() }])],
  ])('fails an answer that is %s', (_what, rawAnswer) => {
    expect(check(rawAnswer)).toEqual({ ok: false, failedCheck: 'shape' });
  });

  it('accepts a full answer and drops keys it does not know', () => {
    const card = cardOf({ ...answer(), share_with: 'everyone', topic_list: ['x'] });
    expect(card.wording).toBe('Procurement at a hospital has had our bid for five months.');
    expect(Object.keys(card)).not.toContain('share_with');
  });
});

describe('a card made from an answer that passes', () => {
  it("carries the founder's own words exactly as typed, beside the wording", () => {
    const card = cardOf(answer());
    expect(card.ownWords).toBe(TYPED);
    expect(card.headline).toBe('Hospital procurement stuck at five months');
  });

  it('says "nothing to share" only when the AI says the text is not a blocker', () => {
    expect(outcomeOf(check({ is_blocker: false, blocker: null, split: null }))).toEqual({
      kind: 'not_a_blocker',
      source: 'ai',
    });
  });

  it('puts a headline that came back on several lines on one line (spec 05 A5 part 3)', () => {
    const card = cardOf(
      answer(cardAnswer({ headline: ' Hospital procurement\n  stuck at five months ' })),
    );
    expect(card.headline).toBe('Hospital procurement stuck at five months');
  });

  it('fills "Would help" only when the answer has one (B3)', () => {
    expect(cardOf(answer()).wouldHelp).toBeNull();
    expect(cardOf(answer(cardAnswer({ would_help: '   ' }))).wouldHelp).toBeNull();
    expect(
      cardOf(answer(cardAnswer({ would_help: 'How others got procurement moving' }))).wouldHelp,
    ).toBe('How others got procurement moving');
  });

  it.each([
    ['yes', 'yes', false],
    ['partly', 'partly', true],
    ['no', 'no', true],
  ])('shows the recognition warning as B4 says for anonymity %j', (given, saved, warns) => {
    const card = cardOf(answer(cardAnswer({ anonymity: given })));
    expect(card.anonymity).toBe(saved);
    expect(card.showsRecognitionWarning).toBe(warns);
  });

  it.each([
    ['null', cardAnswer({ anonymity: null })],
    ['left out', cardAnswerWithout('anonymity')],
  ])('saves "not checked" and warns when the anonymity verdict is %s (C11)', (_how, card) => {
    const tidied = cardOf(answer(card));
    expect(tidied.anonymity).toBe('not_checked');
    expect(tidied.showsRecognitionWarning).toBe(true);
  });

  it('carries the "personal" mark (E8)', () => {
    expect(cardOf(answer(cardAnswer({ is_personal: true }))).isPersonal).toBe(true);
  });
});

describe('names coming back (C5; spec 05 A3.7)', () => {
  const typed = 'Tariq wants to hire and Colm says no. Write to leila@ferrybill.example.';

  it('replaces a known name, in place, in the headline, the wording and "Would help"', () => {
    const card = cardOf(
      answer(
        cardAnswer({
          wording: 'tariq wants to hire and a colleague says no.',
          headline: 'Ferrybill cannot agree on hiring',
          would_help: 'How Leila Rahimi should decide',
        }),
      ),
      typed,
    );

    expect(card.wording).toBe('A colleague wants to hire and a colleague says no.');
    expect(card.headline).toBe('Our company cannot agree on hiring');
    expect(card.wouldHelp).toBe('How a colleague should decide');
  });

  it('says a placeholder the AI wrote back in plain words too: a card never shows one', () => {
    const card = cardOf(
      answer(
        cardAnswer({
          wording: 'My co-founder [name] wants to hire and [company] cannot pay.',
          headline: '[company] cannot agree on hiring',
          would_help: 'A way to reach [name] at [email]',
        }),
      ),
      typed,
    );

    expect(card.wording).toBe('My co-founder wants to hire and our company cannot pay.');
    expect(card.headline).toBe('Our company cannot agree on hiring');
    expect(card.wouldHelp).toBe('A way to reach a colleague at an email address');
  });

  it('replaces a contact detail that comes back, whether or not it was typed', () => {
    const card = cardOf(
      answer(
        cardAnswer({ wording: 'Write to leila@ferrybill.example or call 902-555-0142 please.' }),
      ),
      typed,
    );
    expect(card.wording).toBe('Write to an email address or call a phone number please.');
  });

  it('lists what our server replaced, then what the AI listed, repeats removed (C7)', () => {
    const card = cardOf(
      answer(
        cardAnswer({
          wording: 'A colleague wants to hire and another says no.',
          identifying: ["a customer's name.", "A teammate's name", 'the city', "a customer's name"],
        }),
      ),
      typed,
    );
    expect(card.tookOut).toEqual([
      "a teammate's name",
      'an email address',
      "a customer's name",
      'the city',
    ]);
  });

  it('never lists a removed value: an entry that holds a name becomes the kind of thing', () => {
    const card = cardOf(
      answer(cardAnswer({ identifying: ['Tariq Hassan', 'the name Ferrybill', 'a port'] })),
      'Procurement is stuck and nobody here can move it at all.',
    );
    expect(card.tookOut).toEqual(["a teammate's name", 'your company name', 'a port']);
  });

  it('leaves an entry the AI wrote with a placeholder out of "We took out": no card shows one', () => {
    const card = cardOf(
      answer(
        cardAnswer({
          wording: 'A colleague wants to hire and another says no.',
          identifying: ["[name]'s employer", 'the city', 'the address [email]', '[company]'],
        }),
      ),
      typed,
    );

    expect(card.tookOut).toEqual(["a teammate's name", 'an email address', 'the city']);
    expect(card.tookOut.join(' ')).not.toMatch(/\[|\]/);
  });

  it('adds what layer 3 itself had to replace to "We took out"', () => {
    const card = cardOf(
      answer(cardAnswer({ wording: 'Colm thinks procurement at a hospital is stuck.' })),
      'Procurement at a hospital is stuck and I cannot move it.',
    );
    expect(card.wording).toBe('A colleague thinks procurement at a hospital is stuck.');
    expect(card.tookOut).toEqual(["a teammate's name"]);
  });

  it('keeps the headline within 120 characters after a replacement made it longer', () => {
    const headline = `${'Al wants '.repeat(13)}x`;
    const names = buildKnownNames({ ownName: 'Al Bo', teammateNames: [], companyName: null });
    const result = checkTidyAnswer({
      rawAnswer: answer(cardAnswer({ headline })),
      typedText: TYPED,
      scrubbed: scrubText(TYPED, names),
      knownNames: names,
      topics: TOPICS,
      signOffer: () => 'offer',
    });

    expect(headline.length).toBeLessThanOrEqual(120);
    expect(blockerOf(result).asOne.headline.length).toBeLessThanOrEqual(120);
    expect(blockerOf(result).asOne.headline).not.toContain('Al ');
  });
});

describe('the topic (spec 06 C7, C8, C10, D1)', () => {
  it('places the blocker in a topic whose id is on the list', () => {
    const card = cardOf(answer());
    expect(card.topic).toEqual({ kind: 'placed', topic: B2B });
    expect(card.topicCertainty).toBe('placed');
  });

  it('says "pick one" with no guesses for an id that is not on the list (spec 06 C8)', () => {
    const card = cardOf(answer(cardAnswer({ topic: { verdict: 'placed', topic_id: 'made-up' } })));
    expect(card.topic).toEqual({
      kind: 'not_sure',
      reason: 'no_verdict',
      guesses: [],
      guessedBy: 'ai',
    });
    expect(card.topicCertainty).toBe('picked');
  });

  it('says "pick one" with the AI\'s guesses that are on the list, each once, at most three', () => {
    const card = cardOf(
      answer(
        cardAnswer({
          topic: {
            verdict: 'not_sure',
            guesses: ['raising', 'made-up', 'raising', 'hiring', 'cashflow', 'b2b-enterprise'],
          },
        }),
      ),
    );
    expect(card.topic).toEqual({
      kind: 'not_sure',
      reason: 'too_vague',
      guesses: [RAISING, HIRING, CASHFLOW],
      guessedBy: 'ai',
    });
    expect(card.topicCertainty).toBe('not_sure');
  });

  it('says "too vague" for a very short text whatever the AI said (spec 06 D1.3)', () => {
    const card = cardOf(answer(cardAnswer({ wording: 'Money', headline: 'Money' })), 'Money');
    expect(card.topic).toEqual({
      kind: 'not_sure',
      reason: 'too_vague',
      guesses: [B2B],
      guessedBy: 'ai',
    });
    expect(card.topicCertainty).toBe('not_sure');
  });

  it('counts the words the AI was sent: a text of names alone is very short', () => {
    const card = cardOf(answer(), 'Tariq Hassan left Ferrybill');
    expect(card.topic.kind).toBe('not_sure');
  });
});

describe('a new topic (spec 06 C11, C13, C14, D3; D2)', () => {
  function nothingFits(newTopic: Readonly<Record<string, unknown>>, closest: string | null = null) {
    return answer(
      cardAnswer({
        topic: {
          verdict: 'nothing_fits',
          closest_topic_id: closest,
          closest_fit: closest === null ? 'none' : 'loose',
          new_topic: newTopic,
        },
      }),
    );
  }

  const OFFICE = {
    broad_name: 'Funding and fundraising',
    specific_name: '  Office   and leases ',
    example: 'Space, landlords and how long to sign for',
  };

  it('offers the new subtopic with its names tidied, a signed offer and the closest current topic', () => {
    const card = cardOf(nothingFits(OFFICE, 'cashflow'));
    expect(card.topic).toEqual({
      kind: 'nothing_fits',
      proposal: {
        broadName: 'Funding and fundraising',
        specificName: 'Office and leases',
        example: 'Space, landlords and how long to sign for',
      },
      offerToken: 'offer:Office and leases',
      closestTopic: CASHFLOW,
    });
    expect(card.topicCertainty).toBe('placed');
  });

  it('gives no closest topic when the AI named none, or one that is not on the list', () => {
    expect(cardOf(nothingFits(OFFICE)).topic).toMatchObject({ closestTopic: null });
    expect(cardOf(nothingFits(OFFICE, 'made-up')).topic).toMatchObject({ closestTopic: null });
  });

  it('spells a current broad topic the way the list spells it (D2)', () => {
    const card = cardOf(
      nothingFits({
        broad_name: 'talent  AND team',
        specific_name: 'HR and payroll',
        example: null,
      }),
    );
    expect(card.topic).toMatchObject({
      kind: 'nothing_fits',
      proposal: { broadName: 'Talent and team', specificName: 'HR and payroll', example: null },
    });
  });

  it('places the blocker in a current topic when the new name is already on the list (D3)', () => {
    const card = cardOf(
      nothingFits({ broad_name: 'People', specific_name: ' HIRING ', example: null }),
    );
    expect(card.topic).toEqual({ kind: 'placed', topic: HIRING });
  });

  it('never offers a new topic for a very short text (spec 06 C13)', () => {
    const card = cardOf(nothingFits(OFFICE, 'cashflow'), 'Office stuff');
    expect(card.topic).toEqual({
      kind: 'not_sure',
      reason: 'too_vague',
      guesses: [CASHFLOW],
      guessedBy: 'ai',
    });
  });

  it.each([
    ['the company', { broad_name: 'Sales', specific_name: 'Selling Ferrybill', example: null }],
    [
      'a teammate',
      { broad_name: 'Talent and team', specific_name: 'Rows with Tariq', example: null },
    ],
    [
      'a contact detail in the example',
      { broad_name: 'Sales', specific_name: 'Port sales', example: 'Ask a@b.example' },
    ],
  ])('fails the answer when a new topic holds %s (spec 06 C14)', (_what, newTopic) => {
    expect(check(nothingFits(newTopic))).toEqual({
      ok: false,
      failedCheck: 'new_topic_identifies',
    });
  });

  it('fails the answer when a new topic holds a detail layer 1 took out of this blocker', () => {
    const everydayNames = buildKnownNames({
      ownName: 'May Fontaine',
      teammateNames: ['Will Sharpe'],
      companyName: 'Relay',
    });
    const typed = 'I think Will is wrong about how we sell to hospital wards.';
    const result = checkTidyAnswer({
      // "Will" opens the name, where the mixed rule alone would leave it.
      rawAnswer: nothingFits({
        broad_name: 'Sales',
        specific_name: 'Will and wards',
        example: null,
      }),
      typedText: typed,
      scrubbed: scrubText(typed, everydayNames),
      knownNames: everydayNames,
      topics: TOPICS,
      signOffer: () => 'offer',
    });
    expect(result).toEqual({ ok: false, failedCheck: 'new_topic_identifies' });
  });

  it.each([
    ['its name', { broad_name: 'Sales', specific_name: 'Selling at [company]', example: null }],
    [
      'its example',
      { broad_name: 'Sales', specific_name: 'Port sales', example: 'Write to [email]' },
    ],
  ])(
    'fails the answer when a new topic holds a placeholder in %s: it stands where a name was (spec 06 C14)',
    (_where, newTopic) => {
      expect(check(nothingFits(newTopic))).toEqual({
        ok: false,
        failedCheck: 'new_topic_identifies',
      });
    },
  );

  it('offers no new topic of its own (30 Nov): the card asks to pick one, the closest subtopic its guess', () => {
    const card = cardOf(
      nothingFits(
        { broad_name: 'Running the company', specific_name: 'Office and leases', example: null },
        'cashflow',
      ),
    );
    expect(card.topic).toEqual({
      kind: 'not_sure',
      reason: 'no_verdict',
      guesses: [CASHFLOW],
      guessedBy: 'ai',
    });
    expect(card.topicCertainty).toBe('picked');
  });

  it('shows nothing of a new topic of its own, so a name in it fails nothing: it is never shown', () => {
    const card = cardOf(
      nothingFits({ broad_name: 'Working with [name]', specific_name: 'Team rows', example: null }),
    );
    expect(card.topic).toMatchObject({ kind: 'not_sure', guesses: [] });
  });

  it('fails the answer when a new topic has no name left once tidied', () => {
    expect(
      check(nothingFits({ broad_name: '   ', specific_name: 'Leases', example: null })),
    ).toEqual({ ok: false, failedCheck: 'new_topic_unusable' });
  });
});

describe('two problems in one box (B9; spec 06 C18)', () => {
  const typed =
    'Two things. Tariq says the hospital procurement has stalled again, and separately we cannot find nurses willing to join.';

  function half(
    ownWords: string,
    topicId: string,
    overrides: Readonly<Record<string, unknown>> = {},
  ) {
    return {
      own_words: ownWords,
      ...cardAnswer({
        wording: ownWords,
        headline: 'One of two problems',
        topic: { verdict: 'placed', topic_id: topicId },
        ...overrides,
      }),
    };
  }

  const FIRST = '[name] says the hospital procurement has stalled again';
  const SECOND = 'we cannot find nurses willing to join.';

  it('gives one card for the whole box and two cards for the split', () => {
    const outcome = blockerOf(
      check(answer(cardAnswer(), [half(FIRST, 'b2b-enterprise'), half(SECOND, 'hiring')]), typed),
    );

    expect(outcome.asOne.ownWords).toBe(typed);
    expect(outcome.split?.map((card) => card.topic)).toEqual([
      { kind: 'placed', topic: B2B },
      { kind: 'placed', topic: HIRING },
    ]);
  });

  it("cuts each half's own words out of what the founder typed, word for word, names back in", () => {
    const outcome = blockerOf(
      check(answer(cardAnswer(), [half(FIRST, 'b2b-enterprise'), half(SECOND, 'hiring')]), typed),
    );

    expect(outcome.split?.[0].ownWords).toBe(
      'Tariq says the hospital procurement has stalled again',
    );
    expect(outcome.split?.[1].ownWords).toBe('we cannot find nurses willing to join.');
    for (const card of outcome.split ?? []) expect(typed).toContain(card.ownWords);
  });

  it('lists on each half only what was taken out of that half', () => {
    const outcome = blockerOf(
      check(answer(cardAnswer(), [half(FIRST, 'b2b-enterprise'), half(SECOND, 'hiring')]), typed),
    );

    expect(outcome.asOne.tookOut).toEqual(["a teammate's name"]);
    expect(outcome.split?.[0].tookOut).toEqual(["a teammate's name"]);
    expect(outcome.split?.[1].tookOut).toEqual([]);
  });

  it('finds a half whose line breaks came back as spaces', () => {
    const typedOnTwoLines =
      'The hospital procurement\nhas stalled again.\nWe also cannot find nurses willing to join.';
    const outcome = blockerOf(
      check(
        answer(cardAnswer(), [
          half('The hospital procurement has stalled again.', 'b2b-enterprise'),
          half('We also cannot find nurses willing to join.', 'hiring'),
        ]),
        typedOnTwoLines,
      ),
    );
    expect(outcome.split?.[0].ownWords).toBe('The hospital procurement\nhas stalled again.');
  });

  it.each([
    ['both halves go under the same topic', [half(FIRST, 'hiring'), half(SECOND, 'hiring')]],
    [
      'a half is not found in what the founder typed',
      [half('We need a bigger office', 'b2b-enterprise'), half(SECOND, 'hiring')],
    ],
    [
      'the halves overlap',
      [
        half(FIRST, 'b2b-enterprise'),
        half(
          'the hospital procurement has stalled again, and separately we cannot find nurses',
          'hiring',
        ),
      ],
    ],
    [
      'a half is too short to place',
      [half(FIRST, 'b2b-enterprise'), half('nurses willing', 'hiring')],
    ],
    [
      'a half names a topic that is not on the list',
      [half(FIRST, 'made-up'), half(SECOND, 'hiring')],
    ],
    [
      'a half is not sure of its topic',
      [
        half(FIRST, 'b2b-enterprise'),
        half(SECOND, 'hiring', { topic: { verdict: 'not_sure', guesses: ['hiring'] } }),
      ],
    ],
    [
      'a half offers a new topic that names the company',
      [
        half(FIRST, 'b2b-enterprise'),
        half(SECOND, 'hiring', {
          topic: {
            verdict: 'nothing_fits',
            closest_topic_id: null,
            closest_fit: 'none',
            new_topic: { broad_name: 'Sales', specific_name: 'Ferrybill nurses', example: null },
          },
        }),
      ],
    ],
  ])('keeps the box as one blocker when %s', (_why, halves) => {
    const outcome = blockerOf(check(answer(cardAnswer(), halves), typed));
    expect(outcome.split).toBeNull();
    expect(outcome.asOne.topic).toEqual({ kind: 'placed', topic: B2B });
  });

  it('counts a listed topic and a new topic as different topics', () => {
    const outcome = blockerOf(
      check(
        answer(cardAnswer(), [
          half(FIRST, 'b2b-enterprise'),
          half(SECOND, 'hiring', {
            topic: {
              verdict: 'nothing_fits',
              closest_topic_id: 'hiring',
              closest_fit: 'loose',
              new_topic: {
                broad_name: 'Talent and team',
                specific_name: 'Clinical staff',
                example: null,
              },
            },
          }),
        ]),
        typed,
      ),
    );
    expect(outcome.split?.[1].topic).toMatchObject({
      kind: 'nothing_fits',
      offerToken: 'offer:Clinical staff',
    });
  });
});
