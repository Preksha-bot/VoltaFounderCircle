/**
 * STAND-IN. SQL for the stand-in Founder OS's own monthly form: is this month's update in, and
 * the draft its Save button keeps (ASSUMPTIONS J3; `docs/database.md`, section 11).
 *
 * This file reads and writes `os.monthly_updates` and `os.monthly_update_drafts` directly. That
 * is allowed here and nowhere under `src/features/`: the shell IS the stand-in OS, and these are
 * its own tables. Every statement runs as the signed-in person (`asPerson`), so the stand-in
 * OS's row rules decide what comes back: a founder reads and saves their own company's rows
 * only.
 *
 * A submitted update is never written here. It is saved by the Founders Circle's one final
 * save (`network.submit_update_with_blockers`, which calls `network.mark_update_submitted`:
 * connection C3).
 */

import 'server-only';

import type { SqlExecutor } from '@/db/types';

/** A submitted update as the stand-in OS stores it. `answers` is `jsonb` and not yet checked. */
export interface SubmittedUpdateRow {
  readonly answers: unknown;
  readonly submittedAt: Date;
  readonly submittedBy: string;
  /** Null only if the person has since left the stand-in OS. */
  readonly submittedByName: string | null;
}

/** A saved draft as the stand-in OS stores it. `answers` is `jsonb` and not yet checked. */
export interface UpdateDraftRow {
  readonly answers: unknown;
  readonly savedAt: Date;
}

interface SubmittedUpdateDbRow {
  answers: unknown;
  submitted_at: Date;
  submitted_by: string;
  submitted_by_name: string | null;
}

interface UpdateDraftDbRow {
  answers: unknown;
  saved_at: Date;
}

/** Reads a company's submitted update for one month, or null when it is not in. */
export async function selectSubmittedUpdate(
  sql: SqlExecutor,
  companyId: string,
  month: string,
): Promise<SubmittedUpdateRow | null> {
  const [row] = await sql.query<SubmittedUpdateDbRow>(
    `select u.answers, u.submitted_at, u.submitted_by, p.full_name as submitted_by_name
     from os.monthly_updates u
     left join os.people p on p.id = u.submitted_by
     where u.company_id = $1 and u.month = $2`,
    [companyId, month],
  );
  if (row === undefined) return null;
  return {
    answers: row.answers,
    submittedAt: row.submitted_at,
    submittedBy: row.submitted_by,
    submittedByName: row.submitted_by_name,
  };
}

/** Reads a company's saved draft for one month, or null when Save was never pressed. */
export async function selectUpdateDraft(
  sql: SqlExecutor,
  companyId: string,
  month: string,
): Promise<UpdateDraftRow | null> {
  const [row] = await sql.query<UpdateDraftDbRow>(
    `select d.answers, d.saved_at
     from os.monthly_update_drafts d
     where d.company_id = $1 and d.month = $2`,
    [companyId, month],
  );
  return row === undefined ? null : { answers: row.answers, savedAt: row.saved_at };
}

/** What `upsertUpdateDraft` saves. */
export interface UpdateDraftToSave {
  readonly companyId: string;
  readonly month: string;
  /** The stand-in form's own answers, by question name. */
  readonly answers: Readonly<Record<string, string>>;
  /** From the app's clock. */
  readonly savedAt: Date;
  readonly savedBy: string;
}

/**
 * Saves a draft: one row per company per month, so a second Save replaces the first
 * (`docs/database.md`, section 11, gives this statement).
 */
export async function upsertUpdateDraft(sql: SqlExecutor, draft: UpdateDraftToSave): Promise<void> {
  await sql.query(
    `insert into os.monthly_update_drafts (company_id, month, answers, saved_at, saved_by)
     values ($1, $2, $3::jsonb, $4, $5)
     on conflict (company_id, month) do update
       set answers = excluded.answers, saved_at = excluded.saved_at, saved_by = excluded.saved_by`,
    [
      draft.companyId,
      draft.month,
      JSON.stringify(draft.answers),
      draft.savedAt.toISOString(),
      draft.savedBy,
    ],
  );
}

/** What `insertSubmittedUpdate` records. */
export interface SubmittedUpdateToSave {
  readonly companyId: string;
  readonly month: string;
  /** The stand-in form's own answers, by question name. */
  readonly answers: Readonly<Record<string, string>>;
  /** From the app's clock. */
  readonly submittedAt: Date;
  readonly submittedBy: string;
}

/**
 * Records a company's update for one month as submitted, when none is in yet (J3: one per
 * company per month). A second call for the same month leaves the first in place.
 */
export async function insertSubmittedUpdate(
  sql: SqlExecutor,
  update: SubmittedUpdateToSave,
): Promise<void> {
  await sql.query(
    `insert into os.monthly_updates (company_id, month, answers, submitted_at, submitted_by)
     values ($1, $2, $3::jsonb, $4, $5)
     on conflict on constraint monthly_updates_one_per_company_per_month do nothing`,
    [
      update.companyId,
      update.month,
      JSON.stringify(update.answers),
      update.submittedAt.toISOString(),
      update.submittedBy,
    ],
  );
}
