/**
 * What the preview cards and the feedback card say, rendered on the server from plain state (spec
 * 02 A2, A3.5, A4.4, A5.3, A6, B2, B3; spec 01 B-8, B-9, K-1; spec 08 S5, S8; ASSUMPTIONS
 * B1, B2, B3, B4, B9, B18; Laura 20 Nov, L1).
 *
 * These are the two screens a founder cannot reach without a tap, so `blockers-screens.test.ts`,
 * which renders each page as it first loads, never shows them. Here each is rendered directly
 * from the state the open page would hold: the cards after "Next", the feedback card after a
 * final status, and the warning after "Take down". What each tap does to that state is tested in
 * `src/features/blockers/card-state.test.ts` and `src/features/blockers/form-state.test.ts`. Nothing is saved here, and every person,
 * company and text is made up.
 */

import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { FounderIdentity } from '@/features/help';
import type { TidiedBlocker, TidyTopicResult } from '@/features/tidy';
import type { Topic, TopicGroup } from '@/features/topics';

import {
  shownCards,
  toBoxPreviews,
  withCard,
  withKeptAsOne,
  withSharingChoice,
  type BoxPreview,
} from '@/features/blockers/card-state';
import type { BlockerBox, StatusDraft } from '@/features/blockers/form-state';
import type { FinalStatus, PreviewCard, SharingChoice, StatusTap } from '@/features/blockers/types';

import { FeedbackCard } from '@/features/blockers/components/FeedbackCard';
import { OpenBlockerStatusItem } from '@/features/blockers/components/OpenBlockerStatusItem';
import { PreviewStep, type PreviewStepProps } from '@/features/blockers/components/PreviewStep';
import { TakeDownWarning } from '@/features/blockers/components/TakeDownWarning';

const OWN_WORDS = 'Acme Robotics ran a paid pilot with us. Their procurement team went quiet.';
const WORDING = 'We ran a paid pilot with a large customer. Their procurement team went quiet.';
const RECOGNITION_WARNING = 'In a small community, someone may still recognise this.';
const SHARING_BUTTONS = [
  'Only Volta',
  'Founders, without my name',
  'Founders, with my name and company',
];
const FINAL_STATUS_BUTTONS = ['Solved', "Solved with a founder's help", 'No longer a priority'];
const BLOCKER_ID = '5c0f6a0e-0000-4000-8000-0000000000b1';
const MEI: FounderIdentity = {
  personId: '5c0f6a0e-0000-4000-8000-000000000001',
  fullName: 'Mei Tanaka',
  companyName: 'Lumen Health',
};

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
const HIRING = topic('hiring', 'Talent and team', 'Hiring');
const SOMETHING_ELSE = topic('something-else', 'Something else', 'Something else', true);
const TOPIC_GROUPS: readonly TopicGroup[] = [
  { broadName: 'Sales', isCatchAll: false, topics: [B2B] },
  { broadName: 'Talent and team', isCatchAll: false, topics: [HIRING] },
  { broadName: 'Something else', isCatchAll: true, topics: [SOMETHING_ELSE] },
];

