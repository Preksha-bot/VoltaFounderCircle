/**
 * The preview cards in the open page: what a card starts as, what each tap does to it, when the
 * final Submit is possible, and what is then sent (spec 02 A2, A3, A4, A5, A6; spec 08 S9;
 * ASSUMPTIONS B1, B2, B4, B9). The two lists behind "Change" (topic, then subtopic, and a typed
 * one of the founder's own: 30 Nov) are tested here too.
 */

import { describe, expect, it } from 'vitest';

import type { TidiedBlocker, TidyTopicResult } from '@/features/tidy';
import type { Topic, TopicGroup } from '@/features/topics';

import {
  areAllCardsFinished,
  canUseOwnWords,
  shownCards,
  toBoxPreviews,
  toNewBlockerInputs,
  tookOutOf,
  topicLabelOf,
  withCard,
  withKeptAsOne,
  withChosenTopic,
  withListedTopic,
  withOwnWords,
  withSharingChoice,
  withWording,
  withWouldHelp,
  type BoxPreview,
  type CardDraft,
} from '@/features/blockers/card-state';
import type { BlockerBox } from '@/features/blockers/form-state';
import {
  chosenTopicOf,
  OFFERED_TOPIC_VALUE,
  pickerStateOf,
  SOMETHING_ELSE_VALUE,
  subtopicOptions,
  topicOptions,
  topicValueOf,
  withPickedTopic,
  type TopicPickerWording,
} from '@/features/blockers/topic-options';
import type { PreviewCard } from '@/features/blockers/types';

function topic(id: string, broadName: string, specificName: string, isCatchAll = false): Topic {
  return {
    id,
    broadName,
    specificName,
    example: null,
    isActive: true,
    isCatchAll,
    isListed: true,
    origin: 'starting_list',
    addedOn: '2026-09-01',
  };
}

const B2B = topic('b2b-enterprise', 'Sales', 'B2B and enterprise sales');
const FIRST_CUSTOMER = topic('first-customer', 'Sales', 'First paying customer');
const HIRING = topic('hiring', 'Talent and team', 'Hiring');
const SOMETHING_ELSE = topic('something-else', 'Something else', 'Something else', true);

const TOPIC_GROUPS: readonly TopicGroup[] = [
  { broadName: 'Sales', isCatchAll: false, topics: [FIRST_CUSTOMER, B2B] },
  { broadName: 'Talent and team', isCatchAll: false, topics: [HIRING] },
  { broadName: 'Something else', isCatchAll: true, topics: [SOMETHING_ELSE] },
];

const NOT_SURE_BY_RULES: TidyTopicResult = {
  kind: 'not_sure',
  reason: 'no_verdict',
  guesses: [HIRING, B2B],
  guessedBy: 'rules',
};

const NEW_TOPIC: TidyTopicResult = {
  kind: 'nothing_fits',
  proposal: {
    broadName: 'Talent and team',
    specificName: 'HR, payroll and benefits',
    example: null,
  },
  offerToken: 'signed-offer',
  closestTopic: HIRING,
};

const WORDING: TopicPickerWording = {
  somethingElse: 'Something else',
  offeredSubtopic: (name) => `${name} (suggested)`,
};

function tidied(overrides: Partial<TidiedBlocker> = {}): TidiedBlocker {
  return {
    ownWords: 'Acme Robotics has had our bid for five months.',
    headline: 'Enterprise buyer has gone quiet',
    wording: 'A large customer has had our bid for five months.',
    tookOut: ["a customer's name"],
    wouldHelp: 'how others got procurement moving again',
    anonymity: 'yes',
    showsRecognitionWarning: false,
    isPersonal: false,
    topic: { kind: 'placed', topic: B2B },
    topicCertainty: 'placed',
    ...overrides,
  };
}

function box(name: string): BlockerBox {
  return {
    boxId: name,
    text: 'typed text',
    cardIds: { whole: `${name}-whole`, first: `${name}-first`, second: `${name}-second` },
  };
}

