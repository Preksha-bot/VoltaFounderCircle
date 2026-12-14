/**
 * What "This helped" looks like on an answer in Find help, rendered on the server from plain
 * data (Preksha, 30 Nov; ASSUMPTIONS F7): the pressed state, the count and its wording, and no
 * button on an answer from the founder's own company.
 *
 * Who may press it, and what the count is, is tested against the database in
 * `tests/integration/board/this-helped.test.ts`. The Server Actions are replaced: nothing is
 * saved here. What the button shows while a press is saved is `src/features/board/this-helped.test.ts`.
 */

import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import type { AnswerHelpfulMarks, SharedAnswer } from '@/features/board/types';

import { HelpfulCountLine } from '@/features/board/components/HelpfulCountLine';
import { SharedAnswerItem } from '@/features/board/components/SharedAnswerItem';
import { ThisHelpedButton } from '@/features/board/components/ThisHelpedButton';

vi.mock('@/features/board/actions', () => ({
  markAnswerHelpfulAction: vi.fn(),
  removeBeenThereAction: vi.fn(),
  tapBeenThereAction: vi.fn(),
}));

const NOW = new Date('2026-11-20T15:00:00.000Z');
const ANSWER_ID = 'bbbbbbbb-0000-4000-8000-000000000001';

const ANSWER: SharedAnswer = {
  answerId: ANSWER_ID,
  whatHelped: 'Offered a smaller first order to get past the freeze.',
  topic: { id: 'first-customer', broadName: 'Sales', specificName: 'First paying customer' },
  sharedOn: '2026-11-19',
};

function render(element: ReactElement): string {
  return renderToStaticMarkup(element).replaceAll('&#x27;', "'").replaceAll('&quot;', '"');
}

/** The words of the markup alone, with every tag taken out. */
function wordsOf(markup: string): string {
  return markup.replace(/<[^>]+>/g, '');
}

function renderButton(isMarkedByMe: boolean, count: number): string {
  return render(
    createElement(ThisHelpedButton, { answerId: ANSWER_ID, isMarkedByMe, count, onSaved: vi.fn() }),
  );
}

function renderAnswer(helpful: AnswerHelpfulMarks): string {
  return render(
    createElement(SharedAnswerItem, { answer: ANSWER, helpful, onHelpfulSaved: vi.fn(), now: NOW }),
  );
}

/** The one `<button>` tag of the markup. */
function buttonTag(markup: string): string {
  const tags = markup.match(/<button[^>]*>/g) ?? [];
  if (tags.length !== 1) throw new Error(`Expected one <button>, found ${tags.length}.`);
  return tags[0] ?? '';
}

describe('ThisHelpedButton', () => {
  it('is a real button that says "This helped", with a thumb', () => {
    const markup = renderButton(false, 0);

    expect(buttonTag(markup)).toContain('type="button"');
    expect(wordsOf(markup)).toBe('This helped');
    expect(markup).toMatch(/<button[^>]*><svg[^>]*aria-hidden="true"/);
  });

  it('says it is not pressed when the founder’s mark is not on the answer', () => {
    expect(buttonTag(renderButton(false, 2))).toContain('aria-pressed="false"');
  });

  it('says it is pressed when the founder’s mark is on the answer', () => {
    expect(buttonTag(renderButton(true, 2))).toContain('aria-pressed="true"');
  });

  it('shows no number while nobody has marked the answer', () => {
    const markup = renderButton(false, 0);

    expect(wordsOf(markup)).not.toMatch(/\d/);
    expect(markup).not.toContain('found this helpful');
  });

  it('shows the count after the words, and says it in words to a screen reader', () => {
    const markup = renderButton(false, 3);

    expect(markup).toMatch(/This helped<\/span><span[^>]*aria-hidden="true"[^>]*>3<\/span>/);
    expect(wordsOf(markup)).toContain(', 3 founders found this helpful');
  });

  it('says "founder" for one and "founders" for more', () => {
    expect(wordsOf(renderButton(true, 1))).toContain(', 1 founder found this helpful');
    expect(wordsOf(renderButton(true, 2))).toContain(', 2 founders found this helpful');
  });

  it('names nobody: the founder’s own mark shows only as the pressed state and the number', () => {
    const markup = renderButton(true, 1);

    expect(wordsOf(markup)).toBe('This helped1, 1 founder found this helpful');
  });
});

describe('HelpfulCountLine', () => {
  it('says how many founders found the answer helpful', () => {
    expect(wordsOf(render(createElement(HelpfulCountLine, { count: 4 })))).toBe(
      ' 4 founders found this helpful',
    );
  });

  it('shows nothing at 0', () => {
    expect(render(createElement(HelpfulCountLine, { count: 0 }))).toBe('');
  });
});

describe('an answer in Find help', () => {
  it('has "This helped" on another company’s answer', () => {
    const markup = renderAnswer({ kind: 'can_mark', count: 2, isMarkedByMe: true });

    expect(buttonTag(markup)).toContain('aria-pressed="true"');
    expect(markup).toContain('Shared yesterday');
  });

  it('has no button on the founder’s own company’s answer, only the count', () => {
    const markup = renderAnswer({ kind: 'own_company', count: 3 });

    expect(markup).not.toContain('<button');
    expect(markup).not.toContain('aria-pressed');
    expect(wordsOf(markup)).toContain('3 founders found this helpful');
  });

  it('shows nothing of "This helped" on the founder’s own company’s answer that nobody marked', () => {
    const markup = renderAnswer({ kind: 'own_company', count: 0 });

    expect(markup).not.toContain('<button');
    expect(markup).not.toContain('helpful');
    expect(markup).not.toContain('This helped');
  });
});
