/**
 * Tests for the headline cut from a first sentence (ASSUMPTIONS B8, C8), for the headline
 * posted with a blocker, which is cut from its description (Preksha 30 Nov), and for what is
 * left of the description to show under that headline (B20; Preksha 11 Dec).
 */

import { describe, expect, it } from 'vitest';

import {
  cutHeadline,
  cutToLength,
  descriptionAfterHeadline,
  firstSentenceOf,
  headlineOf,
} from '@/lib/headline';
import { MAX_HEADLINE_LENGTH } from '@/lib/limits';

describe('cutting a headline from the first sentence (C8)', () => {
  it('takes the first sentence, without the full stop that ends it', () => {
    expect(cutHeadline('Cash is tight before big orders. We pay weeks ahead.')).toBe(
      'Cash is tight before big orders',
    );
  });

  it('keeps a question mark, which is part of what the sentence says', () => {
    expect(cutHeadline('When should we add a paid tier? Worried about it.')).toBe(
      'When should we add a paid tier?',
    );
  });

  it('does not end the sentence at a full stop inside a number', () => {
    expect(firstSentenceOf('Reviews are up to 4.6 this month. Good.')).toBe(
      'Reviews are up to 4.6 this month',
    );
  });

  it('takes the first line when the text has no sentence end', () => {
    expect(cutHeadline('everything is slow\nand more')).toBe('everything is slow');
  });

  it('cuts a long sentence at a whole word, ends it in "…" and stays within 120 characters', () => {
    const sentence = `${'We keep losing deals at the very last step of the process '.repeat(4)}again.`;
    const headline = cutHeadline(sentence);

    expect(headline.length).toBeLessThanOrEqual(MAX_HEADLINE_LENGTH);
    expect(headline.endsWith('…')).toBe(true);
    expect(sentence.startsWith(headline.slice(0, -1))).toBe(true);
    expect(sentence.charAt(headline.length - 1)).toBe(' ');
  });

  it('gives nothing when there is nothing to cut a headline from', () => {
    expect(cutHeadline('   ')).toBe('');
    expect(cutHeadline('...')).toBe('');
  });

  it('returns a text that already fits as it is', () => {
    expect(cutToLength('Short enough', 20)).toBe('Short enough');
  });

  it('cuts one long unbroken word at the limit', () => {
    expect(cutToLength('a'.repeat(30), 10)).toBe(`${'a'.repeat(9)}…`);
  });

  it('keeps the last word when it ends exactly where the room does', () => {
    expect(cutToLength('aaaa bbbb cccc', 10)).toBe('aaaa bbbb…');
  });

  it('drops a last word that does not fit whole', () => {
    expect(cutToLength('aaaa bbbbb cccc', 10)).toBe('aaaa…');
  });

  it('never cuts through the middle of a two-unit character', () => {
    const cut = cutToLength('😀'.repeat(20), 10);
    expect(cut).toBe(`${'😀'.repeat(4)}…`);
    expect(cut.isWellFormed()).toBe(true);
  });
});

describe('the headline posted with a blocker (30 Nov)', () => {
  it('is the first sentence of the description', () => {
    expect(headlineOf('Our buyer stopped replying. We sent the contract in May.')).toBe(
      'Our buyer stopped replying',
    );
  });

  it('is never empty: a description of full stops only is its own headline', () => {
    expect(headlineOf('...')).toBe('...');
  });

  it('stays within 120 characters however long the description is', () => {
    expect(headlineOf('word '.repeat(80)).length).toBeLessThanOrEqual(MAX_HEADLINE_LENGTH);
  });
});

