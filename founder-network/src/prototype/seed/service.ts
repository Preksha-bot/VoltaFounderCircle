/**
 * PROTOTYPE ONLY. The seed and the reset (ASSUMPTIONS J2, J4, D1, I3; spec 09 Part C;
 * `docs/database.md`, section 12). This folder goes when the stand-ins go.
 *
 * What is written, and as whom:
 * 1. AS THE SERVICE, in one transaction: the made-up Founder OS (22 companies, 25 founders, the
 *    teammates with no login, one staff member, one coach, Volta's consent list for the
 *    directory, and what each company shows on its directory card with the founders' photos:
 *    `./directory-profiles.ts`), the starting topic list, the pilot list (every founder but
 *    one), settings rows with made-up contact details, and the dataset's been-there history.
 * 2. AS EACH FOUNDER, through the database's own functions and with past dates passed in: about
 *    ten blockers, one reply, one call offer and three closes. The lock, the cap and the
 *    triggers therefore hold for seeded rows exactly as for rows the app saves: nothing here
 *    writes a shared row, a log row, an outcome's shared answer or a derived been-there record.
 *    One of the blockers is posted with a new topic, which the database adds to the list as it
 *    does for any founder (D2, D4), so Volta staff have an added topic to add to the main list, rename or merge
 *    (Laura 20 Nov, L5).
 * 3. AS THE SERVICE again: the one ask "already sent", as the weekly job would have saved it.
 *
 * Everything is made up (privacy rule 8) and nothing is logged but counts (privacy rule 6).
 *
 * A database seeded before the directory card existed (Preksha, 30 Nov) is topped up by
 * `ensureSeeded`: when the OS holds companies and no directory profile, the cards' details are
 * written, matched to the companies and founders by name, and nothing else is touched. In the
 * same way, a database seeded before "Help you've given" (Preksha, 30 Nov) gets the few replies
 * and the call offer one founder has given (`./help-given-samples.ts`), where they can still be
 * sent.
 *
 * A reset also undoes what Volta staff did to the topic list (a rename, a merge: Laura 20 Nov,
 * L5): the record of those changes is emptied through a stand-in database function, because no
 * role of the app may write it (`deleteAllPrototypeData` in `./repository.ts`).
 */

import 'server-only';

import type { AppContext } from '@/app-context';
import { asService } from '@/app-context/database';
import { runAs } from '@/db/actor';
import type { SqlExecutor } from '@/db/types';
import { isoWeekOf } from '@/features/matching';
import type { CsvRow } from '@/lib/csv';
import { DATASET_FILES, readDataset, type DatasetName } from '@/lib/dataset';

import { planDirectoryProfiles, planFounderPhotos } from './directory-profiles';
import { topUpHelpGivenSamples } from './help-given-samples';
import { topUpAnswerHelpfulMarks } from './answer-helpful-marks';
import {
  earliestBeenThereDay,
  findCleanBlockerRows,
  planBeenThere,
  planOsData,
  planStartingTopics,
  SeedDataError,
} from './dataset-plan';
import {
  pilotStartedAt,
  planDirectoryConsents,
  planHistory,
  planPilotList,
  planSettings,
  planVoltaPeople,
} from './plan';
import {
  closeSeedBlocker,
  deleteAllPrototypeData,
  hasPeople,
  insertAsks,
  insertBeenThereHistory,
  insertCompanies,
  insertDirectoryConsents,
  insertDirectoryProfiles,
  insertPeople,
  insertPilotList,
  insertSeedCallOffer,
  insertSeedReply,
  insertSettings,
  insertStartingTopics,
  insertTeamMembers,
  needsDirectoryProfiles,
  postSeedBlocker,
  selectPrototypeDataCounts,
  updateFounderPhotos,
} from './repository';
import type {
  PrototypeDataCounts,
  SeedBeenThere,
  SeedDirectoryConsent,
  SeedHistory,
  SeedOsData,
  SeedPerson,
  SeedSettings,
  SeedTopic,
} from './types';

