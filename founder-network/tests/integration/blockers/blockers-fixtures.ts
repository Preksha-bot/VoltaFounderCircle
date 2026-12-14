/**
 * Small helpers for the blockers feature's database tests, on top of `tests/support`.
 *
 * What a founder does goes through the feature's own service, as that founder, so the row rules
 * apply. What a test only LOOKS at afterwards (which rows exist) is read as the service, which
 * sees everything. Made-up data only (privacy rule 8).
 */

import { randomUUID } from 'node:crypto';

import type { AppContext } from '@/app-context/types';
import type { NewBlockerInput, StatusTapInput } from '@/features/blockers/types';
import type { TidiedBlocker, TidyOutcome } from '@/features/tidy';
import type { Topic } from '@/features/topics';

import { asServiceInTest } from '../../support/database';
import { TEST_TOPICS } from '../../support/factories';

/** The month of the test clock's "now" (`TEST_NOW` is 20 Nov 2026). */
export const THIS_MONTH = '2026-11';

/** `days` days before the test clock's "now", at noon UTC: a date for a factory. */
export function daysAgo(ctx: AppContext, days: number): Date {
  const instant = ctx.clock.now();
  instant.setUTCDate(instant.getUTCDate() - days);
  instant.setUTCHours(12, 0, 0, 0);
  return instant;
}

/** One finished preview card, as the open page sends it to a save. */
export function cardInput(overrides: Partial<NewBlockerInput> = {}): NewBlockerInput {
  return {
    id: randomUUID(),
    originalText: 'Acme Robotics has had our bid for five months. How do we close it?',
    headline: 'Enterprise buyer has gone quiet',
    wording: 'A large customer has had our bid for five months. How do we close it?',
    tookOut: ["a customer's name"],
    wouldHelp: 'how others got procurement moving again',
    topic: { kind: 'listed', topicId: TEST_TOPICS.b2bEnterprise.id, setBy: 'ai' },
    topicCertainty: 'placed',
    anonymity: 'yes',
    isPersonal: false,
    sharingChoice: 'without_name',
    ...overrides,
  };
}

/**
 * A card as a crafted request could send it: with no who-sees-it choice at all (B1). The type
 * says the choice cannot be left out, which is exactly what a direct POST can ignore.
 */
export function cardWithoutChoice(): NewBlockerInput {
  const parts = Object.entries(cardInput()).filter(([name]) => name !== 'sharingChoice');
  // The cast is the point of the helper: the value deliberately breaks the type it claims.
  return Object.fromEntries(parts) as unknown as NewBlockerInput;
}

/** A "Still stuck" tap on one open blocker. */
export function stillStuck(blockerId: string): StatusTapInput {
  return { blockerId, status: 'still_stuck', tapId: randomUUID(), outcome: null };
}

/** A "Solved" tap on one open blocker, with nothing written on the feedback card. */
export function solved(blockerId: string): StatusTapInput {
  return {
    blockerId,
    status: 'solved',
    tapId: randomUUID(),
    outcome: { helpedByPersonId: null, whatHelped: null, shareWhatHelped: false },
  };
}

/** A full topic row for a mocked tidy answer, from one of the fixed test topics. */
export function listedTopic(topic: (typeof TEST_TOPICS)[keyof typeof TEST_TOPICS]): Topic {
  return {
    ...topic,
    isActive: true,
    isListed: true,
    origin: 'starting_list',
    addedOn: '2026-09-01',
  };
}

/** What the tidy step gives back for one card, as plain data of the contract's type. */
export function tidied(overrides: Partial<TidiedBlocker> = {}): TidiedBlocker {
  return {
    ownWords: 'Acme Robotics has had our bid for five months.',
    headline: 'Enterprise buyer has gone quiet',
    wording: 'A large customer has had our bid for five months.',
    tookOut: ["a customer's name"],
    wouldHelp: null,
    anonymity: 'not_checked',
    showsRecognitionWarning: true,
    isPersonal: false,
    topic: { kind: 'placed', topic: listedTopic(TEST_TOPICS.b2bEnterprise) },
    topicCertainty: 'placed',
    ...overrides,
  };
}

