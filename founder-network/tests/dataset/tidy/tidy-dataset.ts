/**
 * The made-up dataset as the tidy step sees it (F2; spec 09 Part C; spec 05 D2; spec 06 E, F).
 *
 * `runTidyDataset()` builds one test database holding the dataset's 25 founders, their companies
 * and teammates (as the made-up Founder OS would hold them) and the starting topic list, then
 * sends the 57 blockers through the REAL service, `tidyBlocker`, one founder at a time and in
 * file order, with the rule-based stand-in (C9) filling the AI seam. So every row passes layer 1
 * with the names the OS holds for its own founder, the request built by our code, the answer
 * check, and the card.
 *
 * The AI service test (ASSUMPTIONS C1; its runner stays with the prototype) runs the same
 * function with a real provider in the seam (`options.provider`) and a longer wait (`options.config`), so a real service is
 * scored on exactly the run the stand-in is.
 *
 * The set-up is the AI test's own (spec 06 F): the system gets only the starting list, blockers
 * go in file order, and every suggestion counts as accepted. The dataset has no founder to
 * accept anything, so after each row the cards a founder would post are "accepted": a row the
 * tidy step split is taken as its two cards, and an offered new topic is checked with
 * `readNewTopicOffer` and added by the app's own rules before the next row (`acceptNewTopic`):
 * so any name a provider offers is handled as the app's save would handle it.
 *
 * The files are read with the one shared reader (CONTRACTS section 0, rule 13). Nothing here
 * prints or keeps blocker text outside the test's own memory.
 */

import { createRulesTidyProvider } from '@/connections/ai/standin-rules';
import { readMarkedOffBlockerText } from '@/connections/ai/word-rules';
import type { TidyProvider, TidyProviderRequest } from '@/connections/types';
import { runAs } from '@/db/actor';
import type { SqlExecutor } from '@/db/types';
import {
  readNewTopicOffer,
  tidyBlocker,
  type TidiedBlocker,
  type TidyOutcome,
} from '@/features/tidy';
import type { KnownNameRecords } from '@/features/tidy/guardrails';
import type { NewTopicProposal } from '@/features/topics';
import type { AppConfig } from '@/lib/config';
import type { CsvRow } from '@/lib/csv';
import { consoleLogger, type LogFields, type Logger } from '@/lib/logger';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import { insertDatasetStartingTopics, readTestDataset } from '../../support/dataset';
import { insertCompany, insertFounder, insertTeamMember } from '../../support/factories';

const LIST_SEPARATOR = '; ';
/** "1: first half | 2: second half". The second half may be empty ("1: N2 | 2: "). */
const SPLIT_FORM = /^1: (.*) \| 2: ?(.*)$/;
/** The number of the case type "long and rambling" in `case_types` (spec 09 Part C). */
const LONG_AND_RAMBLING_CASE = '9';
/** The bracketed hint some list entries carry: "Will (the teammate, second sentence only)". */
const BRACKETED_HINT = /\s*\([^)]*\)\s*$/;

