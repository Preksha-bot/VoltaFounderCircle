/**
 * STAND-IN ONLY. The short, made-up list of new topics the rule-based stand-in can suggest
 * (ASSUMPTIONS C9, D2; spec 09 Part C, "the 8 suggested new topics").
 *
 * A real AI service names a new topic itself, one step broader than the blocker that prompts it
 * (spec 06 D3). Word rules cannot name anything (spec 06 D2, "limits"), so the stand-in picks
 * from this list: the eight new topics the made-up dataset expects, each with where it sits (a
 * current broad topic, or a new one: D2), a one-line example, and trigger words scored exactly
 * like the starting topics' (`./word-rules.ts`).
 *
 * The names and where they sit are the dataset's own proposals (spec 09 O6: "my proposals for
 * you to check"). The trigger words were written with the dataset in view, so they say nothing
 * about text nobody has seen. This file goes when a real provider fills the seam.
 */

import type { WordRule } from './topic-keywords';

/** A new topic the stand-in can suggest, with the triggers that point to it. */
export interface SuggestibleTopic {
  /** The broad topic it sits under: one of the starting list's, or a new one (D2). */
  readonly broadName: string;
  readonly specificName: string;
  /** The one-line example shown with it and kept with the topic once it is added. */
  readonly example: string;
  readonly rules: readonly WordRule[];
}

/**
 * Builds a trigger. Like the starting topics' triggers it ignores capitals, unless `ignoreCase`
 * is passed as false: "US" the country must not match "us" the pronoun.
 */
function rule(pattern: string, weight: number, ignoreCase = true): WordRule {
  return { pattern: new RegExp(pattern, ignoreCase ? 'i' : ''), weight };
}

/** The eight new topics, in the order the dataset first needs them. */
export const SUGGESTIBLE_NEW_TOPICS: readonly SuggestibleTopic[] = [
  {
    broadName: 'Talent and team',
    specificName: 'HR, payroll and benefits',
    example: 'Payroll, HR software and staff benefits as the team grows',
    rules: [
      rule('\\bHR\\b', 3, false),
      rule('payroll', 2),
      rule('(group|staff|health|employee|dental) benefits', 3),
      rule('\\bbenefits\\b', 2),
    ],
  },
  {
    broadName: 'Expansion',
    specificName: 'Expanding into the US',
    example: 'Selling, invoicing or shipping across the border for the first time',
    rules: [
      rule('\\bUS (entity|customers?|dollars|market|subsidiary)\\b', 3, false),
      rule('\\b(in|into|to) the US\\b|United States|American market', 2, false),
      rule('\\bFDA\\b', 3, false),
      rule('cross-border|across the border', 2),
    ],
  },
  {
    broadName: 'Product and tech',
    specificName: 'Building and testing the product',
    example: 'What to build next, and where and how to test it',
    rules: [
      rule('\\bmvp\\b|prototype', 3),
      rule('what to build|roadmap', 3),
      rule('\\bbuild(ing)? (robots|hardware|a device|the product|our product)', 2),
      rule('\\b(test|trial) (site|in)\\b|paused (all )?(trials|tests|testing)', 3),
    ],
  },
  {
    broadName: 'Product and tech',
    specificName: 'Using AI in the product',
    example: 'Where AI helps, what it costs, and when it gets things wrong',
    rules: [
      rule('\\bthe AI (makes|gets|invents)\\b', 4, false),
      rule('makes things up|hallucinat', 4),
      rule('\\bLLMs?\\b|language model|machine learning', 3),
      rule('\\bAI (feature|model|output|answers?|costs?)\\b', 3, false),
    ],
  },
  {
    broadName: 'Legal and contracts',
    specificName: 'Contracts and customer terms',
    example: 'What to sign, and what to push back on',
    rules: [
      rule('renegotiat', 3),
      rule('terms of service|\\bmsa\\b|\\bsla\\b|\\bnda\\b|liability|indemn', 3),
      rule('\\b(the|a|our) contract\\b', 2),
    ],
  },
  {
    broadName: 'Founder life',
    specificName: 'Balancing a job and the startup',
    example: 'Building on evenings and weekends',
    rules: [
      rule('quit my job|full-?time job|day job|side (job|hustle)', 4),
      rule('evenings and weekends|lunch breaks?', 3),
    ],
  },
  {
    broadName: 'Running the company',
    specificName: 'Insurance and audits',
    example: 'Cover, renewals and the audits that come with them',
    rules: [rule('\\binsurance\\b', 3), rule('\\baudits?\\b|recall', 2)],
  },
  {
    broadName: 'Running the company',
    specificName: 'Office and leases',
    example: 'Space, landlords and how long to sign for',
    rules: [rule('\\bleases?\\b|landlord', 3), rule('office (space|lease|move)', 2)],
  },
];
