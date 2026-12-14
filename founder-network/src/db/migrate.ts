/**
 * Applies the SQL files in `supabase/` to a database, once each, in file-name order.
 *
 * Two folders, kept apart on purpose:
 * - `supabase/standins/`: what Supabase and the Founder OS already provide (the `authenticated`
 *   and `service_role` roles, `auth.uid()`, the OS's own tables). Applied here only. Never
 *   applied to a real project.
 * - `supabase/migrations/`: our part. This is what goes to the Founder OS's project, through
 *   the Supabase CLI.
 */

import 'server-only';

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Database } from './types';

/** Folders applied in this order; files inside each are applied in name order. */
const SQL_FOLDERS = ['standins', 'migrations'] as const;

interface SqlFile {
  readonly name: string;
  readonly script: string;
}

function readSqlFiles(supabaseDirectory: string): SqlFile[] {
  return SQL_FOLDERS.flatMap((folder) => {
    const directory = join(supabaseDirectory, folder);
    return readdirSync(directory)
      .filter((file) => file.endsWith('.sql'))
      .sort()
      .map((file) => ({
        name: `${folder}/${file}`,
        script: readFileSync(join(directory, file), 'utf8'),
      }));
  });
}

/**
 * Brings `db` up to date and returns the names of the files it applied this time.
 *
 * Each file runs in its own transaction, together with the row that records it in
 * `public.applied_sql_files`. So a file that fails leaves nothing behind, and a second call
 * applies nothing.
 */
export async function migrate(db: Database, supabaseDirectory: string): Promise<string[]> {
  await db.runScript(`
    create table if not exists public.applied_sql_files (
      name text primary key,
      applied_at timestamptz not null default now()
    );
  `);
  const alreadyApplied = new Set(
    (await db.query<{ name: string }>('select name from public.applied_sql_files')).map(
      (row) => row.name,
    ),
  );

  const appliedNow: string[] = [];
  for (const file of readSqlFiles(supabaseDirectory)) {
    if (alreadyApplied.has(file.name)) continue;
    // File names come from our own folder listing, never from input; quotes are doubled anyway.
    const quotedName = file.name.replaceAll("'", "''");
    await db.runScript(
      `${file.script}\ninsert into public.applied_sql_files (name) values ('${quotedName}');`,
    );
    appliedNow.push(file.name);
  }
  return appliedNow;
}
