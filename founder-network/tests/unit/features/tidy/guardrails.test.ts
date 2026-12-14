/**
 * The tidy step's guardrails on text (F2; spec 05 A3.1, A3.7, D2; ASSUMPTIONS C4, C5, C6): what
 * layer 1 takes out before anything leaves, what it must leave alone, and what layer 3 finds
 * again in an answer. Pure functions, made-up names only.
 */

import { describe, expect, it } from 'vitest';

import { isEverydayWord } from '@/features/tidy/everyday-words';
import {
  buildKnownNames,
  buildScrubber,
  isFirstWordOfSentence,
  originalRangeOf,
  scrubText,
  scrubTypedText,
  type KnownName,
  type KnownNameRecords,
} from '@/features/tidy/guardrails';

function namesOf(records: Partial<KnownNameRecords>): KnownName[] {
  return buildKnownNames({
    ownName: records.ownName ?? 'Leila Rahimi',
    teammateNames: records.teammateNames ?? [],
    companyName: records.companyName ?? null,
  });
}

/** May Fontaine of Relay, with Will Sharpe: every name is also an everyday word. */
const EVERYDAY_NAMES = namesOf({
  ownName: 'May Fontaine',
  teammateNames: ['Will Sharpe'],
  companyName: 'Relay',
});

/** Leila Rahimi of Ferrybill, with Colm Byrne and Tariq Hassan: no name is an everyday word. */
const PLAIN_NAMES = namesOf({
  ownName: 'Leila Rahimi',
  teammateNames: ['Colm Byrne', 'Tariq Hassan'],
  companyName: 'Ferrybill',
});

function scrubbed(text: string, names: readonly KnownName[] = PLAIN_NAMES): string {
  return scrubText(text, names).text;
}

describe('names that are also everyday words (C4)', () => {
  it.each(['May', 'will', 'GRACE', 'Relay'])('knows %j as an everyday word', (word) => {
    expect(isEverydayWord(word)).toBe(true);
  });

  it.each(['Tariq', 'Plinthly', 'Maeve', 'Colm'])('knows %j as a name only', (word) => {
    expect(isEverydayWord(word)).toBe(false);
  });
});

describe('the names looked for (spec 05 C2)', () => {
  it('looks for a full name and for each of its words, the longest first', () => {
    const names = namesOf({ ownName: 'Maeve Sullivan' }).map((name) => name.text);
    expect(names).toEqual(['Maeve Sullivan', 'Sullivan', 'Maeve']);
  });

  it('does not look for a small word of a name on its own', () => {
    const names = namesOf({ ownName: 'Rui de Souza' }).map((name) => name.text);
    expect(names).toContain('Souza');
    expect(names).not.toContain('de');
  });

  it('looks for a company name as a whole only, so what the company makes is left in (spec 05 A3.3)', () => {
    const names = namesOf({ companyName: 'Wardline Health' });
    expect(scrubText('Wardline Health sells to health authorities.', names).text).toBe(
      '[company] sells to health authorities.',
    );
  });

  it('says whose name each one is, the founder first where two people share a word', () => {
    const names = namesOf({
      ownName: 'Ana Lund',
      teammateNames: ['Ana Marchand'],
      companyName: 'Plinthly',
    });
    const kindOf = (text: string): string | undefined =>
      names.find((name) => name.text === text)?.kind;

    expect(kindOf('Ana')).toBe('own_name');
    expect(kindOf('Marchand')).toBe('teammate_name');
    expect(kindOf('Plinthly')).toBe('company_name');
  });
});