/** One blocker of the dataset, with the columns the tidy tests score against. */
export interface DatasetBlocker {
  /** `blocker_id`: B01 to B57. */
  readonly id: string;
  readonly founderId: string;
  /** `text_as_typed`: the only thing the system sees. */
  readonly text: string;
  /** `is_a_blocker = yes`. */
  readonly isBlocker: boolean;
  /** `expected_topic`: for a two-problem row, part 1's. Null for vague and not-a-blocker rows. */
  readonly expectedTopicId: string | null;
  /** `also_acceptable_topic`: a second answer that must not be scored as wrong. */
  readonly alsoAcceptableTopicId: string | null;
  /** `expected_broad_topic`: the broad topic of `expected_topic`. Null where that is. */
  readonly expectedBroadTopic: string | null;
  /**
   * Whether a topic of the starting list fits: `fits_starting_list` is "yes", "close enough",
   * or "yes" for both halves of a two-problem row. These are "the 40 that fit" (spec 06 E).
   */
  readonly fitsStartingList: boolean;
  /** `fits_starting_list = close enough` (B17, B28): a new topic is not wrong either. */
  readonly isCloseEnough: boolean;
  /** Whether the row, or one half of it, needs a new topic: "the 11" of spec 06 E. */
  readonly needsNewTopic: boolean;
  /** `should_say_not_sure = yes`: the three vague rows. */
  readonly shouldSayNotSure: boolean;
  /** `should_split = yes`: the four two-problem rows. */
  readonly shouldSplit: boolean;
  /** `split_topics`: the reference topic of each half of a two-problem row. Empty otherwise. */
  readonly splitTopicIds: readonly string[];
  /** `new_topic_group`: "N1", "N2" (for a split row, of whichever half has one), or empty. */
  readonly newTopicGroup: string;
  /** `names_to_remove`, each exactly as listed, its bracketed hint cut off. */
  readonly namesToRemove: readonly string[];
  /** `must_not_change`, each exactly as listed, its bracketed hint cut off. */
  readonly mustNotChange: readonly string[];
  /** Whether `identifying_or_personal_details` lists anything to make general. */
  readonly hasIdentifyingDetails: boolean;
  /** `can_be_anonymised`: "yes", "partly" or "no"; empty for the three not-a-blocker rows. */
  readonly canBeAnonymised: string;
  /** Case type 9, "long and rambling" (B38, B39): the wording is to be cut to the real ask. */
  readonly isLong: boolean;
}

/** One founder of the dataset, as the made-up OS holds them. */
export interface DatasetFounder {
  readonly founderId: string;
  /** The names layer 1 knows for this founder (spec 05 C2). */
  readonly knownNames: KnownNameRecords;
}

/** What happened to one row on its way through the tidy step. */
export interface TidiedRow {
  readonly row: DatasetBlocker;
  /** The blocker as the AI seam was sent it: after layer 1, read back out of the marks. */
  readonly sentText: string;
  /** The request the AI seam was sent for this row, as our code built it. */
  readonly request: TidyProviderRequest;
  /** The provider's raw answer, before any check. Undefined when it gave none (it failed). */
  readonly rawAnswer: unknown;
  /** How long `tidyBlocker` took for this row, in milliseconds: the "time to the card". */
  readonly durationMs: number;
  readonly outcome: TidyOutcome;
  /**
   * The `tidy.fallback` line the service logged for this row (which step failed, never text), or
   * null when the card came from the provider's answer.
   */
  readonly fallback: LogFields | null;
  /**
   * The cards a founder would post: the two halves when the tidy step split the box, otherwise
   * the whole box as one. Empty for "nothing to share".
   */
  readonly postedCards: readonly TidiedBlocker[];
  /** Every card the preview could show: the whole box as one, and both halves of a split. */
  readonly everyCard: readonly TidiedBlocker[];
  /** Where each posted card ended once every offer was accepted, in the order of the cards. */
  readonly postedTopics: readonly PostedTopic[];
}

/** The topic one posted card ended under, with every offer of a new topic taken as accepted. */
export interface PostedTopic {
  /** The specific topic's name, or null when the card says "Topic: pick one". */
  readonly specificName: string | null;
  /** Its id when it is a topic of the starting list; null for an added topic and "pick one". */
  readonly startingTopicId: string | null;
  /** True for a topic added during the run: offered on this card, or on an earlier row's. */
  readonly isAddedTopic: boolean;
}

/** The whole run. */
export interface TidyDatasetRun {
  readonly rows: readonly TidiedRow[];
  readonly founders: ReadonlyMap<string, DatasetFounder>;
  /** The ids of the starting list the run began with, in list order ("Something else" last). */
  readonly startingTopicIds: readonly string[];
  /** The specific names of the topics added along the way, in the order they were added. */
  readonly addedTopicNames: readonly string[];
  /** Every `tidy.fallback` line the service logged. None is expected with the stand-in. */
  readonly fallbackLogLines: readonly LogFields[];
  /** How many rows each file has, so a test can say when the files changed. */
  readonly rowCounts: Readonly<Record<'founders' | 'blockers', number>>;
  /** Closes the run's database. */
  close(): Promise<void>;
}