const NOT_SURE: TidyTopicResult = {
  kind: 'not_sure',
  reason: 'too_vague',
  guesses: [HIRING, B2B],
  guessedBy: 'ai',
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

/** The opening tag and words of the one button that reads exactly `label`. */
function buttonReading(markup: string, label: string): string {
  const buttons = markup.match(/<button\b[^>]*>.*?<\/button>/g) ?? [];
  const matching = buttons.filter((button) => wordsOf(button).trim() === label);
  const [button] = matching;
  if (button === undefined || matching.length > 1) {
    throw new Error(`Expected one button reading "${label}", found ${matching.length}.`);
  }
  return button;
}

function isSwitchedOff(button: string): boolean {
  return /^<button\b[^>]*\sdisabled=""/.test(button);
}

/** True when every text is in `words`, each after the one before it. */
function isInOrder(words: string, texts: readonly string[]): boolean {
  let from = 0;
  for (const text of texts) {
    const place = words.indexOf(text, from);
    if (place < 0) return false;
    from = place + text.length;
  }
  return true;
}

function tidied(overrides: Partial<TidiedBlocker> = {}): TidiedBlocker {
  return {
    ownWords: OWN_WORDS,
    headline: 'Enterprise buyer has gone quiet after a pilot',
    wording: WORDING,
    tookOut: ['your company name', "a customer's name"],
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
    text: OWN_WORDS,
    cardIds: { whole: `${name}-whole`, first: `${name}-first`, second: `${name}-second` },
  };
}

function previewCard(boxId: string, overrides: Partial<PreviewCard> = {}): PreviewCard {
  return { boxId, source: 'ai', asOne: tidied(), split: null, ...overrides };
}

/** The cards the open page holds after "Next": one box per name, each as `asOne` says. */
function previewsOf(cards: readonly PreviewCard[]): BoxPreview[] {
  return toBoxPreviews(
    cards,
    cards.map((card) => box(card.boxId)),
  );
}

/** The same cards with a who-sees-it choice made on every card on screen. */
function withEveryChoice(previews: readonly BoxPreview[], choice: SharingChoice): BoxPreview[] {
  return shownCards(previews).reduce<BoxPreview[]>(
    (current, shown) => withCard(current, shown.card.id, (card) => withSharingChoice(card, choice)),
    [...previews],
  );
}

function cardsStep(
  previews: readonly BoxPreview[],
  overrides: Partial<Omit<PreviewStepProps, 'cards'>> & { readonly notABlockerCount?: number } = {},
): string {
  const { notABlockerCount = 0, ...props } = overrides;
  return render(
    createElement(PreviewStep, {
      cards: { previews, topicGroups: TOPIC_GROUPS, notABlockerCount, madeFrom: 'the-boxes' },
      needsACard: false,
      isSaving: false,
      failure: null,
      onChangeCard: () => undefined,
      onKeepAsOne: () => undefined,
      onBack: () => undefined,
      onSubmit: () => undefined,
      ...props,
    }),
  );
}

describe('the cards that "Next" opens', () => {
  it('shows one card per new blocker, counted, with "Back" and then "Submit" under the cards', () => {
    const markup = cardsStep(previewsOf([previewCard('a'), previewCard('b')]));
    const words = wordsOf(markup);

    expect(isInOrder(words, ['New blocker 1 of 2', 'New blocker 2 of 2', 'Back', 'Submit'])).toBe(
      true,
    );
    expect(words).not.toContain('Next');
    // L1: "Submit" is the last button: nothing on the screen comes after it but the line that
    // says what is still missing.
    expect(markup.lastIndexOf('<button')).toBe(markup.indexOf(buttonReading(markup, 'Submit')));
  });

  it('lays a card out in the order of the draft', () => {
    const words = wordsOf(cardsStep(previewsOf([previewCard('a')])));

    expect(
      isInOrder(words, [
        'New blocker 1 of 1',
        'Topic: Sales › B2B and enterprise sales · Change',
        WORDING,
        "We took out: your company name, a customer's name.",
        'Use my own words',
        'Would help: how others got procurement moving again',
        'Tap any part to edit it.',
        'Who sees this?',
        ...SHARING_BUTTONS,
        "Seen by founders in Volta's residency. Not public. Your coach and Laura see your update as they do today.",
        "Once you share this, it can't be edited and who sees it can't be changed. You can take it down at any time.",
      ]),
    ).toBe(true);
  });

  it('shows no headline, and calls the text "Description" (30 Nov)', () => {
    const words = wordsOf(cardsStep(previewsOf([previewCard('a')])));

    expect(words).not.toContain('Enterprise buyer has gone quiet after a pilot');
    expect(words).not.toContain('Headline');
    expect(words).not.toContain('Edit: Wording');
    expect(words).toContain('Edit: Description');
  });

  it('draws the topic and subtopic as the card’s main line, bigger and bold (30 Nov)', () => {
    const markup = cardsStep(previewsOf([previewCard('a')]));

    expect(markup).toMatch(/class="[^"]*strong[^"]*">Sales<span/);
  });

  it('offers exactly the three who-sees-it buttons, with none pre-selected', () => {
    const markup = cardsStep(previewsOf([previewCard('a')]));

    const choices = markup.match(/<button\b[^>]*role="radio"[^>]*>.*?<\/button>/g) ?? [];
    expect(choices.map((choice) => wordsOf(choice).trim())).toEqual(SHARING_BUTTONS);
    expect(markup).not.toContain('aria-checked="true"');
  });

  it('keeps "Submit" switched off until every card has a choice, and says what is missing', () => {
    const previews = previewsOf([previewCard('a'), previewCard('b')]);
    const [first] = shownCards(previews);
    if (first === undefined) throw new Error('The test set up no card.');
    const oneChosen = withCard(previews, first.card.id, (card) =>
      withSharingChoice(card, 'volta_only'),
    );

    const none = cardsStep(previews);
    const one = cardsStep(oneChosen);
    const every = cardsStep(withEveryChoice(previews, 'volta_only'));

    expect(isSwitchedOff(buttonReading(none, 'Submit'))).toBe(true);
    expect(isSwitchedOff(buttonReading(one, 'Submit'))).toBe(true);
    expect(wordsOf(one)).toContain(
      'Choose a topic where one is missing, and who sees each blocker, to submit.',
    );
    expect(isSwitchedOff(buttonReading(every, 'Submit'))).toBe(false);
    expect(wordsOf(every)).not.toContain('to submit.');
    expect(isSwitchedOff(buttonReading(none, 'Back'))).toBe(false);
  });

  it('shows the choice a founder made as selected, and only that one', () => {
    const markup = cardsStep(withEveryChoice(previewsOf([previewCard('a')]), 'without_name'));

    const selected = markup.match(/<button\b[^>]*aria-checked="true"[^>]*>.*?<\/button>/g) ?? [];
    expect(selected.map((choice) => wordsOf(choice).trim())).toEqual(['Founders, without my name']);
  });

  it('reads "Topic: pick one" with the guesses when the tidy step was not sure, and cannot be submitted yet', () => {
    const previews = withEveryChoice(
      previewsOf([
        previewCard('a', { asOne: tidied({ topic: NOT_SURE, topicCertainty: 'not_sure' }) }),
      ]),
      'without_name',
    );

    const markup = cardsStep(previews);
    const words = wordsOf(markup);

    expect(
      isInOrder(words, [
        'Topic: pick one',
        'Talent and team › Hiring',
        'Sales › B2B and enterprise sales',
        'See all topics',
      ]),
    ).toBe(true);
    expect(isSwitchedOff(buttonReading(markup, 'Submit'))).toBe(true);
  });

  it('shows an offered new subtopic at once, like a current one, marked as a new subtopic', () => {
    const words = wordsOf(
      cardsStep(previewsOf([previewCard('a', { asOne: tidied({ topic: NEW_TOPIC }) })])),
    );

    expect(words).toContain(
      'Topic: Talent and team › HR, payroll and benefits New subtopic · Change',
    );
  });

  it('opens a card the tidy step placed in "Something else" on the box to type the topic', () => {
    const markup = cardsStep(
      previewsOf([
        previewCard('a', { asOne: tidied({ topic: { kind: 'placed', topic: SOMETHING_ELSE } }) }),
      ]),
    );
    const words = wordsOf(markup);

    expect(words).toContain('Topic: pick one');
    expect(words).toContain('Your topic');
    expect(markup).toMatch(/<option value="else:typed" selected="">Something else<\/option>/);
    expect(markup).not.toContain('>Subtopic<');
  });

  it('never shows the recognition warning, even when the tidy step asks for it (27 Nov)', () => {
    const notChecked = cardsStep(
      previewsOf([
        previewCard('a', {
          asOne: tidied({ anonymity: 'not_checked', showsRecognitionWarning: true }),
        }),
      ]),
    );

    expect(wordsOf(notChecked)).not.toContain(RECOGNITION_WARNING);
    expect(wordsOf(notChecked)).not.toMatch(/recognise/);
  });

  it('says there is no new blocker, and enables Submit at once, when "Next" had nothing to tidy', () => {
    const markup = cardsStep(previewsOf([]));

    expect(wordsOf(markup)).toContain('No new blockers to share this month.');
    expect(wordsOf(markup)).not.toContain('Check each new blocker');
    expect(markup).not.toMatch(/<button[^>]*disabled[^>]*>Submit</);
  });

  it('offers "Keep as one blocker" on the first card of a split only, and its undo once kept', () => {
    const split = previewsOf([
      previewCard('a', {
        split: [tidied({ wording: 'First problem.' }), tidied({ wording: 'Second problem.' })],
      }),
    ]);

    const asTwo = cardsStep(split);
    const asOne = cardsStep(withKeptAsOne(split, 'a', true));

    expect(
      isInOrder(wordsOf(asTwo), [
        'New blocker 1 of 2',
        'Keep as one blocker',
        'First problem',
        'New blocker 2 of 2',
        'Second problem',
      ]),
    ).toBe(true);
    expect(asTwo.match(/Keep as one blocker/g)).toHaveLength(1);
    expect(wordsOf(asOne)).toContain('New blocker 1 of 1');
    expect(wordsOf(asOne)).toContain('Show as two blockers');
    expect(wordsOf(asOne)).not.toContain('Keep as one blocker');
    expect(wordsOf(asOne)).not.toContain('Second problem');
  });

  it('leaves the "Would help" and "We took out" lines off a card that has neither', () => {
    const words = wordsOf(
      cardsStep(
        previewsOf([previewCard('a', { asOne: tidied({ wouldHelp: null, tookOut: [] }) })]),
      ),
    );

    expect(words).not.toContain('Would help');
    expect(words).not.toContain('We took out');
  });

  it('does not show the founder’s own words beside the wording', () => {
    const words = wordsOf(cardsStep(previewsOf([previewCard('a')])));

    expect(words).toContain(WORDING);
    expect(words).not.toContain('Acme Robotics');
  });

  it('has no input box until a part is tapped, and gives none of its controls a name', () => {
    const markup = cardsStep(previewsOf([previewCard('a'), previewCard('b')]));

    expect(markup).not.toMatch(/<(input|textarea|select)\b/);
    expect(markup).not.toMatch(/\sname="/);
  });

  it('is part of the page: no pop-up, no second preview and no "Share this"', () => {
    const markup = cardsStep(withEveryChoice(previewsOf([previewCard('a')]), 'with_name'));

    expect(markup).not.toMatch(/<dialog\b|role="(alert)?dialog"|aria-modal/);
    expect(markup).not.toContain('Share this');
    expect(markup).not.toContain('This is what founders will see');
    expect(markup).not.toMatch(/are you sure/i);
    expect(markup).not.toMatch(/<a\b/);
  });

  it('shows the message of a failed save with every card and choice still there', () => {
    const previews = withEveryChoice(previewsOf([previewCard('a'), previewCard('b')]), 'with_name');
    const message = 'Something went wrong and nothing was saved. Please press Submit again.';

    const markup = cardsStep(previews, { failure: message });

    expect(markup).toMatch(/role="alert"/);
    expect(wordsOf(markup)).toContain(message);
    expect(markup.match(/aria-checked="true"/g)).toHaveLength(2);
    expect(isSwitchedOff(buttonReading(markup, 'Submit'))).toBe(false);
  });

  it('lets nothing be pressed or changed while the save is running', () => {
    const markup = cardsStep(withEveryChoice(previewsOf([previewCard('a')]), 'with_name'), {
      isSaving: true,
    });

    const buttons = markup.match(/<button\b[^>]*>/g) ?? [];
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons.every((button) => button.includes(' disabled=""'))).toBe(true);
  });

  it('says so when a box did not read as a blocker, and still lets the update go in without a card', () => {
    const onTheForm = cardsStep([], { notABlockerCount: 1 });
    const onTheAddPage = cardsStep([], { notABlockerCount: 1, needsACard: true });

    expect(wordsOf(onTheForm)).toContain(
      'One box did not read as a blocker, so nothing will be posted from it. Go back if that is wrong.',
    );
    expect(isSwitchedOff(buttonReading(onTheForm, 'Submit'))).toBe(false);
    expect(isSwitchedOff(buttonReading(onTheAddPage, 'Submit'))).toBe(true);
  });
});

describe('the feedback card', () => {
  /** The card as the page opens it: with the final status whose button was pressed. */
  function feedbackCard(
    status: FinalStatus,
    written: Partial<Pick<StatusDraft, 'whatHelped' | 'share' | 'helpedByPersonId'>> = {},
    helpers: readonly FounderIdentity[] = [MEI],
    failure: string | null = null,
  ): string {
    const draft: StatusDraft = {
      blockerId: BLOCKER_ID,
      tapId: '5c0f6a0e-0000-4000-8000-0000000000a1',
      status,
      whatHelped: '',
      share: null,
      helpedByPersonId: null,
      ...written,
    };
    return render(
      createElement(FeedbackCard, {
        draft,
        status,
        helpers,
        isSaving: false,
        failure,
        onChange: () => undefined,
        onSave: () => undefined,
        onCancel: () => undefined,
      }),
    );
  }

  it('offers the three final statuses and never "Still stuck"', () => {
    const markup = feedbackCard('solved');

    const choices = markup.match(/<button\b[^>]*role="radio"[^>]*>.*?<\/button>/g) ?? [];
    expect(choices.map((choice) => wordsOf(choice).trim())).toEqual(FINAL_STATUS_BUTTONS);
    expect(wordsOf(markup)).not.toContain('Still stuck');
  });

  it('opens with the status whose button was pressed already picked, ready to save or cancel', () => {
    const markup = feedbackCard('no_longer_priority');

    const selected = markup.match(/<button\b[^>]*aria-checked="true"[^>]*>.*?<\/button>/g) ?? [];
    expect(selected.map((choice) => wordsOf(choice).trim())).toEqual(['No longer a priority']);
    expect(isSwitchedOff(buttonReading(markup, 'Save'))).toBe(false);
    expect(isSwitchedOff(buttonReading(markup, 'Cancel'))).toBe(false);
  });

  it('offers the optional "What helped?" line with the two solved statuses only', () => {
    const solved = wordsOf(feedbackCard('solved'));
    const withHelp = wordsOf(feedbackCard('solved_with_help'));
    const dropped = feedbackCard('no_longer_priority');

    // Spec 09 Part A step 7 writes the mark in brackets: "what helped? (optional)".
    expect(solved).toContain('What helped? (optional)');
    expect(withHelp).toContain('What helped?');
    expect(dropped).not.toContain('What helped?');
    expect(dropped).not.toMatch(/<(textarea|select)\b/);
  });

  it('never makes the "What helped?" line required', () => {
    const markup = feedbackCard('solved');

    expect(markup).not.toMatch(/\srequired\b/);
    expect(isSwitchedOff(buttonReading(markup, 'Save'))).toBe(false);
  });

  it('asks who helped only with "Solved with a founder’s help", from the founders who helped', () => {
    const withHelp = feedbackCard('solved_with_help');
    const solved = feedbackCard('solved');
    const nobodyHelped = feedbackCard('solved_with_help', {}, []);

    expect(wordsOf(withHelp)).toContain('Who helped?');
    const options = (withHelp.match(/<option\b[^>]*>.*?<\/option>/g) ?? []).map((option) =>
      wordsOf(option).trim(),
    );
    expect(options).toEqual(["I'd rather not say", 'Mei Tanaka, Lumen Health']);
    expect(wordsOf(solved)).not.toContain('Who helped?');
    expect(wordsOf(nobodyHelped)).not.toContain('Who helped?');
  });

  it('asks whether to share the line only once one is written, with neither answer pre-selected', () => {
    const empty = wordsOf(feedbackCard('solved'));
    const written = feedbackCard('solved', { whatHelped: 'Asked for a smaller order.' });

    expect(empty).not.toContain('Share this line with other founders?');
    expect(
      isInOrder(wordsOf(written), [
        'Share this line with other founders?',
        'Share it with founders',
        'Keep it',
      ]),
    ).toBe(true);
    // The status is the one thing selected: the share choice has no default (spec 01 K-1).
    const selected = written.match(/<button\b[^>]*aria-checked="true"[^>]*>.*?<\/button>/g) ?? [];
    expect(selected.map((choice) => wordsOf(choice).trim())).toEqual(['Solved']);
  });

  it('shows the message of a failed save and keeps what was picked and written', () => {
    const message = 'Something went wrong and nothing was saved. Please try again.';

    const markup = feedbackCard(
      'solved',
      { whatHelped: 'Asked for a smaller order.', share: 'keep' },
      [MEI],
      message,
    );

    expect(markup).toMatch(/role="alert"/);
    expect(wordsOf(markup)).toContain(message);
    expect(markup).toContain('Asked for a smaller order.');
    expect(isSwitchedOff(buttonReading(markup, 'Save'))).toBe(false);
  });

  it('gives none of its controls a name', () => {
    const markup = feedbackCard('solved_with_help', {
      whatHelped: 'Asked for a smaller order.',
    });

    expect(markup).not.toMatch(/\sname="/);
  });
});

describe('the warning "Take down" opens (B18)', () => {
  function warning(failure: string | null = null, isWorking = false): string {
    return render(
      createElement(TakeDownWarning, {
        isWorking,
        failure,
        onConfirm: () => undefined,
        onKeep: () => undefined,
      }),
    );
  }

  it('says what will go and that it cannot be undone, then offers "Take down" and "Keep it"', () => {
    const markup = warning();
    const words = wordsOf(markup);

    expect(
      isInOrder(words, [
        'Take this blocker down?',
        "It will be removed everywhere: from the help board, from your past blockers and from Volta's dashboard.",
        'Any reply or call offer on it is removed too.',
        'This cannot be undone.',
        'Take down',
        'Keep it',
      ]),
    ).toBe(true);
    const buttons = (markup.match(/<button\b[^>]*>.*?<\/button>/g) ?? []).map((button) =>
      wordsOf(button).trim(),
    );
    expect(buttons).toEqual(['Take down', 'Keep it']);
  });

  it('asks for no status and no writing: taking down is not a way to close a blocker', () => {
    const markup = warning();

    expect(markup).not.toMatch(/<(input|textarea|select)\b/);
    expect(markup).not.toContain('role="radio"');
    for (const label of FINAL_STATUS_BUTTONS) expect(wordsOf(markup)).not.toContain(label);
  });

  it('shows the message of a take-down that failed and keeps both buttons', () => {
    const message = 'Something went wrong and the blocker was not taken down. Please try again.';

    const markup = warning(message);

    expect(markup).toMatch(/role="alert"/);
    expect(wordsOf(markup)).toContain(message);
    expect(isSwitchedOff(buttonReading(markup, 'Take down'))).toBe(false);
    expect(isSwitchedOff(buttonReading(markup, 'Keep it'))).toBe(false);
  });

  it('switches both buttons off while the blocker is being taken down', () => {
    const markup = warning(null, true);

    const buttons = markup.match(/<button\b[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(2);
    expect(buttons.every((button) => button.includes(' disabled=""'))).toBe(true);
    expect(wordsOf(markup)).toContain('Taking it down…');
  });
});

describe('an open blocker on the monthly form, once a status is picked', () => {
  function statusItem(status: StatusTap | null, isStatusMissing = false): string {
    return render(
      createElement(OpenBlockerStatusItem, {
        blocker: {
          blockerId: BLOCKER_ID,
          headline: 'Enterprise buyer has gone quiet after a pilot',
          topic: { id: B2B.id, broadName: B2B.broadName, specificName: B2B.specificName },
          postedAt: new Date('2026-10-12T15:00:00.000Z'),
          needsStatusTap: true,
          helpers: [MEI],
        },
        draft: {
          blockerId: BLOCKER_ID,
          tapId: '5c0f6a0e-0000-4000-8000-0000000000a1',
          status,
          whatHelped: '',
          share: null,
          helpedByPersonId: null,
        },
        isStatusMissing,
        isDisabled: false,
        onChange: () => undefined,
      }),
    );
  }

  it('asks for nothing more after "Still stuck": the blocker stays open with no writing', () => {
    const markup = statusItem('still_stuck');

    expect(markup).not.toMatch(/<(input|textarea|select)\b/);
    expect(wordsOf(markup)).not.toContain('What helped?');
  });

  it('offers "What helped?" and who helped after "Solved with a founder’s help"', () => {
    const words = wordsOf(statusItem('solved_with_help'));

    expect(isInOrder(words, ['Who helped?', 'Mei Tanaka, Lumen Health', 'What helped?'])).toBe(
      true,
    );
  });

  it('marks a blocker that still needs its status once the form’s button was pressed', () => {
    const untouched = statusItem(null);
    const pressed = statusItem(null, true);

    expect(wordsOf(untouched)).not.toContain('Choose one of the four.');
    expect(pressed).toMatch(/role="alert"/);
    expect(wordsOf(pressed)).toContain('Choose one of the four.');
  });
});
