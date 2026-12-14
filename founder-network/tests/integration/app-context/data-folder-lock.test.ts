/**
 * One process at a time on the local database folder (`src/db/data-folder-lock.ts`; ASSUMPTIONS
 * A2). The database is opened for real on a throwaway folder: a second open is refused before
 * anything is touched, a lock left by a process that has ended is taken over, and the folder
 * cannot be deleted while it is open.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { databaseDirectory, DatabaseInUseError, deleteDatabaseFolder, openDatabase } from '@/db';
import type { Database } from '@/db/types';

/** The id of a process that has ended: a child that ran nothing and was waited for. */
function endedProcessId(): number {
  const child = spawnSync(process.execPath, ['-e', '']);
  return child.pid;
}

describe('the lock on the local database folder', () => {
  let dataDirectory: string;
  /** A `supabase/` folder with no SQL file in it: the lock is the same for an empty database. */
  let sqlDirectory: string;
  let lockFile: string;
  const open: Database[] = [];

  /** Opens the database of the test's folder and remembers it, so it is always closed. */
  async function openHere(): Promise<Database> {
    const db = await openDatabase({ dataDirectory }, sqlDirectory);
    open.push(db);
    return db;
  }

  /** Closes a database a test opened, so the clean-up does not close it twice. */
  async function closeHere(db: Database): Promise<void> {
    open.splice(open.indexOf(db), 1);
    await db.close();
  }

  beforeEach(() => {
    dataDirectory = mkdtempSync(join(tmpdir(), 'founder-network-lock-'));
    sqlDirectory = join(dataDirectory, 'supabase');
    for (const folder of ['standins', 'migrations']) {
      mkdirSync(join(sqlDirectory, folder), { recursive: true });
    }
    lockFile = `${databaseDirectory({ dataDirectory })}.lock`;
  });

  afterEach(async () => {
    for (const db of open.splice(0)) await db.close();
    rmSync(dataDirectory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  it('is held, with this process’s id, for as long as the database is open', async () => {
    const db = await openHere();
    const whileOpen = readFileSync(lockFile, 'utf8');

    await closeHere(db);

    expect(whileOpen).toBe(String(process.pid));
    expect(existsSync(lockFile)).toBe(false);
  });

  it('refuses a second open of the same folder, says which folder and what to stop, and leaves the first open working', async () => {
    const first = await openHere();
    await first.query(`create table public.kept (n integer)`);

    const refusal: unknown = await openDatabase({ dataDirectory }, sqlDirectory).catch(
      (error: unknown) => error,
    );

    expect(refusal).toBeInstanceOf(DatabaseInUseError);
    const message = refusal instanceof Error ? refusal.message : '';
    expect(message).toContain(databaseDirectory({ dataDirectory }));
    expect(message).toContain(`process id ${process.pid}`);
    expect(message).toContain('npm run dev');
    // The refused open took nothing from the one that holds the folder.
    expect(readFileSync(lockFile, 'utf8')).toBe(String(process.pid));
    expect(await first.query(`select count(*)::int as rows from public.kept`)).toEqual([
      { rows: 0 },
    ]);
  });

  it('can be opened again once the first open is closed, with what was saved', async () => {
    const first = await openHere();
    await first.query(`create table public.kept (n integer)`);
    await first.query(`insert into public.kept (n) values (7)`);
    await closeHere(first);

    const second = await openHere();

    expect(await second.query(`select n from public.kept`)).toEqual([{ n: 7 }]);
  });

  it('takes over a lock left by a process that has ended, as a server stopped with Ctrl+C leaves one', async () => {
    writeFileSync(lockFile, String(endedProcessId()));

    await openHere();

    expect(readFileSync(lockFile, 'utf8')).toBe(String(process.pid));
  });

  it('takes over a lock file that names no process', async () => {
    writeFileSync(lockFile, 'not a process id');

    await openHere();

    expect(readFileSync(lockFile, 'utf8')).toBe(String(process.pid));
  });

  it('gives the folder back when the database cannot be brought up to date', async () => {
    const noSuchSqlFolder = join(dataDirectory, 'no-supabase-folder');

    await expect(openDatabase({ dataDirectory }, noSuchSqlFolder)).rejects.toThrow();

    expect(existsSync(lockFile)).toBe(false);
  });

  it('refuses to delete the folder of a database that is open, and deletes it once closed', async () => {
    const db = await openHere();
    const folder = databaseDirectory({ dataDirectory });

    await expect(deleteDatabaseFolder({ dataDirectory })).rejects.toBeInstanceOf(
      DatabaseInUseError,
    );
    expect(existsSync(join(folder, 'PG_VERSION'))).toBe(true);

    await closeHere(db);
    expect(await deleteDatabaseFolder({ dataDirectory })).toBe(folder);
    expect(existsSync(folder)).toBe(false);
    expect(existsSync(lockFile)).toBe(false);
  });
});
