/**
 * PROTOTYPE ONLY. "This helped" marks on the three seeded answers, so Find help shows a count
 * from the start (Preksha, 30 Nov; ASSUMPTIONS F7). This folder goes when the stand-ins go.
 *
 * | Answer (dataset row, company)  | Marked by (all made up, each of another company)  | Count |
 * | ------------------------------ | ------------------------------------------------- | ----- |
 * | B48, Ember North (hiring)      | F08, F09, F13, F17, F24                           | 5     |
 * | B34, Loomstack (hiring)        | F25, F03, F08                                     | 3     |
 * | B02, Spatwell (grants)         | F13                                               | 1     |
 *
 * None of the markers is a founder the README's walk-through signs in as, and none is F20 (off
 * the pilot list), so whoever is signed in for the demo starts with no mark of their own and can
 * press the button; Sofia Martel (Loomstack) sees her own company's answer with its count of 3
 * and no button.
 *
 * Kept in one file (the plan, its two statements and the top-up) so the seed's shared files need
 * a line each. The marks are written as the service, in one statement, and the statement itself
 * leaves out a mark the row rules would refuse (a founder of the answer's own company, or one
 * without the network), so a top-up can never stop the sign-in page.
 *
 * `topUpAnswerHelpfulMarks` runs after the seeded history (a fresh seed and a reset) and on every
 * later `ensureSeeded` (a database seeded before "This helped" existed). It writes only while no
 * mark exists at all, so what founders press in the prototype is never added to or undone.
 */

import 'server-only';

import { asService } from '@/app-context/database';
import type { AppContext } from '@/app-context/types';
import type { SqlExecutor } from '@/db/types';
import { addDays } from '@/lib/clock';

import { seedId } from './ids';

/** Who marked which seeded answer, by dataset id: the blocker the answer closed, its markers. */
const PLANNED_MARKS: Readonly<Record<string, readonly string[]>> = {
  B48: ['F08', 'F09', 'F13', 'F17', 'F24'],
  B34: ['F25', 'F03', 'F08'],
  B02: ['F13'],
};

/** The marks are said to have been made this many days before the prototype's "now". */
const MARKED_DAYS_AGO = 1;

/** One planned mark: the seeded blocker whose answer is marked, and the founder who marked it. */
export interface SeedHelpfulMark {
  readonly blockerId: string;
  readonly personId: string;
}

/** The marks the seed writes, with the seeded ids of the blockers and founders. Pure. */
export function planHelpfulMarks(): SeedHelpfulMark[] {
  return Object.entries(PLANNED_MARKS).flatMap(([blockerKey, founderKeys]) =>
    founderKeys.map((founderKey) => ({
      blockerId: seedId('blocker', blockerKey),
      personId: seedId('person', founderKey),
    })),
  );
}

/** True when no founder has marked any answer yet. */
async function hasNoHelpfulMarks(sql: SqlExecutor): Promise<boolean> {
  const rows = await sql.query<{ has_none: boolean }>(
    `select not exists (select 1 from network.answer_helpful_marks) as has_none`,
  );
  return rows[0]?.has_none ?? false;
}

/**
 * Writes the planned marks on the answers the seeded blockers left, as the service. An answer
 * that is not there is skipped, and so is a marker of the answer's own company or one without
 * the network: the rules the row rules hold a founder to.
 */
async function insertHelpfulMarks(
  sql: SqlExecutor,
  marks: readonly SeedHelpfulMark[],
  markedAt: Date,
): Promise<void> {
  await sql.query(
    `insert into network.answer_helpful_marks (outcome_id, person_id, marked_at)
     select a.outcome_id, m.person_id, $2::timestamptz
     from jsonb_to_recordset($1::jsonb) as m (blocker_id uuid, person_id uuid)
     join network.outcomes o on o.blocker_id = m.blocker_id
     join network.shared_answers a on a.outcome_id = o.id
     join network.blockers b on b.id = o.blocker_id
     join os.people p on p.id = m.person_id
     where p.role = 'founder'
       and p.company_id <> b.company_id
       and network.person_has_network(m.person_id)
     on conflict on constraint answer_helpful_marks_one_per_founder_and_answer do nothing`,
    [
      JSON.stringify(
        marks.map((mark) => ({ blocker_id: mark.blockerId, person_id: mark.personId })),
      ),
      markedAt.toISOString(),
    ],
  );
}

/**
 * PROTOTYPE ONLY. Gives the seeded answers their "This helped" marks when no answer has a mark
 * yet, and does nothing otherwise. Dated from `ctx.clock.now()`.
 */
export async function topUpAnswerHelpfulMarks(ctx: AppContext): Promise<void> {
  const markedAt = addDays(ctx.clock.now(), -MARKED_DAYS_AGO);
  await asService(ctx, async (sql) => {
    if (!(await hasNoHelpfulMarks(sql))) return;
    await insertHelpfulMarks(sql, planHelpfulMarks(), markedAt);
  });
}
