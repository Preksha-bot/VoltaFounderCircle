/**
 * The help feature's wording, checked against the specs (spec 04 screens U3-H, U4-H, U3-A, U4-A
 * and "Copied message"; spec 07 table (b); spec 08 table (b); CONTRACTS positions 29 and 30;
 * Laura 20 Nov, L2).
 *
 * Two things are checked: a string a spec gives is used verbatim, and no string of the feature
 * (a label, a line, a ready-written message, a refusal) makes a promise that is not true (spec 04
 * M8, M9; spec 08 P14; spec 07 A2.9; ASSUMPTIONS G6).
 */

import { describe, expect, it } from 'vitest';

import { handOffMessages, helpCopy, helpErrorMessages } from '@/features/help/copy';
import { DID_TALK_ANSWERS } from '@/features/help/types';

/** What no screen, message or refusal may say: none of it is true since 23 Nov (L2). */
const FORBIDDEN_PROMISES = [
  'shown only to',
  'only the founder who asked',
  "isn't shown to volta",
  'not shown to volta',
  "can't be read",
  'cannot be read',
  "can't read",
  'can never see',
  'end to end',
  'end-to-end',
  'encrypt',
  'private',
  'secret',
];

/** Made-up values for the sentences that take a name, a company, a date or a time. */
const SAMPLE_VALUES = ['Mei', 'Lumen Health', '20 Nov 2026', 'Brightwater AI'];

/**
 * Every sentence a wording object can produce: its strings, and what each of its functions says
 * for the sample values. A nested object (the four answers) is read the same way.
 */
function everySentence(wording: Readonly<Record<string, unknown>>): string[] {
  return Object.values(wording).flatMap((value) => {
    if (typeof value === 'string') return [value];
    if (typeof value === 'function') {
      const said: unknown = Reflect.apply(value, undefined, SAMPLE_VALUES);
      return [String(said)];
    }
    if (typeof value === 'object' && value !== null) {
      return everySentence(Object.fromEntries(Object.entries(value)));
    }
    return [];
  });
}

/** The help feature's wording without the one entry that takes a list and adds no word. */
function helpCopySentences(): string[] {
  const { typedTimesList, ...sentences } = helpCopy;
  return [...everySentence(sentences), typedTimesList(['Tue 2 pm', 'Wed 10 am'])];
}

describe('wording the specs give', () => {
  it.each([
    [helpCopy.pageTitle, 'You said you can help'],
    [helpCopy.choiceReply, 'Write a short reply'],
    [helpCopy.choiceCall, 'Offer a short call'],
    [helpCopy.replyHint, 'Share what you tried and what happened. A few lines is enough.'],
    [helpCopy.contactLabel, 'How they can reach you:'],
    [helpCopy.change, 'Change'],
    [helpCopy.sendReply, 'Send reply'],
    [helpCopy.callHeading, 'Offer a short call, about 30 minutes'],
    [helpCopy.howToBook, 'How to book:'],
    [helpCopy.howToTalk, 'How to talk:'],
    [helpCopy.optionalMark, '(optional)'],
    [helpCopy.sendOffer, 'Send offer'],
    [helpCopy.thisHelped, 'This helped'],
    [helpCopy.talkMore, 'Talk more'],
    [helpCopy.messageOnSlack, 'Message on Slack'],
    [helpCopy.copy, 'Copy'],
    [helpCopy.bookATime, 'Book a time'],
    [helpCopy.noneOfTheseWork, 'None of these work'],
  ])('uses "%s" as written', (used, written) => {
    expect(used).toBe(written);
  });

  it('puts the same line on the reply box and on the call-offer form, naming every reader (L2)', () => {
    const line = "Seen by the founder who asked and by Volta's team. Not shown to other founders.";

    expect(helpCopy.replyPrivacyLine).toBe(line);
    expect(helpCopy.callPrivacyLine).toBe(line);
  });

  it("puts the helper's first name into the lines that name them", () => {
    expect(helpCopy.wouldHelp('how others got procurement moving again')).toBe(
      'Would help: how others got procurement moving again',
    );
    expect(helpCopy.nameAndCompany('Mei Tanaka', 'Lumen Health')).toBe('Mei Tanaka, Lumen Health');
    expect(helpCopy.talkMoreLine('Mei')).toBe(
      'Talk more shows you how to reach Mei. Mei will see your name and company.',
    );
    expect(helpCopy.emailHelper('Mei')).toBe('Email Mei');
    expect(helpCopy.canTalk('Mei Tanaka', 'Lumen Health')).toBe(
      'Mei Tanaka, Lumen Health can talk for about 30 minutes.',
    );
    expect(helpCopy.bookingTells('Mei')).toBe('Booking tells Mei your name and company.');
    expect(helpCopy.didYouTalk('Mei')).toBe('Did you and Mei talk?');
  });

  it('gives the four answers to "Did you and … talk?" in the drafts\' order', () => {
    expect(DID_TALK_ANSWERS.map((answer) => helpCopy.didTalkAnswers[answer])).toEqual([
      'Yes, it helped',
      'Yes',
      'Not yet',
      "It didn't happen",
    ]);
  });

  it('words the two deletion dates with the two numbers it is given', () => {
    expect(helpCopy.deletion(30, 7)).toBe(
      'Deleted from the OS 30 days after this blocker closes. Backup copies are gone within 7 days after that.',
    );
  });

  it('words the hand-off promise as proposed, without saying Volta can never see Slack', () => {
    expect(helpCopy.handOffPromise).toBe(
      "From here you're talking on Slack or email, not in the Founder OS. We don't see or keep any of it. Messages in Volta's Slack follow Slack's own rules for that workspace.",
    );
  });

  it('words the message a time button copies exactly as the drafts give it', () => {
    expect(handOffMessages.timeWorks('Mei', 'Tuesday at 2 pm', 'Sam', 'Brightwater AI')).toBe(
      'Hi Mei, Tuesday at 2 pm works for me. Sam, Brightwater AI.',
    );
  });
});

describe('wording not in the drafts', () => {
  it('says that sharing an email or Slack is optional, in the words agreed on 11 Dec', () => {
    expect(helpCopy.contactOptionalLine).toBe(
      'Optional. Leave your email or Slack empty and it is not shared.',
    );
    expect(helpCopy.contactNothingShared).toBe(
      'Nothing is shared: they cannot message you about this.',
    );
    expect(helpCopy.noContactShared('Mei')).toBe('Mei did not share contact details.');
  });
  it('says how far ahead a date can be with the same number the check uses', () => {
    expect(helpErrorMessages.call_time_date_too_far).toBe(
      'One of the dates is more than 60 days away. Pick an earlier date.',
    );
  });
});

describe('what no wording of the feature may promise', () => {
  it.each([
    ['a screen', helpCopySentences()],
    ['a ready-written message', everySentence(handOffMessages)],
    ['a refusal', everySentence(helpErrorMessages)],
  ])('%s never says only the asker reads a reply, or that Volta cannot', (_where, sentences) => {
    expect(sentences.length).toBeGreaterThan(0);
    for (const sentence of sentences) {
      for (const promise of FORBIDDEN_PROMISES) {
        expect(sentence.toLowerCase()).not.toContain(promise);
      }
    }
  });

  it('reads every sentence of the wording, the ones built from a name included', () => {
    const sentences = helpCopySentences();

    expect(sentences).toContain(helpCopy.replyPrivacyLine);
    expect(sentences).toContain('Did you and Mei talk?');
    expect(sentences).toContain("It didn't happen");
    expect(sentences).toContain('Tue 2 pm · Wed 10 am');
  });
});