/** Everything one seed writes, worked out from the dataset and one "now" before anything is saved. */
interface SeedPlan {
  readonly os: SeedOsData;
  /** J2: the made-up staff member and coach. */
  readonly voltaPeople: readonly SeedPerson[];
  /** Connection C11 (Laura 20 Nov, L4): the answers on Volta's consent form. */
  readonly directoryConsents: readonly SeedDirectoryConsent[];
  /** D1: the 26 starting topics and "Something else". */
  readonly topics: readonly SeedTopic[];
  /** The day the starting list is said to have begun, as `YYYY-MM-DD`. */
  readonly topicsAddedOn: string;
  /** I3: every founder but one. */
  readonly pilotFounders: readonly SeedPerson[];
  readonly pilotStartedAt: Date;
  readonly settings: readonly SeedSettings[];
  /** J4: the dataset's records under a starting topic. */
  readonly beenThere: readonly SeedBeenThere[];
  readonly history: SeedHistory;
}

/**
 * Reads one file of the dataset (CONTRACTS, section 0, rule 13), or says which file could not be
 * read. The reader's own error is translated, not passed on: the person who ran the seed needs
 * the file's name and the setting to check, and a seed's failure is reported by its kind only
 * unless it is a `SeedDataError` (privacy rule 6).
 *
 * @throws SeedDataError naming the file, when it is missing or is not readable CSV.
 */
async function readDatasetFile(directory: string, name: DatasetName): Promise<CsvRow[]> {
  try {
    return await readDataset(directory, name);
  } catch {
    throw new SeedDataError(
      `${DATASET_FILES[name]} is missing from the dataset folder (the setting ` +
        'DATASET_DIRECTORY) or is not readable CSV',
    );
  }
}

/** What a seed is worked out from: where the dataset is, and the "now" its dates count back from. */
type SeedSource = Pick<AppContext, 'config' | 'clock'>;

/**
 * Reads the four dataset files and works out the whole seed. Nothing is saved here, so a dataset
 * that cannot be read or has changed shape stops a seed, and a reset, before a single row is
 * touched.
 *
 * @throws SeedDataError when a file cannot be read or the dataset is not as spec 09 Part C
 *   describes it.
 */
async function readSeedPlan(ctx: SeedSource): Promise<SeedPlan> {
  const directory = ctx.config.datasetDirectory;
  // One after the other, so a missing folder is always reported by the same file's name.
  const founderRows = await readDatasetFile(directory, 'founders');
  const topicRows = await readDatasetFile(directory, 'topics');
  const beenThereRows = await readDatasetFile(directory, 'beenThere');
  const blockerRows = await readDatasetFile(directory, 'blockers');

  const os = planOsData(founderRows);
  const topics = planStartingTopics(topicRows);
  const now = ctx.clock.now();
  return {
    os,
    voltaPeople: planVoltaPeople(),
    directoryConsents: planDirectoryConsents(os.founders),
    topics,
    topicsAddedOn: earliestBeenThereDay(beenThereRows),
    pilotFounders: planPilotList(os.founders),
    pilotStartedAt: pilotStartedAt(now),
    settings: planSettings(os.founders),
    beenThere: planBeenThere(beenThereRows, os.founders, topics),
    history: planHistory({
      cleanRows: findCleanBlockerRows(blockerRows, topics),
      founders: os.founders,
      now,
      weekOf: isoWeekOf,
    }),
  };
}

/**
 * Writes what each made-up company shows on its directory card and the founders' photos
 * (`./directory-profiles.ts`), matched by name to the companies and founders already written.
 * Safe to run twice: a company with a profile and a founder with a photo keep theirs.
 */
async function writeDirectoryProfiles(sql: SqlExecutor): Promise<void> {
  await insertDirectoryProfiles(sql, planDirectoryProfiles());
  await updateFounderPhotos(sql, planFounderPhotos());
}