describe('layer 1: contact details, by shape (spec 05 A3.1)', () => {
  it('replaces an email address, a phone number and a link', () => {
    const result = scrubText(
      'Happy to chat, theo.marchand@plinthly.example or 902-555-0142. Book me here https://cal.example.com/arjun-sethi/30min',
      PLAIN_NAMES,
    );

    expect(result.text).toBe('Happy to chat, [email] or [phone]. Book me here [link]');
    expect(result.replacements.map((replacement) => [replacement.kind, replacement.value])).toEqual(
      [
        ['email', 'theo.marchand@plinthly.example'],
        ['phone', '902-555-0142'],
        ['link', 'https://cal.example.com/arjun-sethi/30min'],
      ],
    );
  });

  it.each([
    '(902) 555 0142',
    '902.555.0142',
    '+1 902-555-0142',
    '1-902-555-0142',
    '9025550142',
    '+44 20 7946 0958',
  ])('reads %j as a phone number', (phone) => {
    expect(scrubbed(`Call ${phone} today.`)).toBe('Call [phone] today.');
  });

  it.each([
    'https://example.com/a?b=1',
    'http://example.com',
    'www.example.com/book',
    'cal.example.com/someone/30min',
    'gritmark.io',
  ])('reads %j as a link', (link) => {
    expect(scrubbed(`See ${link}.`)).toBe('See [link].');
  });

  it('keeps the full stop or bracket that closes the sentence round a link', () => {
    expect(scrubbed('(see https://example.com/page).')).toBe('(see [link]).');
  });

  it.each([
    'Parent reviews are up to 4.6 which is good.',
    'They want a board seat and 25% after 60 days.',
    'We signed on 2026-11-20 for 14 staff and 1,200 seats.',
    'It costs $12,500.00 a year, e.g. for five sites.',
    'Version 2.10.3 shipped. Revenue was 1500000 last year.',
  ])('leaves the numbers of %j alone', (text) => {
    expect(scrubText(text, PLAIN_NAMES).replacements).toEqual([]);
  });

  it('takes a name inside an email address out with the address, once', () => {
    const result = scrubText('Write to tariq@ferrybill.example please.', PLAIN_NAMES);
    expect(result.text).toBe('Write to [email] please.');
    expect(result.replacements).toHaveLength(1);
  });

  it.each([
    [
      'in its query',
      'See https://wardline.com/invite?email=maeve@wardline.com',
      'See [link]',
      'https://wardline.com/invite?email=maeve@wardline.com',
    ],
    [
      'before its host',
      'https://maeve@wardline.example/private/path',
      '[link]',
      'https://maeve@wardline.example/private/path',
    ],
    [
      'in its path',
      'www.wardline.com/team/maeve@wardline.com.',
      '[link].',
      'www.wardline.com/team/maeve@wardline.com',
    ],
  ])(
    'takes a link that holds an email address %s out whole: no host or path is left',
    (_where, text, expected, link) => {
      const result = scrubText(text, PLAIN_NAMES);

      expect(result.text).toBe(expected);
      expect(result.replacements.map(({ kind, value }) => [kind, value])).toEqual([['link', link]]);
      expect(result.text).not.toMatch(/wardline|maeve|invite|private|team/);
    },
  );

  it('joins two finds that partly overlap into one, named by the wider of them', () => {
    // The address is found first; the bare link "ferrybill.example/pay" reaches past its end.
    const result = scrubText('Send it to leila@ferrybill.example/pay today.', PLAIN_NAMES);

    expect(result.text).toBe('Send it to [email] today.');
    expect(result.replacements.map(({ kind, value }) => [kind, value])).toEqual([
      ['email', 'leila@ferrybill.example/pay'],
    ]);
  });
});