function previewCard(boxId: string, overrides: Partial<PreviewCard> = {}): PreviewCard {
  return { boxId, source: 'ai', asOne: tidied(), split: null, ...overrides };
}

const SPLIT: readonly [TidiedBlocker, TidiedBlocker] = [
  tidied({ headline: 'First problem', ownWords: 'First part.' }),
  tidied({ headline: 'Second problem', ownWords: 'Second part.' }),
];

/** One box, one card, as the page holds it after "Next". */
function oneCard(asOne: TidiedBlocker = tidied()): { previews: BoxPreview[]; card: CardDraft } {
  const previews = toBoxPreviews([previewCard('a', { asOne })], [box('a')]);
  const [shown] = shownCards(previews);
  if (shown === undefined) throw new Error('The test set up no card.');
  return { previews, card: shown.card };
}

describe('what a card starts as', () => {
  it('shows what the tidy step made, with no who-sees-it choice selected', () => {
    const { card } = oneCard();

    expect(card).toMatchObject({
      id: 'a-whole',
      wording: 'A large customer has had our bid for five months.',
      wouldHelp: 'how others got procurement moving again',
      topic: { kind: 'listed', topicId: 'b2b-enterprise', setBy: 'ai' },
      sharingChoice: null,
    });
  });

  it('reads "Topic: pick one" when the tidy step was not sure', () => {
    const { card } = oneCard(tidied({ topic: NOT_SURE_BY_RULES, topicCertainty: 'picked' }));

    expect(card.topic).toBeNull();
    expect(topicLabelOf(card, TOPIC_GROUPS)).toEqual({ kind: 'pick_one' });
  });

  it('shows an offered new subtopic at once, like a current one', () => {
    const { card } = oneCard(tidied({ topic: NEW_TOPIC }));

    expect(card.topic).toEqual({ kind: 'offered_new', offerToken: 'signed-offer' });
    expect(topicLabelOf(card, TOPIC_GROUPS)).toEqual({
      kind: 'new',
      topic: { broadName: 'Talent and team', specificName: 'HR, payroll and benefits' },
      isNewTopic: false,
    });
  });

  it('leaves out a preview card whose box is no longer on the form', () => {
    expect(toBoxPreviews([previewCard('gone')], [box('a')])).toEqual([]);
  });
});

describe('a box that holds two problems', () => {
  const previews = toBoxPreviews(
    [previewCard('a', { split: SPLIT }), previewCard('b')],
    [box('a'), box('b')],
  );

  it('shows one card per problem, each saved under its own id', () => {
    expect(shownCards(previews).map((shown) => [shown.card.id, shown.place])).toEqual([
      ['a-first', 'first'],
      ['a-second', 'second'],
      ['b-whole', 'only'],
    ]);
  });

  it('keeps it as one blocker on one tap, and shows it as two again on one tap', () => {
    const kept = withKeptAsOne(previews, 'a', true);
    const undone = withKeptAsOne(kept, 'a', false);

    expect(shownCards(kept).map((shown) => [shown.card.id, shown.place])).toEqual([
      ['a-whole', 'kept_as_one'],
      ['b-whole', 'only'],
    ]);
    expect(shownCards(undone)).toEqual(shownCards(previews));
  });

  it('keeps each version’s own edits and choice across the two taps', () => {
    const edited = withCard(previews, 'a-first', (card) => withSharingChoice(card, 'volta_only'));

    const back = withKeptAsOne(withKeptAsOne(edited, 'a', true), 'a', false);

    expect(shownCards(back)[0]?.card.sharingChoice).toBe('volta_only');
    expect(shownCards(withKeptAsOne(edited, 'a', true))[0]?.card.sharingChoice).toBeNull();
  });
});

