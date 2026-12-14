/**
 * The preview cards as the open page holds them between "Next" and the last "Submit" (spec 02
 * A2, A3, A5, A6, B3, D2; spec 08 S4, S5, S9; ASSUMPTIONS B1, B2, B3, B9; Laura 20 Nov, L1).
 *
 * Pure, with type-only imports from other features: safe in a Client Component. A card lives in
 * React state only. It has no address, and nothing of it is saved, logged or put in browser
 * storage until the founder's final Submit (privacy rule 5).
 *
 * A box that holds two problems keeps BOTH versions here, the one card and the two, each with
 * its own edits and its own choice, so "Keep as one blocker" and its undo are one tap each and
 * lose nothing (spec 02 A2.2; B9).
 */

import type { TopicRef } from '@/features/board';
import type { Anonymity, TidiedBlocker, TidyTopicResult, TopicSetBy } from '@/features/tidy';
import type { Topic, TopicGroup } from '@/features/topics';
import { headlineOf } from '@/lib/headline';

import type { BlockerBox } from './form-state';
import type { ChosenTopic, NewBlockerInput, PreviewCard, SharingChoice } from './types';

/** Which wording is on the card: the tidy step's, or the founder's own words (spec 02 A6.6). */
export type WordingSource = 'suggested' | 'own_words';

/** One preview card as the founder has left it so far. */
export interface CardDraft {
  /** The id the blocker is saved under, made in the page with its box (spec 08 S9). */
  readonly id: string;
  /** What the tidy step made of the text. Never changed: the edits sit beside it. */
  readonly tidied: TidiedBlocker;
  /**
   * The description, as the card's "Description" part shows it. There is no headline on the
   * card (Preksha 30 Nov): the one posted is cut from this (`toNewBlockerInput`).
   */
  readonly wording: string;
  readonly wordingSource: WordingSource;
  /** The optional "Would help" line (B3); null when there is none. */
  readonly wouldHelp: string | null;
  /**
   * Null while the card reads "Topic: pick one" (spec 02 A3.5), or while "Something else" is
   * chosen and nothing is typed yet (30 Nov).
   */
  readonly topic: ChosenTopic | null;
  /** B1: null until the founder taps one of the three buttons. There is no default. */
  readonly sharingChoice: SharingChoice | null;
}

/** One box's cards: as one blocker, and as two when the tidy step found two problems (B9). */
export interface BoxPreview {
  readonly boxId: string;
  readonly whole: CardDraft;
  /** Null when the box holds one problem, or when two cards would not fit under the cap. */
  readonly halves: readonly [CardDraft, CardDraft] | null;
  /** True once the founder tapped "Keep as one blocker". Means nothing without `halves`. */
  readonly isKeptAsOne: boolean;
}

/**
 * The topic a card starts with (spec 02 A3.2, A3.5, A4.4): the one the tidy step placed, the new
 * subtopic it offered, or none yet when it was not sure. Since 30 Nov "Something else" means
 * "type the topic": a card the tidy step placed there starts with none, and the founder types it.
 */
function startingTopic(result: TidyTopicResult): ChosenTopic | null {
  switch (result.kind) {
    case 'placed':
      return result.topic.isCatchAll
        ? null
        : { kind: 'listed', topicId: result.topic.id, setBy: 'ai' };
    case 'nothing_fits':
      return { kind: 'offered_new', offerToken: result.offerToken };
    case 'not_sure':
      return null;
  }
}

function toCardDraft(id: string, tidied: TidiedBlocker): CardDraft {
  return {
    id,
    tidied,
    wording: tidied.wording,
    wordingSource: 'suggested',
    wouldHelp: tidied.wouldHelp,
    topic: startingTopic(tidied.topic),
    sharingChoice: null,
  };
}

/**
 * Turns what the preview gave back into the page's cards, one entry per box that holds a
 * blocker, in the order of the boxes. Each card takes its id from its box.
 *
 * A preview card whose box is no longer on the form is left out: it cannot be saved under an id
 * the page made.
 */
export function toBoxPreviews(
  cards: readonly PreviewCard[],
  boxes: readonly BlockerBox[],
): BoxPreview[] {
  const boxesById = new Map(boxes.map((box) => [box.boxId, box]));
  return cards.flatMap((card) => {
    const box = boxesById.get(card.boxId);
    if (box === undefined) return [];
    const halves: readonly [CardDraft, CardDraft] | null =
      card.split === null
        ? null
        : [
            toCardDraft(box.cardIds.first, card.split[0]),
            toCardDraft(box.cardIds.second, card.split[1]),
          ];
    return [
      {
        boxId: card.boxId,
        whole: toCardDraft(box.cardIds.whole, card.asOne),
        halves,
        isKeptAsOne: false,
      },
    ];
  });
}