describe('layer 1: known names, the "mixed" way (C4; spec 05 D2)', () => {
  it('takes out a name that is not an everyday word however it is typed', () => {
    expect(
      scrubbed('tariq wants to hire two developers and COLM says no. Tariq Hassan insists.'),
    ).toBe('[name] wants to hire two developers and [name] says no. [name] insists.');
  });

  it('takes out a company name however it is typed, as the company', () => {
    expect(scrubbed('At ferrybill we are stuck. Ferrybill cannot hire.')).toBe(
      'At [company] we are stuck. [company] cannot hire.',
    );
  });

  it('takes out a full name as one name, not two', () => {
    const result = scrubText('Colm Byrne disagrees.', PLAIN_NAMES);
    expect(result.text).toBe('[name] disagrees.');
    expect(result.replacements).toHaveLength(1);
  });

  it('matches whole words only', () => {
    // "Colm" is not in "Colman" or "Malcolm", and "Ana" is not in "banana" or "analysis".
    const names = namesOf({ teammateNames: ['Colm Byrne', 'Ana Lund'] });
    const text = 'Colman and Malcolm ran the banana analysis.';
    expect(scrubText(text, names).text).toBe(text);
  });

  it('takes a name out of a possessive and leaves the ending', () => {
    expect(scrubbed("Tariq's plan and Colm’s budget disagree.")).toBe(
      "[name]'s plan and [name]’s budget disagree.",
    );
  });

  it('finds a name typed without its accents, and with them', () => {
    const names = namesOf({ teammateNames: ['Renée Gauthier'] });
    expect(scrubText('Renee and Renée both left.', names).text).toBe(
      '[name] and [name] both left.',
    );
  });

  it("leaves an everyday word alone when it is typed without the name's capital", () => {
    const text = 'We may lose two pilots if we cannot relay the numbers, and nobody will pay.';
    expect(scrubText(text, EVERYDAY_NAMES).text).toBe(text);
  });

  it('takes out an everyday-word name that has its capital and is not the first word of a sentence', () => {
    expect(
      scrubText('I think Will is right and May agrees. At Relay we disagree.', EVERYDAY_NAMES).text,
    ).toBe('I think [name] is right and [name] agrees. At [company] we disagree.');
  });

  it('leaves an everyday-word name that is the first word of a sentence: the known gap (C5, R14)', () => {
    const text =
      'Will anyone pay monthly for this? Will thinks annual.\nRelay needs a better way. "May I ask?"';
    expect(scrubText(text, EVERYDAY_NAMES).text).toBe(text);
  });

  it('leaves the short everyday words of a blocker alone when a known name is spelt like one', () => {
    const shortNames = namesOf({
      ownName: 'An Van Do',
      teammateNames: ['Dev He', 'My To'],
      companyName: null,
    });
    const text =
      'We need an investor to do a deal, and he said my dev team can use the van. So do we wait?';

    expect(scrubText(text, shortNames).text).toBe(text);
    expect(scrubText('I asked An about it, and Dev agreed with My.', shortNames).text).toBe(
      'I asked [name] about it, and [name] agreed with [name].',
    );
  });

  it("leaves the dataset's everyday words alone: relay, may, grace period, Will", () => {
    const graceNames = namesOf({ ownName: 'Grace Oduya', teammateNames: ['Ben Carver'] });

    expect(
      scrubText(
        'Relay needs a better way to relay pilot results. We may lose two pilots.',
        EVERYDAY_NAMES,
      ).replacements,
    ).toEqual([]);
    expect(
      scrubText('Ben started in September and they gave us a grace period.', graceNames).text,
    ).toBe('[name] started in September and they gave us a grace period.');
  });

  it('never takes out a name the OS does not hold (spec 05 A3.11)', () => {
    const text = 'Our broker, Janet Mills at Seawall Benefits, says we are too small.';
    expect(scrubbed(text)).toBe(text);
  });

  it('gives a text with nothing to take out back unchanged', () => {
    const text = 'I need a technical co-founder and do not know where to look.';
    expect(scrubText(text, PLAIN_NAMES)).toEqual({ text, replacements: [] });
  });

  it('records what was taken out and where, in the order it stood', () => {
    const text = 'Ask Tariq or colm.';
    const { replacements } = scrubText(text, PLAIN_NAMES);

    expect(replacements).toEqual([
      {
        start: 4,
        end: 9,
        kind: 'teammate_name',
        value: 'Tariq',
        scrubbedStart: 4,
        scrubbedEnd: 10,
      },
      {
        start: 13,
        end: 17,
        kind: 'teammate_name',
        value: 'colm',
        scrubbedStart: 14,
        scrubbedEnd: 20,
      },
    ]);
  });
});

describe('where a sentence starts (C4)', () => {
  it.each([
    ['at the start of the text', 'Will it work?', 0],
    ['after a full stop', 'It failed. Will it work?', 11],
    ['after a question mark and an opening quote', 'Really? "Will it work?"', 9],
    ['on a new line', 'Two things\nWill it work?', 11],
    ['after a list mark', '- Will it work?', 2],
  ])('says the word is first %s', (_where, text, index) => {
    expect(isFirstWordOfSentence(text, index)).toBe(true);
  });

  it.each([
    ['in the middle of a sentence', 'I think Will is right.', 8],
    ['after a comma', 'Annual, Will thinks.', 8],
    ['after a number with a full stop inside', 'We scored 4.6 and Will is glad.', 18],
  ])('says the word is not first %s', (_where, text, index) => {
    expect(isFirstWordOfSentence(text, index)).toBe(false);
  });
});

describe('layer 3: what is found again in an answer (C5; spec 05 A3.7, D3)', () => {
  it('finds a known name and a contact detail by the same rule as layer 1', () => {
    const result = scrubText('Tariq wants two hires; write to a@b.example.', PLAIN_NAMES, []);
    expect(result.text).toBe('[name] wants two hires; write to [email].');
  });

  it('finds the exact value layer 1 took out, even where the mixed rule alone would not', () => {
    const { replacements: takenOut } = scrubText('I think Will is right.', EVERYDAY_NAMES);
    expect(takenOut.map((replacement) => replacement.value)).toEqual(['Will']);

    // "Will" opens the sentence here, so the mixed rule alone leaves it (the known gap).
    expect(scrubText('Will is right about annual plans.', EVERYDAY_NAMES).replacements).toEqual([]);
    expect(scrubText('Will is right about annual plans.', EVERYDAY_NAMES, takenOut).text).toBe(
      '[name] is right about annual plans.',
    );
  });

  it('still leaves the everyday word alone when the name was taken out elsewhere', () => {
    const { replacements: takenOut } = scrubText('I think Will is right.', EVERYDAY_NAMES);
    const text = 'Nobody will pay monthly.';
    expect(scrubText(text, EVERYDAY_NAMES, takenOut).text).toBe(text);
  });
});