describe('the headline that is posted (30 Nov)', () => {
  it('is cut from the description as the founder left it, not taken from the tidy step', () => {
    const { previews } = oneCard();

    const finished = withCard(previews, 'a-whole', (card) =>
      withSharingChoice(
        withWording(card, 'Our buyer stopped replying. We sent the contract in May.'),
        'volta_only',
      ),
    );

    expect(toNewBlockerInputs(finished)?.[0]?.headline).toBe('Our buyer stopped replying');
  });

  it('follows "Use my own words": the founder’s own first sentence', () => {
    const { previews } = oneCard();

    const finished = withCard(previews, 'a-whole', (card) =>
      withSharingChoice(withOwnWords(card), 'without_name'),
    );

    expect(toNewBlockerInputs(finished)?.[0]?.headline).toBe(
      'Acme Robotics has had our bid for five months',
    );
  });
});

describe('editing a card in place', () => {
  it('takes an edited description and "Would help" line as typed', () => {
    const { card } = oneCard();

    const edited = withWouldHelp(
      withWording(card, ' Our buyer stopped replying. '),
      'an intro to someone in procurement',
    );

    expect(edited).toMatchObject({
      wording: 'Our buyer stopped replying.',
      wouldHelp: 'an intro to someone in procurement',
    });
  });

  it('keeps the description when an edit leaves it blank', () => {
    const { card } = oneCard();

    expect(withWording(card, '   ')).toBe(card);
  });

  it('takes the "Would help" line off the card when it is emptied', () => {
    const { card } = oneCard();

    expect(withWouldHelp(card, '  ').wouldHelp).toBeNull();
  });

  it('swaps the wording for exactly what the founder typed on "Use my own words"', () => {
    const { card } = oneCard();

    const own = withOwnWords(card);

    expect(own.wording).toBe('Acme Robotics has had our bid for five months.');
    expect(canUseOwnWords(card)).toBe(true);
    expect(canUseOwnWords(own)).toBe(false);
  });

  it('says nothing was taken out once the founder’s own words are on the card', () => {
    const { card } = oneCard();

    const own = withOwnWords(card);

    expect(tookOutOf(card)).toEqual(["a customer's name"]);
    expect(tookOutOf(own)).toEqual([]);
  });
});