/** One card as it is shown, with where it sits in its box. */
export interface ShownCard {
  readonly card: CardDraft;
  readonly boxId: string;
  /** `first` carries "Keep as one blocker"; `kept_as_one` carries its undo (spec 02 A2.2). */
  readonly place: 'only' | 'first' | 'second' | 'kept_as_one';
}

/** Spec 02 A6.1: the cards on screen, in order: one per new blocker. */
export function shownCards(previews: readonly BoxPreview[]): ShownCard[] {
  return previews.flatMap((preview): ShownCard[] => {
    const { boxId } = preview;
    if (preview.halves === null) return [{ card: preview.whole, boxId, place: 'only' }];
    if (preview.isKeptAsOne) return [{ card: preview.whole, boxId, place: 'kept_as_one' }];
    return [
      { card: preview.halves[0], boxId, place: 'first' },
      { card: preview.halves[1], boxId, place: 'second' },
    ];
  });
}

/** Spec 02 A2.2: one tap keeps a box as one blocker; one tap shows it as two again. */
export function withKeptAsOne(
  previews: readonly BoxPreview[],
  boxId: string,
  isKeptAsOne: boolean,
): BoxPreview[] {
  return previews.map((preview) =>
    preview.boxId === boxId ? { ...preview, isKeptAsOne } : preview,
  );
}

/** Returns the previews with one card replaced by `change(card)`, wherever that card sits. */
export function withCard(
  previews: readonly BoxPreview[],
  cardId: string,
  change: (card: CardDraft) => CardDraft,
): BoxPreview[] {
  const apply = (card: CardDraft): CardDraft => (card.id === cardId ? change(card) : card);
  return previews.map((preview) => ({
    ...preview,
    whole: apply(preview.whole),
    halves: preview.halves === null ? null : [apply(preview.halves[0]), apply(preview.halves[1])],
  }));
}

/**
 * Spec 02 A6.3, A6.6: the description (the drafts' "wording") as edited by hand. A blank edit
 * leaves the card as it was.
 */
export function withWording(card: CardDraft, text: string): CardDraft {
  const wording = text.trim();
  return wording === '' ? card : { ...card, wording };
}

/** B3: the optional "Would help" line as edited. Blank takes the line off the card. */
export function withWouldHelp(card: CardDraft, text: string): CardDraft {
  const wouldHelp = text.trim();
  return { ...card, wouldHelp: wouldHelp === '' ? null : wouldHelp };
}

/** Spec 02 A6.6: one tap swaps the wording for exactly what the founder typed. */
export function withOwnWords(card: CardDraft): CardDraft {
  return { ...card, wording: card.tidied.ownWords, wordingSource: 'own_words' };
}

/** True while the wording on the card is not, word for word, what the founder typed. */
export function canUseOwnWords(card: CardDraft): boolean {
  return card.wording !== card.tidied.ownWords;
}

/**
 * "We took out: …" for the card as it stands (spec 02 A6.7).
 *
 * Not in the drafts: after "Use my own words" the list is empty. The line says what was taken
 * out of the wording, and nothing was taken out of the founder's own words.
 */
export function tookOutOf(card: CardDraft): readonly string[] {
  return card.wordingSource === 'own_words' ? [] : card.tidied.tookOut;
}

/**
 * Who set a listed topic, for `topic_set_by` (see `ChosenTopic`): `ai` when it is the topic the
 * tidy step placed, `rules` when it is one of the word rules' guesses, `founder` for anything
 * else the founder picked.
 */
function setByFor(result: TidyTopicResult, topicId: string): TopicSetBy {
  if (result.kind === 'placed') return result.topic.id === topicId ? 'ai' : 'founder';
  if (result.kind === 'not_sure' && result.guessedBy === 'rules') {
    return result.guesses.some((guess) => guess.id === topicId) ? 'rules' : 'founder';
  }
  return 'founder';
}

/** Spec 02 A3.4, A3.5: the card with a topic from the list: a guess, or one behind "Change". */
export function withListedTopic(card: CardDraft, topicId: string): CardDraft {
  return {
    ...card,
    topic: { kind: 'listed', topicId, setBy: setByFor(card.tidied.topic, topicId) },
  };
}

/**
 * The card with the topic the two lists behind "Change" add up to (`chosenTopicOf` in
 * `topic-options.ts`), or with none while they are not complete (30 Nov). A subtopic from the
 * list is given its `setBy` here, as for a guess.
 */
export function withChosenTopic(card: CardDraft, topic: ChosenTopic | null): CardDraft {
  if (topic?.kind === 'listed') return withListedTopic(card, topic.topicId);
  return { ...card, topic };
}

/** B1: the card with one of the three who-sees-it buttons selected. Changeable until Submit. */
export function withSharingChoice(card: CardDraft, sharingChoice: SharingChoice): CardDraft {
  return { ...card, sharingChoice };
}

