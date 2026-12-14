/**
 * The prototype's database: Postgres running in-process through PGlite.
 *
 * This machine has no Docker, so a local Supabase stack is not available. PGlite is real
 * Postgres compiled to WebAssembly, which lets the prototype use the same SQL, row-level
 * security, triggers and functions that will run on the Founder OS's Supabase project.
 *
 * To point the app at a Supabase project instead, implement `Database` over a Postgres driver
 * and return it from `openDatabase` in `src/db/index.ts`. Nothing else changes.
 */

import 'server-only';

import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

import { PGlite, type Transaction } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

import type { Database, SqlExecutor } from './types';

function executorOver(target: PGlite | Transaction): SqlExecutor {
  return {
    async query<Row extends object>(text: string, params: readonly unknown[] = []) {
      // The row shape is asserted by the caller's `Row` type; see `SqlExecutor.query`.
      const result = await target.query<Row>(text, [...params]);
      return result.rows;
    },
  };
}

/**
 * Opens a PGlite database.
 *
 * @param dataDirectory folder to keep the data in, or `undefined` for a throwaway in-memory
 *   database (used by tests).
 */
export async function createPgliteDatabase(dataDirectory?: string): Promise<Database> {
  if (dataDirectory !== undefined) {
    // PGlite creates the data folder itself, but not its parents.
    mkdirSync(dirname(dataDirectory), { recursive: true });
  }
  const pg = await PGlite.create({ dataDir: dataDirectory, extensions: { pgcrypto } });

  return {
    ...executorOver(pg),
    transaction: (work) => pg.transaction((tx) => work(executorOver(tx))),
    runScript: async (script) => {
      await pg.transaction(async (tx) => {
        await tx.exec(script);
      });
    },
    close: () => pg.close(),
  };
}