describe('the topic on a card', () => {
  it('records who set a listed topic: the tidy step, the word rules or the founder', () => {
    const placed = oneCard().card;
    const notSure = oneCard(tidied({ topic: NOT_SURE_BY_RULES })).card;
    const guessedByAi = oneCard(
      tidied({ topic: { ...NOT_SURE_BY_RULES, reason: 'too_vague', guessedBy: 'ai' } }),
    ).card;

    expect(withListedTopic(placed, 'hiring').topic).toMatchObject({ setBy: 'founder' });
    expect(withListedTopic(withListedTopic(placed, 'hiring'), 'b2b-enterprise').topic).toEqual({
      kind: 'listed',
      topicId: 'b2b-enterprise',
      setBy: 'ai',
    });
    expect(withListedTopic(notSure, 'hiring').topic).toMatchObject({ setBy: 'rules' });
    expect(withListedTopic(notSure, 'first-customer').topic).toMatchObject({ setBy: 'founder' });
    expect(withListedTopic(guessedByAi, 'hiring').topic).toMatchObject({ setBy: 'founder' });
  });

  it('lists the main topics, then "Something else", which means "type it"', () => {
    expect(topicOptions(TOPIC_GROUPS, WORDING)).toEqual([
      { value: topicValueOf('Sales'), label: 'Sales' },
      { value: topicValueOf('Talent and team'), label: 'Talent and team' },
      { value: SOMETHING_ELSE_VALUE, label: 'Something else' },
    ]);
  });

  it('lists the chosen topic\'s subtopics, the offered new one first, then "Something else"', () => {
    expect(
      subtopicOptions(NEW_TOPIC, TOPIC_GROUPS, topicValueOf('Talent and team'), WORDING),
    ).toEqual([
      { value: OFFERED_TOPIC_VALUE, label: 'HR, payroll and benefits (suggested)' },
      { value: 'hiring', label: 'Hiring' },
      { value: SOMETHING_ELSE_VALUE, label: 'Something else' },
    ]);
    expect(subtopicOptions(NEW_TOPIC, TOPIC_GROUPS, topicValueOf('Sales'), WORDING)).toEqual([
      { value: 'first-customer', label: 'First paying customer' },
      { value: 'b2b-enterprise', label: 'B2B and enterprise sales' },
      { value: SOMETHING_ELSE_VALUE, label: 'Something else' },
    ]);
    expect(subtopicOptions(NEW_TOPIC, TOPIC_GROUPS, SOMETHING_ELSE_VALUE, WORDING)).toEqual([]);
  });

  it('opens the lists on the topic and subtopic the card has now', () => {
    const offered = oneCard(tidied({ topic: NEW_TOPIC })).card;

    expect(pickerStateOf(oneCard().card.topic, oneCard().card.tidied.topic, TOPIC_GROUPS)).toEqual({
      topic: topicValueOf('Sales'),
      typedTopic: '',
      subtopic: 'b2b-enterprise',
      typedSubtopic: '',
    });
    expect(pickerStateOf(offered.topic, NEW_TOPIC, TOPIC_GROUPS)).toMatchObject({
      topic: topicValueOf('Talent and team'),
      subtopic: OFFERED_TOPIC_VALUE,
    });
    expect(
      pickerStateOf(
        { kind: 'typed', topicName: 'Hospital procurement', subtopicName: null },
        NEW_TOPIC,
        TOPIC_GROUPS,
      ),
    ).toMatchObject({ topic: SOMETHING_ELSE_VALUE, typedTopic: 'Hospital procurement' });
  });

  it('drops the offered new subtopic when the founder picks a listed one, and can return to it', () => {
    const { card } = oneCard(tidied({ topic: NEW_TOPIC }));
    const state = pickerStateOf(card.topic, NEW_TOPIC, TOPIC_GROUPS);

    const changed = withChosenTopic(
      card,
      chosenTopicOf({ ...state, subtopic: 'hiring' }, NEW_TOPIC, TOPIC_GROUPS),
    );
    const returned = withChosenTopic(changed, chosenTopicOf(state, NEW_TOPIC, TOPIC_GROUPS));

    expect(changed.topic).toEqual({ kind: 'listed', topicId: 'hiring', setBy: 'founder' });
    expect(topicLabelOf(changed, TOPIC_GROUPS)).toEqual({
      kind: 'listed',
      topic: { id: 'hiring', broadName: 'Talent and team', specificName: 'Hiring' },
    });
    expect(returned.topic).toEqual({ kind: 'offered_new', offerToken: 'signed-offer' });
  });

  it('cannot give a card a new subtopic it was never offered', () => {
    const state = {
      topic: topicValueOf('Talent and team'),
      typedTopic: '',
      subtopic: OFFERED_TOPIC_VALUE,
      typedSubtopic: '',
    };

    expect(chosenTopicOf(state, { kind: 'placed', topic: B2B }, TOPIC_GROUPS)).toBeNull();
  });

  it('is not complete until a subtopic is picked, or a topic is typed', () => {
    const empty = { topic: '', typedTopic: '', subtopic: '', typedSubtopic: '' };
    const sales = withPickedTopic(empty, topicValueOf('Sales'));

    expect(chosenTopicOf(empty, NEW_TOPIC, TOPIC_GROUPS)).toBeNull();
    expect(chosenTopicOf(sales, NEW_TOPIC, TOPIC_GROUPS)).toBeNull();
    expect(
      chosenTopicOf(
        { ...sales, subtopic: SOMETHING_ELSE_VALUE, typedSubtopic: '  ' },
        NEW_TOPIC,
        TOPIC_GROUPS,
      ),
    ).toBeNull();
    expect(
      chosenTopicOf(
        { ...empty, topic: SOMETHING_ELSE_VALUE, typedTopic: '' },
        NEW_TOPIC,
        TOPIC_GROUPS,
      ),
    ).toBeNull();
  });

  it('picks the subtopic again when the topic changes', () => {
    const picked = {
      topic: topicValueOf('Sales'),
      typedTopic: '',
      subtopic: 'first-customer',
      typedSubtopic: '',
    };

    expect(withPickedTopic(picked, topicValueOf('Talent and team')).subtopic).toBe('');
    expect(withPickedTopic(picked, topicValueOf('Sales'))).toBe(picked);
  });

  it('turns a typed subtopic under a main topic into that topic with the new subtopic', () => {
    const state = {
      topic: topicValueOf('Sales'),
      typedTopic: '',
      subtopic: SOMETHING_ELSE_VALUE,
      typedSubtopic: '  Hospital   tenders ',
    };

    expect(chosenTopicOf(state, NEW_TOPIC, TOPIC_GROUPS)).toEqual({
      kind: 'typed',
      topicName: 'Sales',
      subtopicName: 'Hospital tenders',
    });
  });

  it('turns a typed topic of its own into a new topic, with or without a subtopic', () => {
    const state = {
      topic: SOMETHING_ELSE_VALUE,
      typedTopic: 'Hospital procurement',
      subtopic: '',
      typedSubtopic: '',
    };

    expect(chosenTopicOf(state, NEW_TOPIC, TOPIC_GROUPS)).toEqual({
      kind: 'typed',
      topicName: 'Hospital procurement',
      subtopicName: null,
    });
    expect(
      chosenTopicOf({ ...state, typedSubtopic: 'Security reviews' }, NEW_TOPIC, TOPIC_GROUPS),
    ).toEqual({
      kind: 'typed',
      topicName: 'Hospital procurement',
      subtopicName: 'Security reviews',
    });
  });

  it('labels a typed topic as a new topic, and a new subtopic of a main topic as a new subtopic', () => {
    const { card } = oneCard();

    const ownTopic = withChosenTopic(card, {
      kind: 'typed',
      topicName: 'Hospital procurement',
      subtopicName: null,
    });
    const ownSubtopic = withChosenTopic(card, {
      kind: 'typed',
      topicName: 'Sales',
      subtopicName: 'Hospital tenders',
    });
    const offered = oneCard(tidied({ topic: NEW_TOPIC })).card;

    expect(topicLabelOf(ownTopic, TOPIC_GROUPS)).toEqual({
      kind: 'new',
      topic: { broadName: 'Hospital procurement', specificName: 'Hospital procurement' },
      isNewTopic: true,
    });
    expect(topicLabelOf(ownSubtopic, TOPIC_GROUPS)).toEqual({
      kind: 'new',
      topic: { broadName: 'Sales', specificName: 'Hospital tenders' },
      isNewTopic: false,
    });
    expect(topicLabelOf(offered, TOPIC_GROUPS)).toEqual({
      kind: 'new',
      topic: { broadName: 'Talent and team', specificName: 'HR, payroll and benefits' },
      isNewTopic: false,
    });
  });

  it('starts a card the tidy step placed in "Something else" with no topic, open on the box', () => {
    const { card } = oneCard(tidied({ topic: { kind: 'placed', topic: SOMETHING_ELSE } }));

    expect(card.topic).toBeNull();
    expect(pickerStateOf(card.topic, card.tidied.topic, TOPIC_GROUPS)).toMatchObject({
      topic: SOMETHING_ELSE_VALUE,
      typedTopic: '',
    });
  });
});

