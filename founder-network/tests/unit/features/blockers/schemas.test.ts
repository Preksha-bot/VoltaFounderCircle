/**
 * The one-line parts of a finished card at the door (spec 02 A6.3: a one-line headline; B3: the
 * "Would help" line; phase2-code-standards, section 8). A Server Action takes a direct POST, so a
 * line break or a control character the card's own one-line boxes cannot hold must not reach a
 * board card or a plain-text email.
 */

import { describe, expect, it } from 'vitest';

import { newBlockerInputSchema } from '@/features/blockers/schemas';

const CARD = {
  id: '0b9f6d2e-5f0a-4c55-9d4e-3a1f2b7c8d90',
  originalText: 'Acme Robotics has had our bid for five months.\nHow do we close it?',
  headline: 'Enterprise buyer has gone quiet',
  wording: 'A large customer has had our bid for five months.\nHow do we close it?',
  tookOut: ["a customer's name"],
  wouldHelp: 'how others got procurement moving again',
  topic: { kind: 'listed', topicId: 'b2b-enterprise', setBy: 'ai' },
  topicCertainty: 'placed',
  anonymity: 'yes',
  isPersonal: false,
  sharingChoice: 'without_name',
};

describe('a finished card’s one-line parts', () => {
  it('puts a headline and a "Would help" line that hold line breaks on one line', () => {
    const parsed = newBlockerInputSchema.parse({
      ...CARD,
      headline: '  Enterprise buyer\r\nhas gone\n\n quiet\t',
      wouldHelp: 'how others got\u2028procurement\nmoving again',
    });

    expect(parsed.headline).toBe('Enterprise buyer has gone quiet');
    expect(parsed.wouldHelp).toBe('how others got procurement moving again');
  });

  it.each([
    ['a null character', '\u0000'],
    ['a bell', '\u0007'],
    ['an escape', '\u001b'],
    ['a delete', '\u007f'],
    ['a C1 control', '\u0085'],
  ])('refuses %s in the headline and in "Would help"', (_name, character) => {
    const inHeadline = { ...CARD, headline: `Buyer${character}gone quiet` };
    const inWouldHelp = { ...CARD, wouldHelp: `an intro${character}to procurement` };

    expect(newBlockerInputSchema.safeParse(inHeadline).success).toBe(false);
    expect(newBlockerInputSchema.safeParse(inWouldHelp).success).toBe(false);
  });

  it('still refuses a headline of line breaks alone, and reads such a "Would help" as left out', () => {
    expect(newBlockerInputSchema.safeParse({ ...CARD, headline: ' \n\r\n ' }).success).toBe(false);
    expect(newBlockerInputSchema.parse({ ...CARD, wouldHelp: ' \n ' }).wouldHelp).toBeNull();
  });

  it('counts the length after the line is put together', () => {
    const words = Array.from({ length: 12 }, () => 'ninechars');
    const withBreaks = words.join(' \n ');

    expect(withBreaks.length).toBeGreaterThan(120);
    expect(newBlockerInputSchema.parse({ ...CARD, headline: withBreaks }).headline).toBe(
      words.join(' '),
    );
  });

  it('leaves the several-line parts as typed: the original text and the wording keep their line breaks', () => {
    const parsed = newBlockerInputSchema.parse(CARD);

    expect(parsed.originalText).toBe(CARD.originalText);
    expect(parsed.wording).toBe(CARD.wording);
  });

  it('leaves letters with accents, emoji and other scripts in a headline alone', () => {
    const headline = 'Financement: où trouver 50 000 $? 日本の顧客 👩‍💻';

    expect(newBlockerInputSchema.parse({ ...CARD, headline }).headline).toBe(headline);
  });
});