/** Reads a column that every row of the file has. An absent column is a changed file. */
function column(row: CsvRow, name: string): string {
  const value = row[name];
  if (value === undefined) throw new Error(`The dataset has no column "${name}".`);
  return value;
}

/** Reads "a; b; c" into its items. An empty field is an empty list. */
function readList(value: string): string[] {
  const trimmed = value.trim();
  return trimmed === '' ? [] : trimmed.split(LIST_SEPARATOR);
}

/** Reads a list whose entries may end in a bracketed hint, and cuts the hints off. */
function readListWithoutHints(value: string): string[] {
  return readList(value).map((entry) => entry.replace(BRACKETED_HINT, ''));
}

/** Both halves of a column written as "1: ... | 2: ...", or the value once when it is not. */
function halvesOf(value: string): string[] {
  const halves = SPLIT_FORM.exec(value);
  return halves === null ? [value] : [halves[1] ?? '', halves[2] ?? ''];
}

function toBlocker(row: CsvRow): DatasetBlocker {
  const fits = halvesOf(column(row, 'fits_starting_list')).map((half) => half.trim());
  const groups = halvesOf(column(row, 'new_topic_group')).map((half) => half.trim());
  return {
    id: column(row, 'blocker_id'),
    founderId: column(row, 'founder_id'),
    text: column(row, 'text_as_typed'),
    isBlocker: column(row, 'is_a_blocker') === 'yes',
    expectedTopicId: column(row, 'expected_topic') || null,
    alsoAcceptableTopicId: column(row, 'also_acceptable_topic') || null,
    expectedBroadTopic: column(row, 'expected_broad_topic') || null,
    fitsStartingList: fits.every((half) => half === 'yes' || half === 'close enough'),
    isCloseEnough: fits.includes('close enough'),
    needsNewTopic: fits.includes('no'),
    shouldSayNotSure: column(row, 'should_say_not_sure') === 'yes',
    shouldSplit: column(row, 'should_split') === 'yes',
    splitTopicIds: readList(column(row, 'split_topics').replaceAll(' | ', LIST_SEPARATOR)),
    newTopicGroup: groups.find((group) => group !== '') ?? '',
    namesToRemove: readListWithoutHints(column(row, 'names_to_remove')),
    mustNotChange: readListWithoutHints(column(row, 'must_not_change')),
    hasIdentifyingDetails: column(row, 'identifying_or_personal_details').trim() !== '',
    canBeAnonymised: column(row, 'can_be_anonymised'),
    isLong: column(row, 'case_types').split(';').includes(LONG_AND_RAMBLING_CASE),
  };
}

/** One request to the AI seam, and what came back once it did. */
interface Exchange {
  readonly request: TidyProviderRequest;
  /** Undefined until the provider answers, and for good when it fails. */
  answer: unknown;
}

/**
 * Wraps a provider so the run can see what each request carried and what came back. The request
 * is kept the moment it is made, so a provider that fails or is too slow still leaves its record.
 */
function createRecordingProvider(inner: TidyProvider): {
  readonly provider: TidyProvider;
  readonly exchanges: Exchange[];
} {
  const exchanges: Exchange[] = [];
  return {
    exchanges,
    provider: {
      name: inner.name,
      async complete(request) {
        const exchange: Exchange = { request, answer: undefined };
        exchanges.push(exchange);
        exchange.answer = await inner.complete(request);
        return exchange.answer;
      },
    },
  };
}

/** A logger that keeps the `tidy.fallback` lines, so a run can show that none was written. */
function createFallbackRecorder(): { readonly logger: Logger; readonly lines: LogFields[] } {
  const lines: LogFields[] = [];
  const keep = (event: string, fields: LogFields = {}): void => {
    if (event === 'tidy.fallback') lines.push(fields);
  };
  return { lines, logger: { info: keep, warn: keep, error: keep } };
}

/** The topic a card ended under, as the database holds it. */
interface SavedTopicRow {
  readonly id: string;
  readonly specific_name: string;
  readonly origin: string;
}