describe('the final Submit', () => {
  it('is not possible until every card on screen has a who-sees-it choice', () => {
    const previews = toBoxPreviews([previewCard('a'), previewCard('b')], [box('a'), box('b')]);

    const oneChosen = withCard(previews, 'a-whole', (card) =>
      withSharingChoice(card, 'without_name'),
    );
    const bothChosen = withCard(oneChosen, 'b-whole', (card) =>
      withSharingChoice(card, 'volta_only'),
    );

    expect(areAllCardsFinished(previews)).toBe(false);
    expect(toNewBlockerInputs(oneChosen)).toBeNull();
    expect(areAllCardsFinished(bothChosen)).toBe(true);
    expect(toNewBlockerInputs(bothChosen)).toHaveLength(2);
  });

  it('is not possible while a card still reads "Topic: pick one"', () => {
    const { previews } = oneCard(tidied({ topic: NOT_SURE_BY_RULES }));

    const chosen = withCard(previews, 'a-whole', (card) => withSharingChoice(card, 'with_name'));

    expect(areAllCardsFinished(chosen)).toBe(false);
    expect(
      areAllCardsFinished(withCard(chosen, 'a-whole', (card) => withListedTopic(card, 'hiring'))),
    ).toBe(true);
  });

  it('asks only the cards on screen: a kept-as-one box needs one choice, not three', () => {
    const previews = withKeptAsOne(
      toBoxPreviews([previewCard('a', { split: SPLIT })], [box('a')]),
      'a',
      true,
    );

    const chosen = withCard(previews, 'a-whole', (card) => withSharingChoice(card, 'volta_only'));

    expect(toNewBlockerInputs(chosen)?.map((blocker) => blocker.id)).toEqual(['a-whole']);
  });

  it('is possible with no card at all: an update with no new blocker is still an update', () => {
    expect(areAllCardsFinished([])).toBe(true);
    expect(toNewBlockerInputs([])).toEqual([]);
  });

  it('sends what is on the card as the founder left it, and the tidy step’s marks as given', () => {
    const { previews } = oneCard(
      tidied({ anonymity: 'partly', isPersonal: true, topicCertainty: 'placed' }),
    );

    const finished = withCard(previews, 'a-whole', (card) => withSharingChoice(card, 'with_name'));

    expect(toNewBlockerInputs(finished)).toEqual([
      {
        id: 'a-whole',
        originalText: 'Acme Robotics has had our bid for five months.',
        headline: 'A large customer has had our bid for five months',
        wording: 'A large customer has had our bid for five months.',
        tookOut: ["a customer's name"],
        wouldHelp: 'how others got procurement moving again',
        topic: { kind: 'listed', topicId: 'b2b-enterprise', setBy: 'ai' },
        topicCertainty: 'placed',
        anonymity: 'partly',
        isPersonal: true,
        sharingChoice: 'with_name',
      },
    ]);
  });

  it('marks the anonymity as not checked once the founder’s own words are on the card', () => {
    const { previews } = oneCard(tidied({ anonymity: 'yes' }));

    const ownWords = withCard(previews, 'a-whole', (card) =>
      withSharingChoice(withOwnWords(card), 'without_name'),
    );

    expect(toNewBlockerInputs(ownWords)).toMatchObject([
      { wording: 'Acme Robotics has had our bid for five months.', anonymity: 'not_checked' },
    ]);
  });

  it('marks the anonymity as not checked once the description was edited by hand', () => {
    const { previews } = oneCard(tidied({ anonymity: 'yes' }));

    const edited = withCard(previews, 'a-whole', (card) =>
      withSharingChoice(withWording(card, 'Acme Robotics will not answer Priya.'), 'without_name'),
    );

    expect(toNewBlockerInputs(edited)).toMatchObject([
      { wording: 'Acme Robotics will not answer Priya.', anonymity: 'not_checked' },
    ]);
  });

  it('keeps the tidy step’s anonymity verdict when its wording is back on the card', () => {
    const { previews } = oneCard(tidied({ anonymity: 'yes' }));

    const restored = withCard(previews, 'a-whole', (card) =>
      withSharingChoice(
        withWording(withOwnWords(card), 'A large customer has had our bid for five months.'),
        'without_name',
      ),
    );

    expect(toNewBlockerInputs(restored)).toMatchObject([{ anonymity: 'yes' }]);
  });

  it('sends a split box as two blockers, each with its own part of the founder’s words', () => {
    const previews = toBoxPreviews([previewCard('a', { split: SPLIT })], [box('a')]);
    const finished = withCard(
      withCard(previews, 'a-first', (card) => withSharingChoice(card, 'volta_only')),
      'a-second',
      (card) => withSharingChoice(card, 'without_name'),
    );

    expect(
      toNewBlockerInputs(finished)?.map((blocker) => [blocker.id, blocker.originalText]),
    ).toEqual([
      ['a-first', 'First part.'],
      ['a-second', 'Second part.'],
    ]);
  });
});
