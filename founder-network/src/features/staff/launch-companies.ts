/**
 * The launch companies: the ten companies Founders Circle is switched on for first (F14;
 * ASSUMPTIONS I3; named by Preksha on 12 Dec 2026).
 *
 * WHAT IS KNOWN, AND WHAT IS NOT
 * ==============================
 * Only the NAMES below are known. We hold nothing else about these companies: not what they do,
 * not a logo, not who the CEO or any founder is. So this file is a list of names and the rule
 * for finding each name among the companies the Founder OS already holds. Everything a screen
 * shows about a company (its description, its logo, its people) keeps coming from the OS's own
 * records through the connection views, never from here. Where the OS holds none of it, the
 * directory card shows the name alone.
 *
 * These are the only real names in the code. Every seed, fixture and test stays made up (privacy
 * rule 8), which is why `switchOnLaunchCompanies` takes the list as an argument: the tests pass
 * made-up names.
 *
 * Pure: names in, matches out. Nothing here reads the database, and whether a founder HAS the
 * network is never worked out here: that is the database's one helper
 * (`network.person_has_network`).
 */

import type { LaunchCompany, LaunchCompanyOutcome } from './types';

/**
 * The launch companies, in the order they were given.
 *
 * `alsoKnownAs` holds other spellings the OS may store a company under. "Pricing for Profit
 * (Katy)" is kept exactly as it was given; what "(Katy)" refers to is not confirmed, so the name
 * without it is accepted too. Check every name against the OS's own company records before
 * go-live: a name that matches nothing switches nobody on, and the run says so.
 */
export const LAUNCH_COMPANIES: readonly LaunchCompany[] = [
  { name: 'Blyyss' },
  { name: 'Auto Agent Cloud' },
  { name: 'Pricing for Profit (Katy)', alsoKnownAs: ['Pricing for Profit'] },
  { name: 'Axondigi' },
  { name: 'SurfMatch' },
  { name: 'WorkCore AI' },
  { name: 'Linden' },
  { name: 'Wordsworth' },
  { name: 'AetherStack' },
  { name: 'Inspired Creative Group' },
];

/**
 * The characters Postgres's `\s` matches in a name: space, tab, line feed, carriage return, form
 * feed and vertical tab. Written out, and not JavaScript's `\s`, which also matches the
 * non-breaking space and other Unicode spaces.
 */
const WHITESPACE_RUN = /[ \t\n\r\f\v]+/g;
/**
 * Postgres's `btrim(text)` removes spaces only. Once every run of whitespace is one space, a
 * space is all that can be left at either end.
 */
const OUTER_SPACES = /^ +| +$/g;

/**
 * Turns a company name into the form two names are compared in: every run of whitespace made one
 * space, then the outer spaces dropped, then lower case. "  WorkCore  AI ", a name with a tab
 * before it and "workcore ai" all give the same key.
 *
 * THIS MIRRORS SQL, AND THE TWO MUST CHANGE TOGETHER. `readCompaniesNamed`
 * (`src/connections/os/os-data.ts`) builds the key of a stored name in the database as
 * `lower(btrim(regexp_replace(name, '\s+', ' ', 'g')))`: the same three steps in the same order.
 * The database finds the companies by its key; `describeLaunch` below then files each one under
 * its launch name by this key. Were the two to differ, a company could be switched on and
 * reported as not found.
 *
 * They agree for every name of letters, digits, punctuation and ordinary whitespace. For a rare
 * character (a Unicode space other than these six, or a letter the two lower-case differently)
 * they might not, as with topic names (`src/features/topics/topic-names.ts`): check such a name
 * in the OS's records by hand.
 */
export function companyNameKey(name: string): string {
  return name.replace(WHITESPACE_RUN, ' ').replace(OUTER_SPACES, '').toLowerCase();
}

/** Every key a launch company may be stored under: its name, then its other spellings. */
function keysOf(company: LaunchCompany): string[] {
  return [company.name, ...(company.alsoKnownAs ?? [])].map(companyNameKey);
}

/**
 * Lists every name key of `companies`, without repeats: what the database is asked for.
 *
 * @example
 * launchCompanyNameKeys([{ name: 'Pricing for Profit (Katy)', alsoKnownAs: ['Pricing for Profit'] }]);
 * // ['pricing for profit (katy)', 'pricing for profit']
 */
export function launchCompanyNameKeys(companies: readonly LaunchCompany[]): string[] {
  return [...new Set(companies.flatMap(keysOf))];
}

/** A company the OS holds, as far as the launch report needs it. */
export interface NamedCompany {
  readonly companyId: string;
  readonly name: string;
}

/** A founder who can sign in, as far as the launch report needs them. */
export interface CompanyFounder {
  readonly personId: string;
  readonly companyId: string;
}

/**
 * Says, for each launch company in the order given, what the run did: how many companies of the
 * OS go by its name, how many founders they have in the OS and how many of them were put on the
 * pilot list by this run.
 *
 * Two different companies of the OS that share a launch name are BOTH switched on and counted
 * together: a name is all the launch list knows a company by. `companiesMatched` says so, so the
 * person who ran the step can check that both are meant.
 *
 * One pass over the OS's companies and one over the founders, each grouped in a map first, so
 * the cost is O(companies + founders + launch names) and not a scan per launch company.
 *
 * @param launchCompanies the launch list.
 * @param osCompanies the OS's companies whose name matched a key of the list.
 * @param founders every founder of those companies who can sign in.
 * @param addedPersonIds the founders this run put on the pilot list (the rest were on it).
 * @returns one outcome per launch company: `not_found` when no OS company has the name,
 *   `no_founders` when one has and nobody of it can sign in, otherwise `switched_on`.
 */
export function describeLaunch(
  launchCompanies: readonly LaunchCompany[],
  osCompanies: readonly NamedCompany[],
  founders: readonly CompanyFounder[],
  addedPersonIds: ReadonlySet<string>,
): LaunchCompanyOutcome[] {
  const companyIdsByKey = new Map<string, string[]>();
  for (const company of osCompanies) {
    const key = companyNameKey(company.name);
    companyIdsByKey.set(key, [...(companyIdsByKey.get(key) ?? []), company.companyId]);
  }
  const foundersByCompany = new Map<string, CompanyFounder[]>();
  for (const founder of founders) {
    foundersByCompany.set(founder.companyId, [
      ...(foundersByCompany.get(founder.companyId) ?? []),
      founder,
    ]);
  }

  return launchCompanies.map((launchCompany) => {
    // A set, so a company stored under two of the accepted spellings is counted once.
    const companyIds = new Set(
      keysOf(launchCompany).flatMap((key) => companyIdsByKey.get(key) ?? []),
    );
    const itsFounders = [...companyIds].flatMap((id) => foundersByCompany.get(id) ?? []);
    const foundersAdded = itsFounders.filter((founder) =>
      addedPersonIds.has(founder.personId),
    ).length;
    return {
      name: launchCompany.name,
      companiesMatched: companyIds.size,
      status:
        companyIds.size === 0
          ? 'not_found'
          : itsFounders.length === 0
            ? 'no_founders'
            : 'switched_on',
      founders: itsFounders.length,
      foundersAdded,
    };
  });
}
