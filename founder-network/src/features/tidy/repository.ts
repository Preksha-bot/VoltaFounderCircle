/**
 * What the tidy step reads from the database: the names the Founder OS holds for the founder
 * who is asking (F2; spec 05 A3.1, C2; connection C2).
 *
 * Read-only, and through the connection's own functions (`src/connections/os/os-data.ts`): no
 * statement here names an OS table or view. The tidy step writes nothing (privacy rule 5).
 *
 * The names are returned to the service for one request and go nowhere else: never into a log
 * line or an error (privacy rule 6).
 */

import 'server-only';

import type { CurrentPerson } from '@/app-context/types';
import { readCompanyPeople, readCompanyProfile } from '@/connections/os/os-data';
import type { SqlExecutor } from '@/db/types';

import type { KnownNameRecords } from './guardrails';

/**
 * Spec 05 C2: reads the three kinds of name layer 1 takes out for one person: their own, their
 * teammates' and their company's.
 *
 * @param sql a transaction opened as that person (`asPerson`), so the OS's row rules apply.
 * @param person who is asking. Staff and coaches have no company: only their own name is known.
 * @returns the names as the OS spells them. A teammate is everyone the OS lists for the company
 *   except the person themselves, founders and team members without a login alike.
 */
export async function selectKnownNameRecords(
  sql: SqlExecutor,
  person: CurrentPerson,
): Promise<KnownNameRecords> {
  if (person.companyId === null) {
    return { ownName: person.fullName, teammateNames: [], companyName: null };
  }
  const people = await readCompanyPeople(sql, person.companyId);
  const profile = await readCompanyProfile(sql, person.companyId);
  return {
    ownName: person.fullName,
    teammateNames: people
      .filter((each) => each.personId !== person.personId)
      .map((each) => each.fullName),
    companyName: profile?.name ?? person.companyName,
  };
}