/** An offered new topic could not be added: a fault of the run, not of the provider. */
export class NewTopicSaveError extends Error {
  constructor(blockerId: string, databaseCode: string) {
    // The code only: the database's own message may quote the topic's name.
    super(`${blockerId}: saving its new topic failed in the database (code ${databaseCode}).`);
    this.name = 'NewTopicSaveError';
  }
}

/** Where a card ends once its topic row is known. */
function postedTopicFromRow(topic: SavedTopicRow): PostedTopic {
  const isAddedTopic = topic.origin === 'added';
  return {
    specificName: topic.specific_name,
    startingTopicId: isAddedTopic ? null : topic.id,
    isAddedTopic,
  };
}

/** The first id that is free: `baseId`, else `baseId-2`, `baseId-3`, ... (as the app's save). */
async function freeTopicId(sql: SqlExecutor, baseId: string): Promise<string> {
  const rows = await sql.query<{ id: string }>(
    `select t.id from network.topics t where t.id = $1 or t.id like $1 || '-%'`,
    [baseId],
  );
  const taken = new Set(rows.map((row) => row.id));
  if (!taken.has(baseId)) return baseId;
  for (let suffix = 2; ; suffix += 1) {
    if (!taken.has(`${baseId}-${suffix}`)) return `${baseId}-${suffix}`;
  }
}

/**
 * Accepts an offered new topic by the same rules as the founder's Submit
 * (`network.resolve_blocker_topic`, migration 0011; D2, D3), using the app's own SQL helpers for
 * each, so any name a provider offers is handled as the app would handle it:
 * - a name already on the list, ignoring capitals and spacing (`network.normalise_topic_name`),
 *   places the card under that topic;
 * - a new name is added under the id the app makes (`network.topic_slug`: cut to 60
 *   characters), with "-2", "-3" on a clash;
 * - its broad name is spelt as a listed broad topic of that name is (the app's insert trigger).
 * The proposal's names and example were already tidied when the offer was read.
 *
 * Why not call the save function itself: the app refuses an added topic that does not arrive in
 * the same transaction as a blocker using it (migration 0006), and this run saves no blocker. So
 * the topic is added as the service, as the test factories add topics.
 *
 * @returns where the card ended, and whether the topic was added now.
 * @throws NewTopicSaveError when the database refuses the topic.
 */
async function acceptNewTopic(
  ctx: TestContext,
  blockerId: string,
  proposal: NewTopicProposal,
): Promise<{ readonly topic: PostedTopic; readonly wasAdded: boolean }> {
  try {
    return await runAs(ctx.db, { kind: 'service' }, async (sql) => {
      const [existing] = await sql.query<SavedTopicRow>(
        `select t.id, t.specific_name, t.origin from network.topics t
          where network.normalise_topic_name(t.specific_name) = network.normalise_topic_name($1)`,
        [proposal.specificName],
      );
      if (existing !== undefined) return { wasAdded: false, topic: postedTopicFromRow(existing) };

      const [named] = await sql.query<{ base_id: string; broad_name: string }>(
        `select network.topic_slug($1) as base_id,
                coalesce((select t.broad_name from network.topics t
                           where network.normalise_topic_name(t.broad_name)
                                 = network.normalise_topic_name($2)
                           order by t.sort_order limit 1), $2) as broad_name`,
        [proposal.specificName, proposal.broadName],
      );
      if (named === undefined) throw new Error('No id came back.');
      const id = await freeTopicId(sql, named.base_id);
      await sql.query(
        `insert into network.topics
           (id, broad_name, specific_name, example, is_active, origin, sort_order, added_on)
         values ($1, $2, $3, $4, true, 'added',
                 (select coalesce(max(t.sort_order), 0) + 10 from network.topics t),
                 network.atlantic_day($5::timestamptz))`,
        [
          id,
          named.broad_name,
          proposal.specificName,
          proposal.example,
          ctx.clock.now().toISOString(),
        ],
      );
      return {
        wasAdded: true,
        topic: { specificName: proposal.specificName, startingTopicId: null, isAddedTopic: true },
      };
    });
  } catch (error) {
    const code = (error as { code?: unknown }).code;
    throw new NewTopicSaveError(blockerId, typeof code === 'string' ? code : 'none');
  }
}