/** A tidy outcome for a box that holds one problem. */
export function oneBlocker(card: TidiedBlocker = tidied()): TidyOutcome {
  return { kind: 'blocker', source: 'ai', asOne: card, split: null };
}

/** A tidy outcome for a box that holds two problems (B9). */
export function twoProblems(): TidyOutcome {
  return {
    kind: 'blocker',
    source: 'ai',
    asOne: tidied(),
    split: [
      tidied({ headline: 'First problem' }),
      tidied({
        headline: 'Second problem',
        topic: { kind: 'placed', topic: listedTopic(TEST_TOPICS.hiring) },
      }),
    ],
  };
}

/** One stored blocker, as the service reads it: what a save really wrote. */
export interface StoredBlocker {
  readonly id: string;
  readonly founderId: string;
  readonly updateMonth: string | null;
  readonly originalText: string;
  readonly headline: string;
  readonly wording: string;
  readonly topicId: string;
  readonly topicSetBy: string;
  readonly sharingChoice: string;
  readonly status: string;
}

interface StoredBlockerRow {
  id: string;
  founder_id: string;
  update_month: string | null;
  original_text: string;
  headline: string;
  wording: string;
  topic_id: string;
  topic_set_by: string;
  sharing_choice: string;
  status: string;
}

/** Reads every blocker of a company, oldest first, as the service. */
export async function readStoredBlockers(
  ctx: AppContext,
  companyId: string,
): Promise<StoredBlocker[]> {
  const rows = await asServiceInTest(ctx.db, (sql) =>
    sql.query<StoredBlockerRow>(
      `select b.id, b.founder_id, b.update_month, b.original_text, b.headline, b.wording,
              b.topic_id, b.topic_set_by, b.sharing_choice, b.status
       from network.blockers b
       where b.company_id = $1
       order by b.posted_at, b.id`,
      [companyId],
    ),
  );
  return rows.map((row) => ({
    id: row.id,
    founderId: row.founder_id,
    updateMonth: row.update_month,
    originalText: row.original_text,
    headline: row.headline,
    wording: row.wording,
    topicId: row.topic_id,
    topicSetBy: row.topic_set_by,
    sharingChoice: row.sharing_choice,
    status: row.status,
  }));
}

/** How many rows each table a save can write holds: for "nothing was saved" checks. */
export interface RowCounts {
  readonly blockers: number;
  readonly sharedBlockers: number;
  readonly sharingLog: number;
  readonly statusLog: number;
  readonly outcomes: number;
  readonly sharedAnswers: number;
  readonly topics: number;
  readonly beenThere: number;
  readonly monthlyUpdates: number;
}

/** Counts the rows of every table a save can write, as the service. */
export async function countRows(ctx: AppContext): Promise<RowCounts> {
  const rows = await asServiceInTest(ctx.db, (sql) =>
    sql.query<RowCounts>(
      `select (select count(*)::integer from network.blockers) as "blockers",
              (select count(*)::integer from network.shared_blockers) as "sharedBlockers",
              (select count(*)::integer from network.sharing_log) as "sharingLog",
              (select count(*)::integer from network.blocker_status_log) as "statusLog",
              (select count(*)::integer from network.outcomes) as "outcomes",
              (select count(*)::integer from network.shared_answers) as "sharedAnswers",
              (select count(*)::integer from network.topics) as "topics",
              (select count(*)::integer from network.been_there) as "beenThere",
              (select count(*)::integer from os.monthly_updates) as "monthlyUpdates"`,
    ),
  );
  const [counts] = rows;
  if (counts === undefined) throw new Error('The row counts could not be read.');
  return counts;
}