/**
 * The top-up for a database seeded before the directory card existed: writes the cards'
 * details when the OS holds companies and no directory profile yet, and does nothing otherwise.
 * The founder's own data (blockers, settings, what the prototype did since) is not touched.
 */
async function topUpDirectoryProfiles(sql: SqlExecutor): Promise<void> {
  if (!(await needsDirectoryProfiles(sql))) return;
  await writeDirectoryProfiles(sql);
}

/**
 * Writes what a seed owns outright (`docs/database.md`, section 12), inside the caller's
 * service transaction. Companies go before the people who belong to them, and topics before the
 * records filed under them.
 */
async function writeBaseData(sql: SqlExecutor, plan: SeedPlan): Promise<void> {
  await insertCompanies(sql, plan.os.companies);
  await insertPeople(sql, [...plan.os.founders, ...plan.voltaPeople]);
  await insertTeamMembers(sql, plan.os.teamMembers);
  await writeDirectoryProfiles(sql);
  await insertDirectoryConsents(sql, plan.directoryConsents);
  await insertStartingTopics(sql, plan.topics, plan.topicsAddedOn);
  await insertPilotList(
    sql,
    plan.pilotFounders.map((founder) => founder.id),
    plan.pilotStartedAt,
  );
  await insertSettings(sql, plan.settings);
  await insertBeenThereHistory(sql, plan.beenThere);
}

/**
 * Builds the seeded history as the people who made it (J4).
 *
 * Each step is a transaction of its own because each has its own actor: the database reads who
 * is posting, replying or closing from the sign-in id, never from a column the caller fills in.
 * The order is the order things can happen in: a blocker is posted; while it is open it gets a
 * reply, a call offer or an ask; then it is closed.
 *
 * G3, G7 (Laura 20 Nov, L2): a reply's words and a call offer's line go in as plain text, by the
 * helper, exactly as the help feature stores them. The row rules decide who reads them: the two
 * founders and Volta staff (privacy rule 4).
 *
 * Every row that carries a topic is written under a topic that is on the list (one blocker adds
 * its own as it is posted), and nothing here merges a topic: a been-there row under a merged
 * topic is refused (`topic_was_merged`).
 */
async function writeHistory(ctx: AppContext, history: SeedHistory): Promise<void> {
  const asFounder = <T>(personId: string, work: (sql: SqlExecutor) => Promise<T>): Promise<T> =>
    runAs(ctx.db, { kind: 'person', personId }, work);

  for (const blocker of history.blockers) {
    await asFounder(blocker.founderId, (sql) => postSeedBlocker(sql, blocker));
  }
  for (const reply of history.replies) {
    await asFounder(reply.helperId, (sql) => insertSeedReply(sql, reply));
  }
  for (const offer of history.callOffers) {
    await asFounder(offer.helperId, (sql) => insertSeedCallOffer(sql, offer));
  }
  await asService(ctx, (sql) => insertAsks(sql, history.asks));
  for (const close of history.closes) {
    await asFounder(close.founderId, (sql) => closeSeedBlocker(sql, close));
  }
  await topUpHelpGivenSamples(ctx); // G19: help Desmond Achebe gave (`./help-given-samples.ts`)
  await topUpAnswerHelpfulMarks(ctx); // F7: "This helped" counts (`./answer-helpful-marks.ts`)
}

/**
 * Writes the history, and takes everything back out if any step of it is refused. The history
 * cannot share one transaction (each actor needs their own), so without this a failure half-way
 * would leave people in the database, and `ensureSeeded` would take the half-seeded prototype
 * for a finished one.
 */
async function writeHistoryOrEmpty(ctx: AppContext, history: SeedHistory): Promise<void> {
  try {
    await writeHistory(ctx, history);
  } catch (error) {
    await asService(ctx, deleteAllPrototypeData);
    throw error;
  }
}