describe('the description shown under its headline (B20)', () => {
  const LONG_SENTENCE = `${'We keep losing deals at the very last step of the process '.repeat(4)}again.`;

  /** The letters and digits of a text, in order, on one line: what "no word lost" is checked on. */
  function wordsOf(text: string): string {
    return text
      .replace(/[^\p{L}\p{N}\s]/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  it('shows nothing under a headline that is the whole description', () => {
    const description =
      'My customers are moving to other faster services and leaving the platform.';

    expect(descriptionAfterHeadline(headlineOf(description), description)).toBeNull();
  });

  it('ignores the end mark and the spacing when it compares the two', () => {
    expect(
      descriptionAfterHeadline('Why did the buyer go quiet?', '  Why did  the buyer go quiet?  \n'),
    ).toBeNull();
    expect(descriptionAfterHeadline('The buyer went quiet', 'The buyer went quiet!  ')).toBeNull();
    expect(descriptionAfterHeadline('The buyer went quiet. ', 'The buyer went quiet')).toBeNull();
  });

  it('shows nothing under a headline of full stops only, which is its own description', () => {
    expect(descriptionAfterHeadline(headlineOf('...'), '...')).toBeNull();
  });

  it('shows only the rest of a description that starts with the headline and goes on', () => {
    const description = 'Our buyer stopped replying. We sent the contract in May. Nothing since.';

    expect(descriptionAfterHeadline(headlineOf(description), description)).toBe(
      'We sent the contract in May. Nothing since.',
    );
  });

  it('starts the rest after a question mark the headline keeps', () => {
    const description = 'When should we add a paid tier? Worried about it.';

    expect(descriptionAfterHeadline(headlineOf(description), description)).toBe(
      'Worried about it.',
    );
  });

  it('keeps the line breaks of the rest', () => {
    const description = 'Cash is tight before big orders.\nWe pay weeks ahead.\n\nIt gets worse.';

    expect(descriptionAfterHeadline(headlineOf(description), description)).toBe(
      'We pay weeks ahead.\n\nIt gets worse.',
    );
  });

  it('shows the lines after a first line that has no sentence end', () => {
    const description = 'everything is slow\nand more';

    expect(descriptionAfterHeadline(headlineOf(description), description)).toBe('and more');
  });

  it('goes on from where a headline was cut short, after "…", with each word once', () => {
    const description = `${LONG_SENTENCE} It has happened four times.`;
    const headline = headlineOf(description);

    const rest = descriptionAfterHeadline(headline, description);

    expect(headline.endsWith('…')).toBe(true);
    expect(rest?.startsWith('…')).toBe(true);
    expect(`${headline.slice(0, -1)} ${rest?.slice(1)}`).toBe(description);
  });

  it('drops no word where the cut fell at a comma', () => {
    expect(
      descriptionAfterHeadline(
        'We tried a discount…',
        'We tried a discount, and then a longer trial.',
      ),
    ).toBe('…and then a longer trial.');
  });

  it('treats a founder’s own "…" at the end of a sentence as an end mark, not a cut', () => {
    expect(descriptionAfterHeadline('I do not know…', 'I do not know…')).toBeNull();
    expect(descriptionAfterHeadline('I do not know…', 'I do not know… Help.')).toBe('Help.');
  });

  it('shows the whole description under a headline that is not its start', () => {
    const description = 'Procurement stopped answering after the pilot. We sent the contract.';

    expect(descriptionAfterHeadline('Enterprise buyer has gone quiet', description)).toBe(
      description,
    );
  });

  it('shows the whole description under a headline that stops inside a sentence without "…"', () => {
    const description = 'Our buyer stopped replying to us. We sent the contract in May.';

    expect(descriptionAfterHeadline('Our buyer stopped', description)).toBe(description);
    expect(descriptionAfterHeadline('Our buy', description)).toBe(description);
  });

  it('reads the same words in other capital letters as the same sentence', () => {
    expect(
      descriptionAfterHeadline('our buyer stopped replying', 'Our Buyer stopped replying.'),
    ).toBeNull();
    expect(
      descriptionAfterHeadline(
        'our buyer stopped replying',
        'Our buyer stopped replying. We sent the contract in May.',
      ),
    ).toBe('We sent the contract in May.');
  });

  it('never ignores punctuation inside: it can change what is said, so both are shown whole', () => {
    expect(descriptionAfterHeadline('Customers leave, fast', 'Customers leave fast.')).toBe(
      'Customers leave fast.',
    );
    expect(descriptionAfterHeadline('Reviews are at 46', 'Reviews are at 4.6')).toBe(
      'Reviews are at 4.6',
    );
  });

  it('does not read a headline’s punctuation as a pattern', () => {
    expect(descriptionAfterHeadline('Is it us (or them)', 'Is it us (or them)? Not sure.')).toBe(
      'Not sure.',
    );
    expect(descriptionAfterHeadline('Cost is $5.*', 'Cost is $5000 now.')).toBe(
      'Cost is $5000 now.',
    );
  });

  it('shows nothing for a description with nothing in it', () => {
    expect(descriptionAfterHeadline('A headline', '   ')).toBeNull();
  });

  it('loses no word and repeats none, whatever description the headline was cut from', () => {
    const descriptions = [
      'My customers are moving to other faster services and leaving the platform.',
      'Our buyer stopped replying. We sent the contract in May.',
      'When should we add a paid tier? Worried about it.',
      'everything is slow\nand more',
      `${LONG_SENTENCE} It has happened four times.`,
      `${'We tried a discount, a longer trial, a new plan, '.repeat(4)}and nothing worked.`,
      'a'.repeat(200),
      'We moved to St. John’s last year.\n\nHiring is slow there. Reviews are up to 4.6 though.',
    ];

    for (const description of descriptions) {
      const headline = headlineOf(description);
      const rest = descriptionAfterHeadline(headline, description) ?? '';
      // A headline cut inside one long word goes on without a space.
      const isCutInsideWord = headline.endsWith('…') && !/\s/.test(description);
      const shown = isCutInsideWord ? `${headline}${rest}` : `${headline} ${rest}`;

      expect(wordsOf(shown)).toBe(wordsOf(description));
    }
  });
});
