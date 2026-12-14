/**
 * One process at a time on the local database folder (ASSUMPTIONS A2).
 *
 * PGlite is Postgres running inside the process that opened it, and it does not stop a second
 * process from opening the same folder: both then write the same files, the later close wins,
 * and the folder is left torn or unopenable with no error to say why. `npm run db:reset` while
 * `npm run dev` is running was enough to do it. So the app takes a lock of its own before it
 * opens the folder, and a second process is refused with a sentence that says what to stop.
 *
 * The lock is a small file beside the folder, `<folder>.lock`, that holds the id of the process
 * which has the database open. It is beside the folder and not in it, so `db:reset`, which
 * deletes the folder, keeps holding it.
 *
 * A lock left behind is taken over: a development server is usually stopped with Ctrl+C, which
 * ends the process without closing the database. A lock whose process no longer exists is
 * therefore not a refusal. What this cannot rule out, without an operating-system lock that
 * Node does not offer: two processes started in the same instant after such a stop could both
 * take the stale lock over. A person starting two commands by hand does not do that.
 *
 * PROTOTYPE ONLY: a Supabase Postgres takes many connections, and this file goes with
 * `./pglite.ts`.
 */

import 'server-only';

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** What Node reports when a file that must not exist yet already does. */
const ALREADY_EXISTS = 'EEXIST';
/** What Node reports for a process id that exists but belongs to someone else. */
const NOT_OURS_TO_SIGNAL = 'EPERM';

/**
 * Thrown when the local database folder is already open in another process (or, in one process,
 * opened a second time without closing the first).
 *
 * The message is written to be shown to whoever started the app or the script: it names the
 * folder, the process and what to do. It holds nothing of a person's (privacy rule 6).
 */
export class DatabaseInUseError extends Error {
  constructor(databaseDirectory: string, lockFile: string, holderProcessId: number | null) {
    const holder = holderProcessId === null ? '' : ` (process id ${holderProcessId})`;
    super(
      `The local database in ${databaseDirectory} is in use by another process${holder}. It ` +
        'allows one process at a time: stop that process first (for example "npm run dev"), ' +
        `then try again. If no such process is running, delete the file ${lockFile}.`,
    );
    this.name = 'DatabaseInUseError';
  }
}

/** A held lock on one database folder. */
export interface DataFolderLock {
  /** Gives the folder back. Safe to call more than once. */
  release(): void;
}

/** The lock file of a database folder: beside it, never inside it. */
export function lockFileOf(databaseDirectory: string): string {
  return `${databaseDirectory}.lock`;
}

function errorCodeOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined;
  return typeof error.code === 'string' ? error.code : undefined;
}

/** The process id a lock file holds, or null when the file is gone or holds something else. */
function readHolder(lockFile: string): number | null {
  try {
    const processId = Number(readFileSync(lockFile, 'utf8').trim());
    return Number.isSafeInteger(processId) && processId > 0 ? processId : null;
  } catch {
    return null;
  }
}

/** True when a process with this id exists. Signal 0 asks without sending anything. */
function isRunning(processId: number): boolean {
  try {
    process.kill(processId, 0);
    return true;
  } catch (error) {
    return errorCodeOf(error) === NOT_OURS_TO_SIGNAL;
  }
}

/** Creates the lock file for this process. False when one is already there. */
function tryCreate(lockFile: string): boolean {
  try {
    // 'wx': create, and fail if the file exists. The check and the write are one step.
    writeFileSync(lockFile, String(process.pid), { flag: 'wx' });
    return true;
  } catch (error) {
    if (errorCodeOf(error) === ALREADY_EXISTS) return false;
    throw error;
  }
}

/**
 * Takes the lock on a database folder for this process, before the folder is opened or deleted.
 *
 * - A lock held by a running process is a refusal, this process included: the composition root
 *   opens the database once (`src/app-context/index.ts`).
 * - A lock whose process has ended, or a lock file that holds no process id, is stale and is
 *   taken over.
 *
 * @param databaseDirectory the folder PGlite keeps its files in (`databaseDirectory(config)`).
 * @returns the lock. The caller releases it when the database is closed.
 * @throws DatabaseInUseError when another running process holds the folder.
 */
export function acquireDataFolderLock(databaseDirectory: string): DataFolderLock {
  const lockFile = lockFileOf(databaseDirectory);
  mkdirSync(dirname(lockFile), { recursive: true });

  if (!tryCreate(lockFile)) {
    const holder = readHolder(lockFile);
    if (holder !== null && isRunning(holder)) {
      throw new DatabaseInUseError(databaseDirectory, lockFile, holder);
    }
    rmSync(lockFile, { force: true });
    if (!tryCreate(lockFile)) {
      // Someone else took the stale lock over between the two lines above.
      throw new DatabaseInUseError(databaseDirectory, lockFile, readHolder(lockFile));
    }
  }

  let isHeld = true;
  return {
    release: () => {
      if (!isHeld) return;
      isHeld = false;
      rmSync(lockFile, { force: true });
    },
  };
}