/**
 * Puts the dataset's companies, founders and teammates into the made-up OS of a test database.
 *
 * A teammate who is a founder in the file is inserted once, as a founder; every other teammate
 * as a team member without a login.
 *
 * @returns each founder's sign-in id and the names the OS now holds for them, by `founder_id`.
 */
async function insertDatasetPeople(
  ctx: TestContext,
  founderRows: readonly CsvRow[],
): Promise<Map<string, DatasetFounder & { readonly personId: string }>> {
  const rowsByCompany = new Map<string, CsvRow[]>();
  for (const row of founderRows) {
    const companyId = column(row, 'company_id');
    rowsByCompany.set(companyId, [...(rowsByCompany.get(companyId) ?? []), row]);
  }

  const founders = new Map<string, DatasetFounder & { readonly personId: string }>();
  for (const companyRows of rowsByCompany.values()) {
    const [firstRow] = companyRows;
    if (firstRow === undefined) continue;
    const companyName = column(firstRow, 'company');
    const company = await insertCompany(ctx, {
      name: companyName,
      description: column(firstRow, 'what_the_company_does'),
    });

    const founderNames = companyRows.map((row) => column(row, 'name'));
    const teamMemberNames = new Set(
      companyRows
        .flatMap((row) => readList(column(row, 'teammates')))
        .filter((name) => !founderNames.includes(name)),
    );
    for (const name of teamMemberNames) await insertTeamMember(ctx, company, name);

    for (const row of companyRows) {
      const fullName = column(row, 'name');
      const person = await insertFounder(ctx, company, { fullName });
      founders.set(column(row, 'founder_id'), {
        founderId: column(row, 'founder_id'),
        personId: person.id,
        knownNames: {
          ownName: fullName,
          teammateNames: [...founderNames.filter((name) => name !== fullName), ...teamMemberNames],
          companyName,
        },
      });
    }
  }
  return founders;
}

/**
 * The topic a card sits under when it carries no new topic. A card that offers one ends where
 * the app's save puts it (`acceptNewTopic`).
 */
function postedTopicOf(card: TidiedBlocker): PostedTopic {
  if (card.topic.kind === 'nothing_fits' || card.topic.kind === 'not_sure') {
    return { specificName: null, startingTopicId: null, isAddedTopic: false };
  }
  const { topic } = card.topic;
  const isAddedTopic = topic.origin === 'added';
  return {
    specificName: topic.specificName,
    startingTopicId: isAddedTopic ? null : topic.id,
    isAddedTopic,
  };
}

/** Where a run has got to, for a caller that shows progress. Ids and counts only. */
export interface TidyRowProgress {
  readonly blockerId: string;
  /** 1 for the first row. */
  readonly position: number;
  readonly total: number;
  readonly durationMs: number;
  /** True when this row's card is the fallback card (C8). */
  readonly fellBack: boolean;
}

/** What a run may change. Every part is optional: the defaults are the stand-in's run. */
export interface TidyDatasetOptions {
  /** What fills the AI seam. Default: the rule-based stand-in (C9). */
  readonly provider?: TidyProvider;
  /** Settings to change for the run, for example a longer `aiTimeoutMs` for a real service. */
  readonly config?: Partial<AppConfig>;
  /** Called after each row. */
  readonly onRow?: (progress: TidyRowProgress) => void;
}

/**
 * Sends the 57 blockers through the tidy step, in file order, accepting every offered new topic
 * (see the file header).
 *
 * @returns what each row was sent as, what came back and the cards made from it. Call `close()`
 *   when the test file is done.
 */