/** The topic on a card, as its label shows it. */
export type CardTopicLabel =
  /** "Topic: pick one" (spec 02 A3.5). */
  | { readonly kind: 'pick_one' }
  /** A subtopic on the main list. */
  | { readonly kind: 'listed'; readonly topic: TopicRef }
  /**
   * Something new: the subtopic the tidy step offered (spec 02 A4.4), or a topic or subtopic the
   * founder typed (30 Nov). `isNewTopic` is true when the topic itself is not on the main list;
   * a new topic with no subtopic is its own subtopic.
   */
  | {
      readonly kind: 'new';
      readonly topic: Omit<TopicRef, 'id'>;
      readonly isNewTopic: boolean;
    };

/** Every topic a card can name: the list behind "Change", and what the tidy step returned. */
function knownTopics(result: TidyTopicResult, topicGroups: readonly TopicGroup[]): Topic[] {
  const fromList = topicGroups.flatMap((group) => group.topics);
  if (result.kind === 'placed') return [...fromList, result.topic];
  if (result.kind === 'not_sure') return [...fromList, ...result.guesses];
  return result.closestTopic === null ? fromList : [...fromList, result.closestTopic];
}

/** Works out what a card's topic label says (spec 02 A3.3, B2). */
export function topicLabelOf(card: CardDraft, topicGroups: readonly TopicGroup[]): CardTopicLabel {
  const result = card.tidied.topic;
  if (card.topic === null) return { kind: 'pick_one' };
  if (card.topic.kind === 'offered_new') {
    // An offer only ever comes from a `nothing_fits` result; anything else has no name to show.
    if (result.kind !== 'nothing_fits') return { kind: 'pick_one' };
    const { broadName, specificName } = result.proposal;
    return { kind: 'new', topic: { broadName, specificName }, isNewTopic: false };
  }
  if (card.topic.kind === 'typed') {
    const { topicName, subtopicName } = card.topic;
    const wanted = topicName.trim().replace(/\s+/g, ' ').toLowerCase();
    const listed = topicGroups.find(
      (group) => !group.isCatchAll && group.broadName.toLowerCase() === wanted,
    );
    return {
      kind: 'new',
      topic: { broadName: listed?.broadName ?? topicName, specificName: subtopicName ?? topicName },
      isNewTopic: listed === undefined,
    };
  }
  const { topicId } = card.topic;
  const topic = knownTopics(result, topicGroups).find((known) => known.id === topicId);
  if (topic === undefined) return { kind: 'pick_one' };
  return {
    kind: 'listed',
    topic: { id: topic.id, broadName: topic.broadName, specificName: topic.specificName },
  };
}

/**
 * B1, spec 02 A5.3: a card is finished once it has a topic and one of the three choices. The
 * final Submit is enabled only when every card on screen is finished (B2).
 */
export function isCardFinished(card: CardDraft): boolean {
  return card.topic !== null && card.sharingChoice !== null;
}

/** True when every card on screen is finished. True for no cards at all. */
export function areAllCardsFinished(previews: readonly BoxPreview[]): boolean {
  return shownCards(previews).every((shown) => isCardFinished(shown.card));
}

/**
 * The `anonymity` mark saved with a card as it stands.
 *
 * The tidy step's verdict is about ITS wording. Once the founder has put their own words on the
 * card ("Use my own words") or edited the description by hand, nothing has judged the text that
 * will be posted, so the mark is `not_checked`: never "yes, this is anonymous" for words the
 * tidy step did not write.
 */
function anonymityOf(card: CardDraft): Anonymity {
  return card.wording === card.tidied.wording ? card.tidied.anonymity : 'not_checked';
}

/**
 * Spec 02 A6.10: what is posted is what is on the card, as the founder left it.
 *
 * The headline is cut from the description's first sentence (Preksha 30 Nov): the card shows no
 * headline, so the one the board and the weekly email show is words the founder saw. The tidy
 * step's own headline is not used.
 *
 * @returns the save's input for one card, or null while the card is not finished.
 */
function toNewBlockerInput(card: CardDraft): NewBlockerInput | null {
  if (card.topic === null || card.sharingChoice === null) return null;
  return {
    id: card.id,
    originalText: card.tidied.ownWords,
    headline: headlineOf(card.wording),
    wording: card.wording,
    tookOut: tookOutOf(card),
    wouldHelp: card.wouldHelp,
    topic: card.topic,
    topicCertainty: card.tidied.topicCertainty,
    anonymity: anonymityOf(card),
    isPersonal: card.tidied.isPersonal,
    sharingChoice: card.sharingChoice,
  };
}

/**
 * Builds the new blockers of the final save from the cards on screen, in their order.
 *
 * @returns null while any card on screen is unfinished: there is no way round the card (spec 02
 *   A5.11).
 */
export function toNewBlockerInputs(previews: readonly BoxPreview[]): NewBlockerInput[] | null {
  const inputs: NewBlockerInput[] = [];
  for (const shown of shownCards(previews)) {
    const input = toNewBlockerInput(shown.card);
    if (input === null) return null;
    inputs.push(input);
  }
  return inputs;
}
