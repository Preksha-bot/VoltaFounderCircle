/**
 * The launch list and how its names are matched to the OS's companies
 * (`src/features/staff/launch-companies.ts`; ASSUMPTIONS I3; Preksha, 12 Dec 2026). Pure: no
 * database. The run against the database is in
 * `tests/integration/staff/launch-companies.test.ts`.
 */

import { describe, expect, it } from 'vitest';

import {
  companyNameKey,
  describeLaunch,
  LAUNCH_COMPANIES,
  launchCompanyNameKeys,
} from '@/features/staff/launch-companies';
import type { LaunchCompany } from '@/features/staff/types';

const MADE_UP_LAUNCH: readonly LaunchCompany[] = [
  { name: 'Harbour Loop' },
  { name: 'Tidewater Tools (Sam)', alsoKnownAs: ['Tidewater Tools'] },
  { name: 'Quiet Kettle' },
];

/**
 * The launch list holds the only real names in the code. A test holds made-up data only (privacy
 * rule 8), so the names are not repeated here: these check the SHAPE of the list.
 */
describe('the launch list', () => {
  const spellingsOf = (company: LaunchCompany): string[] => [
    company.name,
    ...(company.alsoKnownAs ?? []),
  ];

  it('holds ten companies', () => {
    expect(LAUNCH_COMPANIES).toHaveLength(10);
  });

  it('holds no blank name and no blank other spelling', () => {
    for (const spelling of LAUNCH_COMPANIES.flatMap(spellingsOf)) {
      expect(companyNameKey(spelling)).not.toBe('');
    }
  });

  it('holds no two entries that would match the same name', () => {
    const keys = LAUNCH_COMPANIES.flatMap((company) => spellingsOf(company).map(companyNameKey));
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('comparing company names', () => {
  it('ignores case, outer spaces and repeated inner spaces', () => {
    expect(companyNameKey('  WorkCore   AI ')).toBe('workcore ai');
    expect(companyNameKey('workcore ai')).toBe('workcore ai');
  });

  it('drops a tab or a line break before or after a name, as the database’s key does', () => {
    // Postgres's btrim removes spaces only, so the runs are collapsed first and trimmed after.
    expect(companyNameKey('\tQuiet Kettle')).toBe('quiet kettle');
    expect(companyNameKey('Quiet Kettle\r\n')).toBe('quiet kettle');
    expect(companyNameKey(' \t Quiet\t\tKettle \n ')).toBe('quiet kettle');
  });

  it('leaves a non-breaking space alone: only the six plain whitespace characters are collapsed', () => {
    expect(companyNameKey('Quiet\u00a0Kettle')).toBe('quiet\u00a0kettle');
    expect(companyNameKey('\u00a0Quiet Kettle')).not.toBe('quiet kettle');
  });

  it('keeps names that differ in more than case and spacing apart', () => {
    expect(companyNameKey('Linden')).not.toBe(companyNameKey('Linden Labs'));
  });

  it('asks the database for every spelling of every company, once each', () => {
    expect(launchCompanyNameKeys(MADE_UP_LAUNCH)).toEqual([
      'harbour loop',
      'tidewater tools (sam)',
      'tidewater tools',
      'quiet kettle',
    ]);
    expect(launchCompanyNameKeys([{ name: 'Same', alsoKnownAs: ['same '] }])).toEqual(['same']);
  });
});

describe('describing a launch run', () => {
  const osCompanies = [
    { companyId: 'c-harbour', name: 'HARBOUR  LOOP' },
    { companyId: 'c-tidewater', name: 'Tidewater Tools' },
  ];

  it('counts the founders of a company and how many this run switched on', () => {
    const founders = [
      { personId: 'p-1', companyId: 'c-harbour' },
      { personId: 'p-2', companyId: 'c-harbour' },
    ];
    const [harbour] = describeLaunch(MADE_UP_LAUNCH, osCompanies, founders, new Set(['p-2']));
    expect(harbour).toEqual({
      name: 'Harbour Loop',
      status: 'switched_on',
      companiesMatched: 1,
      founders: 2,
      foundersAdded: 1,
    });
  });

  it('finds a company stored under its other spelling and reports it under the given name', () => {
    const founders = [{ personId: 'p-3', companyId: 'c-tidewater' }];
    const outcomes = describeLaunch(MADE_UP_LAUNCH, osCompanies, founders, new Set(['p-3']));
    expect(outcomes[1]).toEqual({
      name: 'Tidewater Tools (Sam)',
      status: 'switched_on',
      companiesMatched: 1,
      founders: 1,
      foundersAdded: 1,
    });
  });

  it('says when a company has nobody who can sign in, and when the OS does not hold it', () => {
    const outcomes = describeLaunch(MADE_UP_LAUNCH, osCompanies, [], new Set());
    expect(outcomes.map((outcome) => outcome.status)).toEqual([
      'no_founders',
      'no_founders',
      'not_found',
    ]);
    expect(outcomes.every((outcome) => outcome.founders === 0)).toBe(true);
    expect(outcomes.map((outcome) => outcome.companiesMatched)).toEqual([1, 1, 0]);
  });

  it('counts the founders of two OS companies that share a launch name together, and says there are two', () => {
    const twins = [
      { companyId: 'c-a', name: 'Quiet Kettle' },
      { companyId: 'c-b', name: 'quiet kettle' },
    ];
    const founders = [
      { personId: 'p-4', companyId: 'c-a' },
      { personId: 'p-5', companyId: 'c-b' },
    ];
    const outcomes = describeLaunch(MADE_UP_LAUNCH, twins, founders, new Set(['p-4', 'p-5']));
    expect(outcomes[2]).toEqual({
      name: 'Quiet Kettle',
      status: 'switched_on',
      companiesMatched: 2,
      founders: 2,
      foundersAdded: 2,
    });
  });

  it('counts a company stored under two accepted spellings once', () => {
    const founders = [{ personId: 'p-6', companyId: 'c-tidewater' }];
    const launch: LaunchCompany[] = [
      { name: 'Tidewater Tools', alsoKnownAs: ['tidewater  tools', 'TIDEWATER TOOLS'] },
    ];

    const [outcome] = describeLaunch(launch, osCompanies, founders, new Set());

    expect(outcome).toMatchObject({ companiesMatched: 1, founders: 1 });
  });

  it('files a company stored with a tab before its name under its launch name', () => {
    const stored = [{ companyId: 'c-kettle', name: '\tQuiet  Kettle' }];
    const founders = [{ personId: 'p-7', companyId: 'c-kettle' }];

    const outcomes = describeLaunch(MADE_UP_LAUNCH, stored, founders, new Set(['p-7']));

    expect(outcomes[2]).toMatchObject({ status: 'switched_on', companiesMatched: 1, founders: 1 });
  });
});