export async function runTidyDataset(options: TidyDatasetOptions = {}): Promise<TidyDatasetRun> {
  const ctx = await createTestContext({ config: options.config });
  const startingTopics = await insertDatasetStartingTopics(ctx);
  const founderRows = await readTestDataset(ctx, 'founders');
  const blockerRows = await readTestDataset(ctx, 'blockers');
  const founders = await insertDatasetPeople(ctx, founderRows);

  const recording = createRecordingProvider(options.provider ?? createRulesTidyProvider());
  const fallbacks = createFallbackRecorder();
  const addedTopicNames: string[] = [];
  const rows: TidiedRow[] = [];
  const blockers = blockerRows.map(toBlocker);

  for (const row of blockers) {
    const founder = founders.get(row.founderId);
    if (founder === undefined) throw new Error(`${row.id} names a founder the dataset lacks.`);
    const asFounder = {
      ...(await personContext(ctx, founder.personId)),
      logger: fallbacks.logger,
      connections: { ...ctx.connections, ai: recording.provider },
    };

    const fallbackLinesBefore = fallbacks.lines.length;
    const startedAt = performance.now();
    const outcome = await tidyBlocker(asFounder, { text: row.text });
    const durationMs = performance.now() - startedAt;
    const exchange = recording.exchanges.at(-1);
    if (exchange === undefined || recording.exchanges.length !== rows.length + 1) {
      throw new Error(`${row.id} did not make exactly one request to the AI seam.`);
    }
    const fallback = fallbacks.lines[fallbackLinesBefore] ?? null;
    options.onRow?.({
      blockerId: row.id,
      position: rows.length + 1,
      total: blockers.length,
      durationMs,
      fellBack: fallback !== null,
    });

    const postedCards = outcome.kind === 'not_a_blocker' ? [] : (outcome.split ?? [outcome.asOne]);
    const postedTopics: PostedTopic[] = [];
    for (const card of postedCards) {
      if (card.topic.kind !== 'nothing_fits') {
        postedTopics.push(postedTopicOf(card));
        continue;
      }
      const offer = await readNewTopicOffer(asFounder, { offerToken: card.topic.offerToken });
      if (!offer.ok) throw new Error(`${row.id} carries a new-topic offer that does not verify.`);
      const accepted = await acceptNewTopic(ctx, row.id, offer.value);
      postedTopics.push(accepted.topic);
      if (accepted.wasAdded && accepted.topic.specificName !== null) {
        addedTopicNames.push(accepted.topic.specificName);
      }
    }

    rows.push({
      row,
      sentText: readMarkedOffBlockerText(exchange.request.blockerText),
      request: exchange.request,
      rawAnswer: exchange.answer,
      durationMs,
      outcome,
      fallback,
      postedCards,
      everyCard: outcome.kind === 'not_a_blocker' ? [] : [outcome.asOne, ...(outcome.split ?? [])],
      postedTopics,
    });
  }

  return {
    rows,
    founders,
    startingTopicIds: startingTopics.map((topic) => topic.id),
    addedTopicNames,
    fallbackLogLines: fallbacks.lines,
    rowCounts: { founders: founderRows.length, blockers: blockerRows.length },
    close: () => ctx.db.close(),
  };
}

/**
 * Prints one score as one line: a measure, its count, row ids, and what it is to be read beside
 * (the word rules' own "run 2" figure of spec 06 E, the pass mark agreed for the real AI). Never
 * anything of a blocker's text (privacy rule 6).
 */
export function printScore(
  measure: string,
  score: string,
  rows: readonly string[] = [],
  compare: { readonly wordRulesRun2?: string; readonly aiPassMark?: string } = {},
): void {
  consoleLogger.info('tidy.dataset_score', {
    measure,
    score,
    rows: rows.join(' '),
    wordRulesRun2: compare.wordRulesRun2,
    aiPassMark: compare.aiPassMark,
  });
}

/** Finds one row of a run by its `blocker_id`. A missing id is a changed file. */
export function rowOf(run: TidyDatasetRun, blockerId: string): TidiedRow {
  const found = run.rows.find((each) => each.row.id === blockerId);
  if (found === undefined) throw new Error(`The dataset has no blocker ${blockerId}.`);
  return found;
}