/** Logs what a seed left behind. Counts only (privacy rule 6). */
async function logSeeded(ctx: AppContext, event: string): Promise<void> {
  ctx.logger.info(event, { ...(await countPrototypeData(ctx)) });
}

/**
 * PROTOTYPE ONLY. Seeds the database from the made-up dataset when it holds no people yet (J2).
 * Otherwise it only tops up the directory cards' details if the database has none yet
 * (`topUpDirectoryProfiles`) and the help one founder has given where it can still be written
 * (`topUpHelpGivenSamples`, G19), and changes nothing else. The stand-in sign-in page calls it,
 * so the first visit to a fresh database has people to pick.
 *
 * - Idempotent: "has it been seeded" and the first inserts share one transaction, so two
 *   requests arriving together seed once.
 * - Deterministic: every id is derived from the row's own key in the dataset (`./ids.ts`), and
 *   every date is counted back from `ctx.clock.now()`.
 *
 * @throws SeedDataError when a dataset file cannot be read or the dataset is not as spec 09
 *   Part C describes it. Nothing is saved in that case.
 */
export async function ensureSeeded(ctx: AppContext): Promise<void> {
  // The common case, checked before the dataset is read: every later visit ends here.
  if (await asService(ctx, hasPeople)) {
    await asService(ctx, topUpDirectoryProfiles);
    await topUpHelpGivenSamples(ctx);
    await topUpAnswerHelpfulMarks(ctx);
    return;
  }

  const plan = await readSeedPlan(ctx);
  const wasSeededHere = await asService(ctx, async (sql) => {
    if (await hasPeople(sql)) return false;
    await writeBaseData(sql, plan);
    return true;
  });
  if (!wasSeededHere) return;

  await writeHistoryOrEmpty(ctx, plan.history);
  await logSeeded(ctx, 'prototype.seeded');
}

/**
 * PROTOTYPE ONLY. Empties every table of ours and of the stand-ins (the outbox included) and
 * seeds again (J2: "Reset data" on `/prototype/controls`, and `npm run db:reset`).
 *
 * The clock's offset is not data and is left as it is: the new history is counted back from the
 * prototype's "now", wherever the clock stands. The dataset is read before anything is deleted,
 * and the emptying and the first inserts share one transaction, so a reset that cannot finish
 * its first half changes nothing.
 *
 * A topic that Volta staff renamed or merged (Laura 20 Nov, L5) goes back to the starting point
 * like everything else: the record of the change is emptied with the rest.
 *
 * @throws SeedDataError when a dataset file cannot be read or the dataset is not as spec 09
 *   Part C describes it. Nothing is changed in that case.
 */
export async function resetAndSeed(ctx: AppContext): Promise<void> {
  const plan = await readSeedPlan(ctx);
  await asService(ctx, async (sql) => {
    await deleteAllPrototypeData(sql);
    await writeBaseData(sql, plan);
  });
  await writeHistoryOrEmpty(ctx, plan.history);
  await logSeeded(ctx, 'prototype.reset');
}

/**
 * PROTOTYPE ONLY. Reads the dataset and works out the whole seed, saving nothing: the check
 * `npm run db:reset` makes BEFORE it deletes the local database, so that a dataset which cannot
 * be read leaves the database as it was, as the in-app reset already does.
 *
 * Needs no database. The clock only places the seed's dates; whether the dataset can be read and
 * planned does not depend on the time.
 *
 * @throws SeedDataError when a dataset file cannot be read or the dataset is not as spec 09
 *   Part C describes it.
 */
export async function checkSeedDataset(source: SeedSource): Promise<void> {
  await readSeedPlan(source);
}

/**
 * PROTOTYPE ONLY. Counts what the database holds, for `npm run db:reset` and the controls page.
 * Numbers only.
 */
export function countPrototypeData(ctx: AppContext): Promise<PrototypeDataCounts> {
  return asService(ctx, selectPrototypeDataCounts);
}
