/**
 * A fresh database for one test file.
 *
 * Every database test builds its own in-memory Postgres with all stand-ins and migrations
 * applied, so tests never share state and never depend on the order they run in.
 */

import { join } from 'node:path';

import { runAs } from '@/db/actor';
import { migrate } from '@/db/migrate';
import { createPgliteDatabase } from '@/db/pglite';
import type { Database, SqlExecutor } from '@/db/types';

/** The `supabase/` folder of this project. Vitest runs from the project root. */
export const SUPABASE_DIRECTORY = join(process.cwd(), 'supabase');

/** Opens an empty in-memory database and applies every SQL file to it. */
export async function createTestDatabase(): Promise<Database> {
  const db = await createPgliteDatabase();
  await migrate(db, SUPABASE_DIRECTORY);
  return db;
}

/** Runs `work` as the signed-in person `personId`, with row rules applied. */
export function asPersonInTest<T>(
  db: Database,
  personId: string,
  work: (sql: SqlExecutor) => Promise<T>,
): Promise<T> {
  return runAs(db, { kind: 'person', personId }, work);
}

/** Runs `work` the way a scheduled job does, with row rules bypassed. */
export function asServiceInTest<T>(
  db: Database,
  work: (sql: SqlExecutor) => Promise<T>,
): Promise<T> {
  return runAs(db, { kind: 'service' }, work);
}
