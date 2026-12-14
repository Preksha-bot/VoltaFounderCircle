/**
 * Opens the app's database.
 *
 * In the prototype that is Postgres running in-process (PGlite), kept on disk under
 * `<dataDirectory>/pgdata`, with every SQL file of `supabase/` applied before it is handed out
 * (ASSUMPTIONS A2). The composition root (`src/app-context/index.ts`) calls `openDatabase` once
 * per process. The local database allows one process per data folder, and PGlite does not
 * enforce that itself, so `openDatabase` takes a lock first (`./data-folder-lock.ts`): a script
 * that opens the same folder while `npm run dev` is running (`npm run db:reset`, `npm run job`)
 * is refused with a `DatabaseInUseError` instead of tearing the folder.
 *
 * How a Supabase Postgres adapter replaces it
 * -------------------------------------------
 * Everything above this folder is written against the `Database` port in `./types.ts`, so the
 * swap is contained here:
 *
 * 1. Add `src/db/postgres.ts` exporting `createPostgresDatabase(connectionString)`, which
 *    implements `Database` over a Postgres driver's connection pool:
 *    - `query` runs one parameterised statement on a pooled connection;
 *    - `transaction` takes ONE connection, runs `begin`, the work, then `commit` (or `rollback`
 *      when the work throws), and releases it. `runAs` in `./actor.ts` sets the role and the
 *      sign-in claims with `set_config(..., true)`, which lasts for that transaction only, so
 *      the transaction must stay on one connection (use Supabase's session pooler or a direct
 *      connection, not statement-level pooling);
 *    - `runScript` is not needed: migrations go to a real project through the Supabase CLI.
 * 2. Connect as a role that may `set role authenticated` and `set role service_role` (on
 *    Supabase: the `authenticator` role, or `postgres`), with the connection string in a
 *    server-only setting.
 * 3. In `openDatabase` below, return that adapter instead of PGlite and drop the `migrate` call
 *    and the `supabase/standins` folder: a Supabase project already has the roles, `auth.uid()`
 *    and the OS's own tables.
 *
 * Nothing in `src/features`, `src/app-context` or `src/connections` changes: `runAs` already
 * does what Supabase's Data API does for each request.
 */

import 'server-only';

import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import type { AppConfig } from '@/lib/config';

import { acquireDataFolderLock } from './data-folder-lock';
import { migrate } from './migrate';
import { createPgliteDatabase } from './pglite';
import type { Database } from './types';

export { DatabaseInUseError } from './data-folder-lock';
export type { Database, SqlExecutor } from './types';

/** The folder inside the data directory that PGlite keeps its files in. */
const PGLITE_FOLDER = 'pgdata';

/**
 * Returns the absolute folder the local database is kept in.
 *
 * @param config only `dataDirectory` is read.
 */
export function databaseDirectory(config: Pick<AppConfig, 'dataDirectory'>): string {
  return join(config.dataDirectory, PGLITE_FOLDER);
}

/**
 * PROTOTYPE ONLY. Deletes the local database folder, for `scripts/db-reset.ts`: migrations are
 * recorded by file name, so only a deleted folder gives a true rebuild. The next
 * `openDatabase` builds a new one.
 *
 * The folder's lock is held while it is deleted, so a database that is open anywhere (this
 * process included: call `closeAppContext()` first) is refused and left exactly as it was.
 *
 * @param config only `dataDirectory` is read.
 * @returns the folder that was deleted.
 * @throws DatabaseInUseError when the database is open in a running process.
 */
export async function deleteDatabaseFolder(
  config: Pick<AppConfig, 'dataDirectory'>,
): Promise<string> {
  const directory = databaseDirectory(config);
  const lock = acquireDataFolderLock(directory);
  try {
    await rm(directory, { recursive: true, force: true });
  } finally {
    lock.release();
  }
  return directory;
}

/**
 * Opens the database under `config.dataDirectory` and brings it up to date.
 *
 * The folder's lock is taken first and given back when the returned database is closed, so one
 * process at a time has the folder (`./data-folder-lock.ts`).
 *
 * @param config only `dataDirectory` is read.
 * @param supabaseDirectory the folder holding `standins/` and `migrations/`. Every way the app
 *   is started runs from the project folder, so the default is `./supabase`.
 * @returns the open database. The caller owns it and closes it.
 * @throws DatabaseInUseError when the folder is already open in a running process. Nothing is
 *   opened or changed in that case.
 */
export async function openDatabase(
  config: Pick<AppConfig, 'dataDirectory'>,
  supabaseDirectory: string = join(process.cwd(), 'supabase'),
): Promise<Database> {
  const directory = databaseDirectory(config);
  const lock = acquireDataFolderLock(directory);
  /** Closes the database, then gives the folder back, whether or not the close worked. */
  const closeAndRelease = async (db: Database): Promise<void> => {
    try {
      await db.close();
    } finally {
      lock.release();
    }
  };

  let db: Database;
  try {
    db = await createPgliteDatabase(directory);
  } catch (error) {
    lock.release();
    throw error;
  }
  try {
    await migrate(db, supabaseDirectory);
  } catch (error) {
    // A half-migrated database must not stay open, nor keep the folder's lock.
    await closeAndRelease(db);
    throw error;
  }
  return { ...db, close: () => closeAndRelease(db) };
}