describe('layer 1 on a typed text: a name the text itself has shown to be one (C4, C5)', () => {
  it('takes an everyday-word name out at the start of a sentence too, once it was taken out elsewhere', () => {
    const text = 'Will is right. I told Will so.';

    // One pass leaves the first "Will": it opens the sentence (the mixed rule).
    expect(scrubText(text, EVERYDAY_NAMES).text).toBe('Will is right. I told [name] so.');
    expect(scrubTypedText(text, EVERYDAY_NAMES).text).toBe('[name] is right. I told [name] so.');
  });

  it('places what it took out on the text as typed, in the order it stood', () => {
    const { replacements } = scrubTypedText('Will is right. I told Will so.', EVERYDAY_NAMES);

    expect(replacements.map(({ start, end, kind, value }) => [start, end, kind, value])).toEqual([
      [0, 4, 'teammate_name', 'Will'],
      [22, 26, 'teammate_name', 'Will'],
    ]);
  });

  it('does the same for a company name that is an everyday word', () => {
    expect(
      scrubTypedText(
        'Relay needs a better way to relay results. At Relay we argue.',
        EVERYDAY_NAMES,
      ).text,
    ).toBe('[company] needs a better way to relay results. At [company] we argue.');
  });

  it('still leaves the everyday word alone where it is typed without the capital', () => {
    expect(scrubTypedText('Nobody will pay. I told Will so.', EVERYDAY_NAMES).text).toBe(
      'Nobody will pay. I told [name] so.',
    );
  });

  it('leaves a text alone when the name only ever opens a sentence: the known gap stays (R14)', () => {
    const text = 'Will anyone pay monthly for this? Will thinks annual.';
    expect(scrubTypedText(text, EVERYDAY_NAMES)).toEqual({ text, replacements: [] });
  });

  it('gives what one pass gives when no known name was found', () => {
    const text = 'Write to a@b.example about hiring, or see gritmark.io.';
    expect(scrubTypedText(text, EVERYDAY_NAMES)).toEqual(scrubText(text, EVERYDAY_NAMES));
  });
});

describe('one scrubber for the parts of an answer', () => {
  it('gives for each text exactly what scrubText gives, a value taken out twice included', () => {
    const { replacements: takenOut } = scrubText(
      'I think Will is right, and Will agrees. Write to will@relay.example.',
      EVERYDAY_NAMES,
    );
    expect(takenOut.map((replacement) => replacement.value)).toEqual([
      'Will',
      'Will',
      'will@relay.example',
    ]);
    const scrub = buildScrubber(EVERYDAY_NAMES, takenOut);

    for (const part of [
      'Will is right about annual plans.',
      'Nobody will pay monthly. Ask will@relay.example or Will.',
      'Nothing to take out here.',
    ]) {
      expect(scrub(part)).toEqual(scrubText(part, EVERYDAY_NAMES, takenOut));
    }
    expect(scrub('Will is right about annual plans.').text).toBe(
      '[name] is right about annual plans.',
    );
  });
});

describe('mapping a stretch of scrubbed text back onto what was typed', () => {
  const typed = 'Ask Tariq about cash, and separately call 902-555-0142 about hiring.';
  const scrubbedText = scrubText(typed, PLAIN_NAMES);

  it('gives the same stretch of the typed text, names and numbers back in', () => {
    const half = 'call [phone] about hiring.';
    const start = scrubbedText.text.indexOf(half);
    const range = originalRangeOf(scrubbedText, start, start + half.length);

    expect(typed.slice(range.start, range.end)).toBe('call 902-555-0142 about hiring.');
  });

  it('maps a stretch that starts at a placeholder to the start of the value', () => {
    const half = '[name] about cash';
    const start = scrubbedText.text.indexOf(half);
    const range = originalRangeOf(scrubbedText, start, start + half.length);

    expect(typed.slice(range.start, range.end)).toBe('Tariq about cash');
  });

  it('widens a stretch that ends inside a placeholder to the whole value', () => {
    const start = scrubbedText.text.indexOf('Ask');
    const insideThePlaceholder = scrubbedText.text.indexOf('[name]') + 3;
    const range = originalRangeOf(scrubbedText, start, insideThePlaceholder);

    expect(typed.slice(range.start, range.end)).toBe('Ask Tariq');
  });

  it('maps a text with nothing taken out onto itself', () => {
    const plain = scrubText('Nothing to take out here.', PLAIN_NAMES);
    expect(originalRangeOf(plain, 8, 15)).toEqual({ start: 8, end: 15 });
  });
});
