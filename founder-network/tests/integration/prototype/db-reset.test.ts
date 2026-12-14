/**
 * PROTOTYPE ONLY. `npm run db:reset`, run for real through `tsx` on a data folder of its own
 * (CONTRACTS, section 4, and section 0, rule 12; ASSUMPTIONS J2).
 *
 * No other test runs the script, and it is the one place where the seed meets the app's own
 * composition: the real `getAppContext()`, the database on disk and the real matching feature.
 * `DATA_DIRECTORY` points at a temporary folder, so the developer's own `.data` is never touched.
 */

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const runFile = promisify(execFile);

const PROJECT_ROOT = process.cwd();
const TSX_CLI = join(PROJECT_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const SCRIPT = join('scripts', 'db-reset.ts');
/** A script start, the SQL files and the seed on a database on disk: seconds, not milliseconds. */
const SCRIPT_TIMEOUT_MS = 120_000;

describe('npm run db:reset', () => {
  let dataDirectory: string;

  /** Runs the script as `package.json` does, on the temporary data folder. */
  async function runReset(settings: Record<string, string> = {}): Promise<string> {
    const { stdout } = await runFile(
      process.execPath,
      [TSX_CLI, '--conditions=react-server', SCRIPT],
      { cwd: PROJECT_ROOT, env: { ...process.env, DATA_DIRECTORY: dataDirectory, ...settings } },
    );
    return stdout;
  }

  beforeAll(async () => {
    dataDirectory = await mkdtemp(join(tmpdir(), 'founder-network-db-reset-'));
  });
  afterAll(() => rm(dataDirectory, { recursive: true, force: true }));

  it(
    'builds the database from nothing, seeds it and prints the counts of the dataset',
    async () => {
      const output = await runReset();

      expect(output).toContain('Companies: 22');
      expect(output).toContain('Founders: 25');
      expect(output).toContain('Staff and coaches: 2');
      // The 27 of the starting list and the one a seeded blocker added.
      expect(output).toContain('Topics: 28');
      expect(output).toContain('Founders on the pilot list: 24');
      expect(output).toContain('Answers on the consent form: 16');
      expect(output).toContain('Closed blockers: 3');
      expect(output).toContain('Replies: 3');
      expect(output).toContain('Call offers: 2');
      expect(existsSync(join(dataDirectory, 'pgdata', 'PG_VERSION'))).toBe(true);
    },
    SCRIPT_TIMEOUT_MS,
  );

  it(
    'deletes the database folder before rebuilding it, and gives the same counts again',
    async () => {
      const databaseFolder = join(dataDirectory, 'pgdata');
      await mkdir(databaseFolder, { recursive: true });
      // Something only a deleted folder gets rid of.
      const leftover = join(databaseFolder, 'left-from-before.txt');
      await writeFile(leftover, 'left from before');
      const countsOf = (output: string): string[] =>
        output.split('\n').filter((line) => /^ {2}.+: \d+\s*$/.test(line));

      const first = await runReset();
      const second = await runReset();

      expect(existsSync(leftover)).toBe(false);
      expect(countsOf(first)).toHaveLength(15);
      expect(countsOf(second)).toEqual(countsOf(first));
    },
    SCRIPT_TIMEOUT_MS,
  );

  /** Runs the script expecting it to fail, and returns what it printed. */
  async function runFailingReset(
    settings: Record<string, string> = {},
  ): Promise<{ code: unknown; stdout: string; stderr: string }> {
    const failure: unknown = await runReset(settings).catch((error: unknown) => error);
    if (!(failure instanceof Error)) throw new Error('Expected the script to fail.');
    const printed = (stream: string): string =>
      stream in failure ? String(Reflect.get(failure, stream)) : '';
    return {
      code: Reflect.get(failure, 'code'),
      stdout: printed('stdout'),
      stderr: printed('stderr'),
    };
  }

  /** Builds the database, then leaves a file in its folder that only a deleted folder loses. */
  async function buildAndMark(): Promise<string> {
    await runReset();
    const marker = join(dataDirectory, 'pgdata', 'left-from-before.txt');
    await writeFile(marker, 'left from before');
    return marker;
  }

  it(
    'leaves the database as it was when the dataset cannot be read, and says which file is missing, not a stack',
    async () => {
      const marker = await buildAndMark();

      const failure = await runFailingReset({
        DATASET_DIRECTORY: join(dataDirectory, 'no-dataset-here'),
      });

      expect(failure.code).toBe(1);
      expect(failure.stderr).toContain('test-founders.csv is missing from the dataset folder');
      expect(failure.stderr).toContain('The database was not reset. It is as it was.');
      // The failure's kind and what to check, never a stack or the reader's own message
      // (privacy rule 6).
      expect(failure.stderr).not.toMatch(/ENOENT|^\s+at /m);
      // True of the folder too: the dataset is read before anything is deleted.
      expect(failure.stdout).not.toContain('Deleted the local database folder');
      expect(existsSync(marker)).toBe(true);
      expect(existsSync(join(dataDirectory, 'pgdata', 'PG_VERSION'))).toBe(true);
    },
    SCRIPT_TIMEOUT_MS,
  );

  it(
    'refuses to delete a database that a running process has open, and leaves it as it was',
    async () => {
      const marker = await buildAndMark();
      // What a running "npm run dev" leaves beside the folder: its process id. This test's own
      // process is one that is certainly running.
      const lockFile = join(dataDirectory, 'pgdata.lock');
      await writeFile(lockFile, String(process.pid));

      try {
        const failure = await runFailingReset();

        expect(failure.code).toBe(1);
        expect(failure.stderr).toContain('is in use by another process');
        expect(failure.stderr).toContain(`process id ${process.pid}`);
        expect(failure.stderr).toContain('The database was not reset. It is as it was.');
        expect(failure.stdout).not.toContain('Deleted the local database folder');
        expect(existsSync(marker)).toBe(true);
      } finally {
        await rm(lockFile, { force: true });
      }
    },
    SCRIPT_TIMEOUT_MS,
  );
});
