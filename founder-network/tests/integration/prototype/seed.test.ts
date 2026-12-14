/**
 * PROTOTYPE ONLY. The seed against a real (in-memory) database (ASSUMPTIONS J2, J4, D1, I3;
 * spec 09 Part C; `docs/database.md`, section 12).
 *
 * The seed reads the made-up dataset in place, so these tests count against the same four files.
 * The matching feature is replaced: the seed uses one pure function of it, to name an ask's week.
 * Two tests make that function give a week the database refuses, to stop a seed half-way.
 *
 * Only tests that read share a seeded database (the first group). Every test that writes, and
 * every reset, gets a database of its own, so the tests pass in any order (standards, section 9).
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { loadCurrentPerson } from '@/app-context/current-person';
import { getFounderDirectory, type DirectoryEntry } from '@/features/board';
import { SeedDataError } from '@/prototype/seed/dataset-plan';
import { planDirectoryProfiles, planFounderPhotos } from '@/prototype/seed/directory-profiles';
import { seedId } from '@/prototype/seed/ids';
import { OFF_PILOT_FOUNDER_ID } from '@/prototype/seed/plan';
import { countPrototypeData, ensureSeeded, resetAndSeed } from '@/prototype/seed/service';

import {
  createTestContext,
  personContext,
  TEST_NOW,
  type TestContext,
} from '../../support/context';
import { asPersonInTest, asServiceInTest } from '../../support/database';
import { readTestDataset } from '../../support/dataset';
import { insertTopic, mergeTopic, renameTopic, type TestPerson } from '../../support/factories';

/** The ISO week (UTC) of every ask the seed plans: 5 days before `TEST_NOW`, a Sunday. */
const WEEK_OF_THE_SEEDED_ASK = '2026-W46';

/** What the replaced matching feature names an ask's week. One test changes it. */
const matchingStandin = vi.hoisted(() => ({ week: '2026-W46' }));

vi.mock('@/features/matching', () => ({ isoWeekOf: () => matchingStandin.week }));

/**
 * Rows the database derives from the seeded history: three closes and two helpers, and the
 * three topics of the help Desmond Achebe has given (`help-given-samples.ts`, G19).
 */
const DERIVED_BEEN_THERE_RECORDS = 8;
const UUID_VERSION_4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const personId = (datasetId: string): string => seedId('person', datasetId);
const blockerId = (datasetId: string): string => seedId('blocker', datasetId);

/** The seeded staff member, as the factories that rename and merge a topic want her. */
const SEEDED_STAFF: TestPerson = {
  id: personId('volta-staff'),
  fullName: 'Odette Marsh',
  email: 'odette.marsh@volta-prototype.example',
  role: 'staff',
  companyId: null,
};

/** A topic a founder's blocker added to the list: the only kind staff can rename or merge. */
const ADDED_TOPIC = {
  id: 'pricing-for-schools',
  broadName: 'Sales and customers',
  specificName: 'Pricing for schools',
} as const;

/** One company's entry in the directory, by name. */
function directoryEntryNamed(
  entries: readonly DirectoryEntry[],
  companyName: string,
): DirectoryEntry {
  const entry = entries.find((candidate) => candidate.companyName === companyName);
  if (entry === undefined) throw new Error(`${companyName} is not in the directory.`);
  return entry;
}

/** How many directory profiles and founders' photos the stand-in OS holds. */
async function countDirectoryCards(
  ctx: TestContext,
): Promise<{ profiles: number; photos: number }> {
  const [counts] = await asServiceInTest(ctx.db, (sql) =>
    sql.query<{ profiles: number; photos: number }>(
      `select (select count(*)::int from os.company_directory_profiles) as profiles,
              (select count(*)::int from os.people p where p.photo_url is not null) as photos`,
    ),
  );
  return counts ?? { profiles: 0, photos: 0 };
}

/** A freshly seeded database of a test's own. The test closes it. */
async function createSeededContext(): Promise<TestContext> {
  const ctx = await createTestContext();
  await ensureSeeded(ctx);
  return ctx;
}

/** The tables of ours and of the stand-ins that hold a row, the clock's one row left out. */
async function tablesHoldingRows(ctx: TestContext): Promise<{ all: number; holding: string[] }> {
  // Found by asking the database, not by a list here: a table added later and forgotten by the
  // reset fails the test that calls this.
  const tables = await asServiceInTest(ctx.db, (sql) =>
    sql.query<{ table_name: string }>(
      `select format('%I.%I', t.table_schema, t.table_name) as table_name
       from information_schema.tables t
       where t.table_schema in ('network', 'os', 'prototype') and t.table_type = 'BASE TABLE'
       order by 1`,
    ),
  );
  const holding: string[] = [];
  for (const { table_name: table } of tables) {
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ rows: number }>(`select count(*)::int as rows from ${table}`),
    );
    // The clock's one row is part of the stand-in, not data: the reset keeps it.
    if (table !== 'prototype.clock' && rows[0]?.rows !== 0) holding.push(table);
  }
  return { all: tables.length, holding };
}

interface SeededBlockerRow {
  id: string;
  sharing_choice: string;
  status: string;
  posted_at: Date;
  closed_at: Date | null;
  shown_name: string | null;
  shown_company: string | null;
  is_shared: boolean;
}

function selectSeededBlockers(ctx: TestContext): Promise<SeededBlockerRow[]> {
  return asServiceInTest(ctx.db, (sql) =>
    sql.query<SeededBlockerRow>(
      `select b.id, b.sharing_choice, b.status, b.posted_at, b.closed_at,
              s.shown_name, s.shown_company, (s.blocker_id is not null) as is_shared
       from network.blockers b
       left join network.shared_blockers s on s.blocker_id = b.id
       order by b.id`,
    ),
  );
}

/** Every row id the seed fixes, so two seeds can be compared. */
async function selectSeededIds(ctx: TestContext): Promise<Record<string, string[]>> {
  const idsOf = async (table: string): Promise<string[]> => {
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ id: string }>(`select t.id::text as id from ${table} t order by 1`),
    );
    return rows.map((row) => row.id);
  };
  return {
    companies: await idsOf('os.companies'),
    people: await idsOf('os.people'),
    teamMembers: await idsOf('os.team_members'),
    topics: await idsOf('network.topics'),
    blockers: await idsOf('network.blockers'),
    replies: await idsOf('network.replies'),
    callOffers: await idsOf('network.call_offers'),
    asks: await idsOf('network.asks'),
  };
}

describe('the seed on an empty database', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
    await ensureSeeded(ctx);
  });
  afterAll(() => ctx.db.close());

  it('seeds the companies, founders and teammates of the dataset, and two Volta people', async () => {
    const founders = await readTestDataset(ctx, 'founders');
    const counts = await countPrototypeData(ctx);

    expect(counts.founders).toBe(founders.length);
    expect(counts.founders).toBe(25);
    expect(counts.companies).toBe(new Set(founders.map((row) => row.company_id)).size);
    expect(counts.companies).toBe(22);
    expect(counts.staffAndCoaches).toBe(2);
    // Spec 09 Part C: 21 of the 27 distinct teammate names are not founders in the file.
    expect(counts.teamMembers).toBe(21);
  });

  it('reads the files as they are written: the first column despite the byte-order mark, and the one accented name', async () => {
    // Spec 09 Part C: UTF-8 with a byte-order mark (a reader that keeps it loses `founder_id`),
    // and one non-ASCII character in the whole dataset, in F10's teammate.
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ founder: string; teammate: string }>(
        `select p.full_name as founder, m.full_name as teammate
         from os.people p join os.team_members m on m.company_id = p.company_id
         where p.id = $1`,
        [personId('F10')],
      ),
    );
    expect(rows).toEqual([{ founder: 'Luc Thibodeau', teammate: 'Renée Gauthier' }]);
  });

  it('leaves a teammate who is a founder of the same company out of the teammates with no login', async () => {
    // C01 has two founders who each name the other as a teammate: both sign in, so both are
    // people, and neither is a team member as well.
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ full_name: string }>(
        `select m.full_name from os.team_members m
         where m.company_id = $1 order by m.full_name`,
        [seedId('company', 'C01')],
      ),
    );
    expect(rows.map((row) => row.full_name)).toEqual(['Marc Doucette', 'Priya Nair']);
  });

  it('seeds one staff member and one coach, neither with a company', async () => {
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ role: string; company_id: string | null }>(
        `select p.role, p.company_id from os.people p where p.role <> 'founder' order by p.role`,
      ),
    );
    expect(rows).toEqual([
      { role: 'coach', company_id: null },
      { role: 'staff', company_id: null },
    ]);
  });

  it('seeds the starting topic list in file order with "Something else" last', async () => {
    const topicRows = await readTestDataset(ctx, 'topics');
    const expected = [
      ...topicRows.filter((row) => row.in_starting_list === 'yes'),
      ...topicRows.filter((row) => row.in_starting_list === 'catch-all'),
    ].map((row) => row.topic);

    const seeded = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ id: string; is_catch_all: boolean }>(
        `select t.id, t.is_catch_all from network.topics t
         where t.origin = 'starting_list' order by t.sort_order`,
      ),
    );

    expect(seeded.map((topic) => topic.id)).toEqual(expected);
    expect(seeded).toHaveLength(27);
    expect(seeded.filter((topic) => topic.is_catch_all).map((topic) => topic.id)).toEqual([
      'other',
    ]);
  });

  it('seeds one topic a founder’s blocker added, after the starting list, with nothing renamed or merged', async () => {
    const added = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{
        id: string;
        broad_name: string;
        specific_name: string;
        example: string | null;
        is_active: boolean;
        is_last: boolean;
      }>(
        `select t.id, t.broad_name, t.specific_name, t.example, t.is_active,
                t.sort_order = (select max(o.sort_order) from network.topics o) as is_last
         from network.topics t where t.origin = 'added'`,
      ),
    );
    const changes = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ changes: number }>(`select count(*)::int as changes from network.topic_changes`),
    );

    // The names are the dataset's own for row B41 (spec 09 Part C); the database made the id.
    expect(added).toEqual([
      {
        id: 'office-and-leases',
        broad_name: 'Running the company',
        specific_name: 'Office and leases',
        example: 'Space, landlords and how long to sign for',
        is_active: true,
        is_last: true,
      },
    ]);
    expect((await countPrototypeData(ctx)).topics).toBe(28);
    // Laura 20 Nov, L5: keeping, renaming or merging it is for staff, so the seed does neither.
    expect(changes).toEqual([{ changes: 0 }]);
  });

  it('gives the added topic the blocker it came from, as Volta staff look it up', async () => {
    // The statement of `docs/database.md`, section 8, run as the seeded member of staff.
    const sources = await asPersonInTest(ctx.db, personId('volta-staff'), (sql) =>
      sql.query<{ topic_id: string; blocker_id: string; headline: string }>(
        `select distinct on (b.topic_id) b.topic_id, b.id as blocker_id, b.headline
         from network.blockers b
         join network.topics t on t.id = b.topic_id
         where t.origin = 'added' and t.is_active
         order by b.topic_id, b.posted_at, b.id`,
      ),
    );

    expect(sources).toEqual([
      {
        topic_id: 'office-and-leases',
        blocker_id: blockerId('B41'),
        headline: 'Our office lease is up in January and the landlord wants a five year term',
      },
    ]);
  });

  it('does not seed a reference topic as a live topic', async () => {
    const topicRows = await readTestDataset(ctx, 'topics');
    const referenceIds = topicRows
      .filter((row) => row.in_starting_list === 'no')
      .map((row) => row.topic);

    const seeded = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ id: string }>(`select t.id from network.topics t where t.id = any($1::text[])`, [
        referenceIds,
      ]),
    );

    expect(referenceIds).toHaveLength(12);
    expect(seeded).toEqual([]);
  });

  it('seeds the been-there records whose topic is in the starting list, with no blocker behind them', async () => {
    const beenThereRows = await readTestDataset(ctx, 'beenThere');
    const expected = beenThereRows.filter((row) => row.topic_in_starting_list === 'yes').length;

    const seeded = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ history: number; derived: number }>(
        `select count(*) filter (where r.source_blocker_id is null)::int as history,
                count(*) filter (where r.source_blocker_id is not null)::int as derived
         from network.been_there r`,
      ),
    );

    expect(expected).toBe(30);
    expect(seeded).toEqual([{ history: expected, derived: DERIVED_BEEN_THERE_RECORDS }]);
    expect((await countPrototypeData(ctx)).beenThereRecords).toBe(
      expected + DERIVED_BEEN_THERE_RECORDS,
    );
  });

  it('puts every founder on the pilot list except one', async () => {
    const counts = await countPrototypeData(ctx);
    expect(counts.pilotFounders).toBe(counts.founders - 1);

    const offPilot = await loadCurrentPerson(ctx, personId(OFF_PILOT_FOUNDER_ID));
    const onPilot = await loadCurrentPerson(ctx, personId('F01'));
    expect(offPilot?.hasNetworkAccess).toBe(false);
    expect(onPilot?.hasNetworkAccess).toBe(true);
  });

  it('seeds settings rows with made-up contact details, a few with a booking link and a Slack member ID', async () => {
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ email: string; slack_member_id: string | null; booking_url: string | null }>(
        `select s.email, s.slack_member_id, s.booking_url from network.network_settings s`,
      ),
    );

    expect(rows.length).toBeGreaterThanOrEqual(5);
    expect(rows.length).toBeLessThan(25);
    expect(rows.every((row) => row.email.endsWith('.example'))).toBe(true);
    expect(rows.filter((row) => row.slack_member_id !== null).length).toBeGreaterThanOrEqual(2);
    expect(rows.filter((row) => row.booking_url !== null).length).toBeGreaterThanOrEqual(2);
    expect(
      rows.every((row) => row.booking_url === null || row.booking_url.includes('.example')),
    ).toBe(true);
  });

  it('seeds a small history: open and closed blockers, a reply, a call offer and an ask', async () => {
    const counts = await countPrototypeData(ctx);
    const total = counts.openBlockers + counts.closedBlockers;

    // J4's "about 8 to 10" from clean rows under the starting list, and the one that adds a topic.
    expect(total).toBeGreaterThanOrEqual(8);
    expect(total).toBeLessThanOrEqual(11);
    expect(counts.closedBlockers).toBeGreaterThanOrEqual(2);
    expect(counts.closedBlockers).toBeLessThanOrEqual(3);
    expect(counts.sharedAnswers).toBe(counts.closedBlockers);
    // One reply and one call offer of the history, and the two replies and the call offer of
    // the help Desmond Achebe has given (`help-given-samples.ts`, G19).
    expect(counts.replies).toBe(3);
    expect(counts.callOffers).toBe(2);
    expect(counts.asks).toBe(1);
  });

  it('seeds open blockers shared with a name and without one, and one for Only Volta', async () => {
    const open = (await selectSeededBlockers(ctx)).filter((blocker) => blocker.status === 'open');
    const countOf = (choice: string): number =>
      open.filter((blocker) => blocker.sharing_choice === choice).length;

    expect(countOf('with_name')).toBeGreaterThanOrEqual(2);
    expect(countOf('without_name')).toBeGreaterThanOrEqual(2);
    expect(countOf('volta_only')).toBe(1);
  });

  it('spreads the seeded blockers across several companies, none near the cap of four', async () => {
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ open_blockers: number }>(
        `select count(*)::int as open_blockers
         from network.blockers b where b.status = 'open' group by b.company_id`,
      ),
    );
    expect(rows.length).toBeGreaterThanOrEqual(5);
    expect(Math.max(...rows.map((row) => row.open_blockers))).toBeLessThan(4);
  });

  it('gives every seeded blocker a random-style id, never a time-ordered one', async () => {
    const blockers = await selectSeededBlockers(ctx);
    expect(blockers.every((blocker) => UUID_VERSION_4.test(blocker.id))).toBe(true);
    expect(blockers.map((blocker) => blocker.id)).toContain(blockerId('B01'));
  });

  it('carries a name on a seeded shared blocker only when it was shared with one', async () => {
    const blockers = await selectSeededBlockers(ctx);

    for (const blocker of blockers) {
      const hasName = blocker.shown_name !== null;
      const hasCompany = blocker.shown_company !== null;
      expect(hasName).toBe(blocker.sharing_choice === 'with_name');
      expect(hasCompany).toBe(blocker.sharing_choice === 'with_name');
      expect(blocker.is_shared).toBe(blocker.sharing_choice !== 'volta_only');
    }
  });

  it('takes every seeded blocker from a clean row of the dataset, word for word', async () => {
    const datasetRows = await readTestDataset(ctx, 'blockers');
    const rowByText = new Map(datasetRows.map((row) => [row.text_as_typed?.trim(), row]));
    const seeded = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ original_text: string; wording: string }>(
        `select b.original_text, b.wording from network.blockers b`,
      ),
    );

    const notCaseOne: string[] = [];
    for (const blocker of seeded) {
      const row = rowByText.get(blocker.original_text);
      // J4: nothing to take out, nothing that identifies the founder, nothing sensitive. That is
      // what lets the seed post the text as typed with no tidy step in between.
      expect(row).toMatchObject({
        is_a_blocker: 'yes',
        should_split: 'no',
        should_say_not_sure: 'no',
        names_to_remove: '',
        identifying_or_personal_details: '',
        can_be_anonymised: 'yes',
        sensitive: 'no',
      });
      expect(blocker.wording).toBe(blocker.original_text);
      if (!row?.case_types?.split(';').includes('1')) notCaseOne.push(row?.blocker_id ?? '');
    }

    // The rest are rows the dataset itself calls "Clean, one topic" (case type 1). These three
    // are there for a reason the table at the top of `seed/plan.ts` gives: two more answers
    // under "Hiring", and the one row that adds a topic.
    expect(notCaseOne.sort()).toEqual(['B34', 'B41', 'B48']);
  });

  it('writes no name of the founder’s own company into what a blocker shared without a name shows', async () => {
    // Privacy rule 2. The seed posts a blocker as typed, so nothing but the choice of rows keeps
    // a name out of the wording: this looks at the words other founders are shown.
    const shown = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ shown_text: string; names: string[] }>(
        `select s.headline || ' ' || s.wording || ' ' || coalesce(a.what_helped, '') as shown_text,
                array(
                  select p.full_name from os.people p where p.company_id = b.company_id
                  union all
                  select m.full_name from os.team_members m where m.company_id = b.company_id
                  union all
                  select c.name from os.companies c where c.id = b.company_id
                ) as names
         from network.blockers b
         join network.shared_blockers s on s.blocker_id = b.id
         left join network.outcomes o on o.blocker_id = b.id
         left join network.shared_answers a on a.outcome_id = o.id
         where b.sharing_choice = 'without_name'`,
      ),
    );

    expect(shown.length).toBeGreaterThanOrEqual(4);
    for (const { shown_text: text, names } of shown) {
      expect(names.length).toBeGreaterThanOrEqual(2);
      // Each full name, and each word of it on its own: a first name is a name too.
      const words = names.flatMap((name) => [name, ...name.split(' ')]);
      const found = words.filter((word) => new RegExp(`\\b${word}\\b`, 'i').test(text));
      expect(found).toEqual([]);
    }
  });

  it('shows another founder no name on a blocker shared without one, and nothing of an Only Volta one', async () => {
    // F03 is a founder of another company than any seeded blocker's, on the pilot list.
    const visible = await asPersonInTest(ctx.db, personId('F03'), (sql) =>
      sql.query<{ blocker_id: string; shown_name: string | null; shown_company: string | null }>(
        `select s.blocker_id, s.shown_name, s.shown_company from network.shared_blockers s`,
      ),
    );
    const base = await asPersonInTest(ctx.db, personId('F03'), (sql) =>
      sql.query<{ id: string }>(`select b.id from network.blockers b`),
    );

    const withoutName = visible.find((row) => row.blocker_id === blockerId('B05'));
    expect(withoutName).toEqual({
      blocker_id: blockerId('B05'),
      shown_name: null,
      shown_company: null,
    });
    expect(visible.map((row) => row.blocker_id)).not.toContain(blockerId('B06'));
    // The base table, which holds who posted what, is closed to another company's founder.
    expect(base).toEqual([]);
  });

  it('shows the founder who is not on the pilot list nothing of the network', async () => {
    const rows = await asPersonInTest(ctx.db, personId(OFF_PILOT_FOUNDER_ID), (sql) =>
      sql.query<{ blocker_id: string }>(`select s.blocker_id from network.shared_blockers s`),
    );
    expect(rows).toEqual([]);
  });

  it('builds the history through the database: one sharing choice logged per blocker, closes after posts', async () => {
    const blockers = await selectSeededBlockers(ctx);
    const log = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ event: string; rows: number }>(
        `select l.event, count(*)::int as rows from network.sharing_log l group by l.event`,
      ),
    );
    const closed = blockers.filter((blocker) => blocker.status !== 'open');
    const now = new Date(TEST_NOW).getTime();

    expect(log).toContainEqual({ event: 'choice_made', rows: blockers.length });
    expect(log).toContainEqual({ event: 'taken_down', rows: closed.length });
    expect(blockers.every((blocker) => blocker.posted_at.getTime() < now)).toBe(true);
    for (const blocker of closed) {
      expect(blocker.closed_at?.getTime()).toBeGreaterThan(blocker.posted_at.getTime());
      expect(blocker.closed_at?.getTime()).toBeLessThan(now);
    }
  });

  it('keeps a seeded blocker locked like any other', async () => {
    const update = asServiceInTest(ctx.db, (sql) =>
      sql.query(`update network.blockers set wording = 'changed' where id = $1`, [
        blockerId('B01'),
      ]),
    );
    await expect(update).rejects.toMatchObject({ message: 'blocker_is_locked' });
  });

  it('gives the two-answers card content: an open blocker with two shared answers under its topic', async () => {
    // B03 (Crewlight) is open under "Hiring"; B34 and B48 closed under it with a shared line.
    const answers = await asPersonInTest(ctx.db, personId('F14'), (sql) =>
      sql.query<{ what_helped: string }>(
        `select a.what_helped from network.shared_answers a where a.topic_id = 'hiring'`,
      ),
    );
    expect(answers).toHaveLength(2);
  });

  it('stores the seeded reply as plain text, as the help feature stores it', async () => {
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ reply_id: string; text: string; text_deleted_at: Date | null }>(
        `select t.reply_id, t.text, r.text_deleted_at
         from network.reply_texts t join network.replies r on r.id = t.reply_id
         where r.blocker_id = $1`,
        [blockerId('B03')],
      ),
    );
    const [row] = rows;

    expect(rows).toHaveLength(1);
    expect(row?.reply_id).toBe(seedId('reply', 'B03'));
    // Laura 20 Nov, L2: the words themselves, with no key in front of them.
    expect(row?.text).toMatch(/^We hired our first five salespeople last year\. /);
    expect(row?.text.length).toBeLessThanOrEqual(600);
    expect(row?.text_deleted_at).toBeNull();
  });

  it('stores the seeded call offer with a booking link and its line as plain text', async () => {
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{
        call_offer_id: string;
        booking_url: string | null;
        video_url: string | null;
        typed_times: string[];
        note: string | null;
      }>(
        `select d.call_offer_id, d.booking_url, d.video_url, d.typed_times, d.note
         from network.call_offer_details d
         where d.call_offer_id = $1`,
        [seedId('call_offer', 'B05')],
      ),
    );
    const [row] = rows;

    expect(rows).toHaveLength(1);
    expect(row?.call_offer_id).toBe(seedId('call_offer', 'B05'));
    expect(row?.booking_url).toMatch(/^https:\/\/.+\.example\.com\//);
    expect(row?.video_url).toMatch(/^https:\/\/.+\.example\.com\//);
    // Spec 04 G15: an offer with a booking link carries no typed times.
    expect(row?.typed_times).toEqual([]);
    expect(row?.note).toMatch(/^We closed our seed round in six weeks /);
    expect(row?.note?.length).toBeLessThanOrEqual(200);
  });

  it('lets the two founders and Volta staff read the seeded reply words, and nobody else', async () => {
    const readAs = (datasetId: string): Promise<{ reply_id: string }[]> =>
      asPersonInTest(ctx.db, personId(datasetId), (sql) =>
        // The history's reply only: the samples of help given have readers of their own.
        sql.query<{ reply_id: string }>(
          `select t.reply_id from network.reply_texts t where t.reply_id = $1`,
          [seedId('reply', 'B03')],
        ),
      );

    // F14 asked (B03) and F05 replied; the staff member is Volta (Laura 20 Nov, L2).
    expect(await readAs('F14')).toHaveLength(1);
    expect(await readAs('F05')).toHaveLength(1);
    expect(await readAs('volta-staff')).toHaveLength(1);
    // The coach, the helper's own co-founder (F06, Ferrybill), a founder of another company and
    // the founder off the pilot list read nothing (privacy rule 4).
    expect(await readAs('volta-coach')).toEqual([]);
    expect(await readAs('F06')).toEqual([]);
    expect(await readAs('F01')).toEqual([]);
    expect(await readAs(OFF_PILOT_FOUNDER_ID)).toEqual([]);
  });

  it('lets the two founders and Volta staff read the seeded call offer details, and nobody else', async () => {
    const readAs = (datasetId: string): Promise<{ call_offer_id: string }[]> =>
      asPersonInTest(ctx.db, personId(datasetId), (sql) =>
        // The history's offer only: the sample offer on B01 is Ana Lund's (F01) to read.
        sql.query<{ call_offer_id: string }>(
          `select d.call_offer_id from network.call_offer_details d where d.call_offer_id = $1`,
          [seedId('call_offer', 'B05')],
        ),
      );

    // F21 asked (B05, shared without a name) and F19 offered the call.
    expect(await readAs('F21')).toHaveLength(1);
    expect(await readAs('F19')).toHaveLength(1);
    expect(await readAs('volta-staff')).toHaveLength(1);
    expect(await readAs('volta-coach')).toEqual([]);
    expect(await readAs('F01')).toEqual([]);
  });

  it('seeds Volta’s consent list with a yes for some founders, a no for some and no answer for others', async () => {
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ said_yes: boolean; founders: number }>(
        `select c.said_yes, count(*)::int as founders
         from os.directory_consents c group by c.said_yes`,
      ),
    );
    const counts = await countPrototypeData(ctx);
    const yes = rows.find((row) => row.said_yes)?.founders ?? 0;
    const no = rows.find((row) => !row.said_yes)?.founders ?? 0;

    expect(yes).toBeGreaterThanOrEqual(5);
    expect(no).toBeGreaterThanOrEqual(2);
    expect(counts.consentAnswers).toBe(yes + no);
    // The rest have not answered: no row.
    expect(counts.founders - counts.consentAnswers).toBeGreaterThanOrEqual(2);
  });

  it('seeds a founder with a choice of their own each way against the consent list', async () => {
    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ directory_choice: string; said_yes: boolean | null; founders: number }>(
        `select s.directory_choice, c.said_yes, count(*)::int as founders
         from network.network_settings s
         left join os.directory_consents c on c.person_id = s.person_id
         where s.directory_choice <> 'none'
         group by s.directory_choice, c.said_yes
         order by s.directory_choice`,
      ),
    );

    expect(rows).toEqual([
      { directory_choice: 'hidden', said_yes: true, founders: 1 },
      { directory_choice: 'listed', said_yes: false, founders: 1 },
    ]);
  });

  it('gives the Founder directory every case: shown from the list, switched off, switched on, not on the list', async () => {
    // F03 looks at the directory: any founder on the pilot list sees the same rows.
    const rows = await asPersonInTest(ctx.db, personId('F03'), (sql) =>
      sql.query<{ person_id: string }>(`select d.person_id from network.directory_entries d`),
    );
    const listed = new Set(rows.map((row) => row.person_id));
    const isShown = (datasetId: string): boolean => listed.has(personId(datasetId));

    // On the consent list, no choice of their own: shown (Laura 20 Nov, L4).
    expect(isShown('F01')).toBe(true);
    // On the list and switched off.
    expect(isShown('F12')).toBe(false);
    // Said no on the form and switched on.
    expect(isShown('F16')).toBe(true);
    // Said no, no choice; and never answered.
    expect(isShown('F18')).toBe(false);
    expect(isShown('F04')).toBe(false);
    // Said yes, but is not on the pilot list: in no directory.
    expect(isShown(OFF_PILOT_FOUNDER_ID)).toBe(false);
    // 13 said yes; F12 switched off and F20 has no network; F16 switched on.
    expect(listed.size).toBe(12);
  });

  it('shows a founder their own consent answer and nobody else’s', async () => {
    const rows = await asPersonInTest(ctx.db, personId('F01'), (sql) =>
      sql.query<{ person_id: string }>(`select c.person_id from network.directory_consents c`),
    );
    expect(rows).toEqual([{ person_id: personId('F01') }]);
  });

  it('gives the directory cards every case: full, partly filled and nothing extra (Preksha, 30 Nov)', async () => {
    const entries = await getFounderDirectory(await personContext(ctx, personId('F03')));
    const isFull = (entry: DirectoryEntry): boolean =>
      entry.logoUrl !== null &&
      entry.websiteUrl !== null &&
      entry.companyDescription !== null &&
      entry.founders.every((founder) => founder.photoUrl !== null);
    const isEmpty = (entry: DirectoryEntry): boolean =>
      entry.logoUrl === null &&
      entry.websiteUrl === null &&
      entry.companyDescription === null &&
      entry.founders.every((founder) => founder.photoUrl === null);

    expect(entries.filter(isFull).map((entry) => entry.companyName)).toEqual([
      'Claimsmith AI',
      'Ebbline Data',
      'Ferrybill',
    ]);
    expect(entries.filter(isEmpty).map((entry) => entry.companyName)).toEqual([
      'Ember North',
      'Loomstack',
    ]);
    expect(entries.filter((entry) => !isFull(entry) && !isEmpty(entry))).toHaveLength(6);
    expect(directoryEntryNamed(entries, 'Plinthly').founders).toEqual([
      { fullName: 'Ana Lund', photoUrl: '/directory/photos/ana-lund.svg' },
      { fullName: 'Theo Marchand', photoUrl: null },
    ]);
    expect(directoryEntryNamed(entries, 'Brinewater Acoustics')).toEqual({
      companyName: 'Brinewater Acoustics',
      companyDescription: null,
      logoUrl: '/directory/logos/brinewater-acoustics.svg',
      websiteUrl: null,
      founders: [{ fullName: 'Mira Kowalczyk', photoUrl: null }],
    });
  });

  it('seeds a photo of two founders who are not listed, and the directory shows neither', async () => {
    const entries = await getFounderDirectory(await personContext(ctx, personId('F03')));
    const everything = JSON.stringify(entries);
    const photos = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ full_name: string }>(
        `select p.full_name from os.people p
         where p.id = any($1::uuid[]) and p.photo_url is not null
         order by p.full_name`,
        [[personId('F04'), personId('F06')]],
      ),
    );

    expect(photos.map((row) => row.full_name)).toEqual(['Colm Byrne', 'Desmond Achebe']);
    for (const hidden of ['Colm Byrne', 'colm-byrne', 'Desmond Achebe', 'desmond-achebe']) {
      expect(everything).not.toContain(hidden);
    }
  });

  it('writes every profile and photo it plans: no company or founder of the plan is missing', async () => {
    expect(await countDirectoryCards(ctx)).toEqual({
      profiles: planDirectoryProfiles().length,
      photos: planFounderPhotos().length,
    });
  });

  it('points every seeded logo and photo at a made-up picture that is in public/directory', () => {
    const pictures = [
      ...planDirectoryProfiles().flatMap((profile) =>
        profile.logoUrl === null ? [] : [profile.logoUrl],
      ),
      ...planFounderPhotos().map((photo) => photo.photoUrl),
    ];

    expect(pictures.length).toBeGreaterThan(10);
    for (const picture of pictures) {
      expect(picture).toMatch(/^\/directory\/(logos|photos)\/[a-z0-9-]+\.svg$/);
      expect(existsSync(join(process.cwd(), 'public', picture)), picture).toBe(true);
    }
  });

  it('gives every seeded website the reserved .example domain', () => {
    for (const profile of planDirectoryProfiles()) {
      if (profile.websiteUrl !== null) {
        expect(new URL(profile.websiteUrl).hostname).toMatch(/\.example$/);
      }
    }
  });

  it('seeds the ask as the weekly job would have: unanswered, counted on its blocker, in its own week', async () => {
    const asks = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ answer: string; week: string; database_week: string; asks_sent_count: number }>(
        `select a.answer, a.week,
                to_char(a.asked_at at time zone 'UTC', 'IYYY-"W"IW') as database_week,
                b.asks_sent_count
         from network.asks a join network.blockers b on b.id = a.blocker_id`,
      ),
    );
    expect(asks).toEqual([
      {
        answer: 'none',
        week: WEEK_OF_THE_SEEDED_ASK,
        database_week: WEEK_OF_THE_SEEDED_ASK,
        asks_sent_count: 1,
      },
    ]);
  });
});

describe('a second seed', () => {
  it('does nothing when people exist', async () => {
    // A database of its own: this test changes what the seed wrote.
    const ctx = await createSeededContext();
    try {
      const before = await countPrototypeData(ctx);
      // A change made after the seed: a second seed would put the row back.
      await asServiceInTest(ctx.db, (sql) =>
        sql.query(`delete from network.pilot_list where person_id = $1`, [personId('F02')]),
      );

      await ensureSeeded(ctx);

      const after = await countPrototypeData(ctx);
      expect(after).toEqual({ ...before, pilotFounders: before.pilotFounders - 1 });
    } finally {
      await ctx.db.close();
    }
  });
});

describe('the top-up of a database seeded before the directory card (Preksha, 30 Nov)', () => {
  /** Takes the cards' details out, as in a database seeded before they existed. */
  function removeDirectoryCards(ctx: TestContext): Promise<unknown> {
    return asServiceInTest(ctx.db, async (sql) => {
      await sql.query(`delete from os.company_directory_profiles`);
      await sql.query(`update os.people set photo_url = null`);
    });
  }

  it('writes the cards’ details and changes nothing else', async () => {
    const ctx = await createSeededContext();
    try {
      const planned = await countDirectoryCards(ctx);
      await removeDirectoryCards(ctx);
      // A change made since the seed, which the top-up must keep.
      await asServiceInTest(ctx.db, (sql) =>
        sql.query(`delete from network.pilot_list where person_id = $1`, [personId('F02')]),
      );
      const before = await countPrototypeData(ctx);

      await ensureSeeded(ctx);

      expect(await countDirectoryCards(ctx)).toEqual(planned);
      expect(await countPrototypeData(ctx)).toEqual(before);
    } finally {
      await ctx.db.close();
    }
  });

  it('does nothing once the profiles exist, so a company’s later choice stands', async () => {
    const ctx = await createSeededContext();
    const ferrybill = seedId('company', 'C03');
    try {
      await asServiceInTest(ctx.db, (sql) =>
        sql.query(
          `update os.company_directory_profiles set website_url = null where company_id = $1`,
          [ferrybill],
        ),
      );

      await ensureSeeded(ctx);

      const rows = await asServiceInTest(ctx.db, (sql) =>
        sql.query<{ website_url: string | null }>(
          `select website_url from os.company_directory_profiles where company_id = $1`,
          [ferrybill],
        ),
      );
      expect(rows).toEqual([{ website_url: null }]);
    } finally {
      await ctx.db.close();
    }
  });
});

describe('the reset', () => {
  let ctx: TestContext;

  beforeEach(async () => {
    ctx = await createSeededContext();
  });
  afterEach(async () => {
    matchingStandin.week = WEEK_OF_THE_SEEDED_ASK;
    await ctx.db.close();
  });

  it('empties every table of ours and of the stand-ins before it seeds again', async () => {
    // Rows the seed does not write but the running prototype does.
    await ctx.connections.email.findRecipient(personId('F01'));
    await asServiceInTest(ctx.db, async (sql) => {
      await sql.query(
        `insert into prototype.outbox (to_address, from_address, subject, text_body, kind)
         values ('someone@made-up.example', 'network@made-up.example', 'A subject', 'A body',
                 'weekly_digest')`,
      );
      await sql.query(
        `insert into network.job_runs (job_name, started_at, finished_at, status)
         values ('flag_check', $1, $1, 'succeeded')`,
        [TEST_NOW],
      );
      await sql.query(
        `insert into network.digests_sent (person_id, week, contents, sent_at)
         values ($1, '2026-W47', '{}'::jsonb, $2)`,
        [personId('F01'), TEST_NOW],
      );
      await sql.query(
        `insert into network.flags_sent (kind, subject_id, sent_at)
         values ('digest_missed', '2026-W47', $1)`,
        [TEST_NOW],
      );
      // The record a take-down leaves (migration 0020; B18).
      await sql.query(
        `insert into network.blocker_removals (
           blocker_id, company_id, reason, removed_by_role, removed_by_person_id,
           status_at_removal, sharing_choice, posted_at, removed_at
         )
         values (gen_random_uuid(), $1, 'taken_down', 'founder', $2, 'open', 'volta_only', $3, $3)`,
        [seedId('company', 'C01'), personId('F01'), TEST_NOW],
      );
      await sql.query(
        `insert into os.monthly_updates (company_id, month, submitted_at, submitted_by)
         values ($1, '2026-11', $2, $3)`,
        [seedId('company', 'C01'), TEST_NOW, personId('F01')],
      );
      await sql.query(
        `insert into os.monthly_update_drafts (company_id, month, saved_at, saved_by)
         values ($1, '2026-11', $2, $3)`,
        [seedId('company', 'C02'), TEST_NOW, personId('F03')],
      );
    });
    // Volta staff renamed one added topic and merged another (L5): the record of those changes
    // is the one table of ours the service cannot delete from by itself.
    await insertTopic(ctx, ADDED_TOPIC);
    await renameTopic(ctx, SEEDED_STAFF, ADDED_TOPIC.id, {
      broadName: ADDED_TOPIC.broadName,
      specificName: 'Pricing for school boards',
    });
    await mergeTopic(ctx, SEEDED_STAFF, 'office-and-leases', 'large-customer-pricing');
    const before = await tablesHoldingRows(ctx);

    // The emptied database is seen by stopping the reset's second half: the database refuses
    // an ask whose week is not an ISO week, and the reset then takes out what it had written.
    matchingStandin.week = 'not-a-week';
    await expect(resetAndSeed(ctx)).rejects.toThrow();

    expect(before.all).toBeGreaterThan(20);
    expect(before.holding).toContain('network.topic_changes');
    expect(before.holding).toContain('network.blocker_removals');
    expect((await tablesHoldingRows(ctx)).holding).toEqual([]);
  });

  it('is repeatable: a reset gives the same rows with the same ids', async () => {
    const countsBefore = await countPrototypeData(ctx);
    const idsBefore = await selectSeededIds(ctx);

    await resetAndSeed(ctx);

    expect(await countPrototypeData(ctx)).toEqual(countsBefore);
    expect(await selectSeededIds(ctx)).toEqual(idsBefore);
  });

  it('fills the directory cards again', async () => {
    const cardsBefore = await countDirectoryCards(ctx);
    await asServiceInTest(ctx.db, (sql) => sql.query(`delete from os.company_directory_profiles`));

    await resetAndSeed(ctx);

    expect(cardsBefore.profiles).toBeGreaterThan(0);
    expect(await countDirectoryCards(ctx)).toEqual(cardsBefore);
  });

  it('clears what the prototype added since the seed', async () => {
    await asServiceInTest(ctx.db, (sql) =>
      sql.query(`delete from network.pilot_list where person_id = $1`, [personId('F02')]),
    );
    const beforeReset = await countPrototypeData(ctx);

    await resetAndSeed(ctx);

    const afterReset = await countPrototypeData(ctx);
    expect(afterReset.pilotFounders).toBe(beforeReset.pilotFounders + 1);
  });

  it('counts the history back from the clock, wherever it stands', async () => {
    ctx.clock.advance(30);
    await resetAndSeed(ctx);

    const rows = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ newest_post: Date }>(
        `select max(b.posted_at) as newest_post from network.blockers b`,
      ),
    );
    const ageInDays =
      (ctx.clock.now().getTime() - (rows[0]?.newest_post.getTime() ?? 0)) / 86_400_000;
    expect(ageInDays).toBeGreaterThan(0);
    expect(ageInDays).toBeLessThan(7);
  });
});

describe('a seed that cannot finish', () => {
  it('saves nothing when the dataset cannot be read, and says which file and which setting', async () => {
    const ctx = await createTestContext({ config: { datasetDirectory: 'no-such-folder' } });
    try {
      const failure: unknown = await ensureSeeded(ctx).catch((error: unknown) => error);

      expect(failure).toBeInstanceOf(SeedDataError);
      const message = failure instanceof Error ? failure.message : '';
      expect(message).toContain('test-founders.csv is missing from the dataset folder');
      expect(message).toContain('DATASET_DIRECTORY');
      // The file's name and the setting's, not the reader's own words or a path on this machine.
      expect(message).not.toMatch(/no-such-folder|ENOENT/);
      expect((await countPrototypeData(ctx)).founders).toBe(0);
    } finally {
      await ctx.db.close();
    }
  });

  it('keeps the data it had when a reset cannot read the dataset', async () => {
    const ctx = await createTestContext();
    try {
      await ensureSeeded(ctx);
      const before = await countPrototypeData(ctx);
      const broken = { ...ctx, config: { ...ctx.config, datasetDirectory: 'no-such-folder' } };

      await expect(resetAndSeed(broken)).rejects.toBeInstanceOf(SeedDataError);

      expect(await countPrototypeData(ctx)).toEqual(before);
    } finally {
      await ctx.db.close();
    }
  });

  it('leaves the database empty, not half-seeded, when the history is refused', async () => {
    const ctx = await createTestContext();
    // The database refuses an ask whose week is not an ISO week (`asks_week_format`). By then
    // the people, the blockers, the reply and the call offer are saved, each in a transaction
    // of its own.
    matchingStandin.week = 'not-a-week';
    try {
      await expect(ensureSeeded(ctx)).rejects.toThrow();

      const counts = await countPrototypeData(ctx);
      expect(counts.founders).toBe(0);
      expect(counts.topics).toBe(0);
      expect(counts.openBlockers).toBe(0);
      expect(counts.replies).toBe(0);
      // Nothing is in the way of the next try.
      matchingStandin.week = WEEK_OF_THE_SEEDED_ASK;
      await ensureSeeded(ctx);
      expect((await countPrototypeData(ctx)).founders).toBe(25);
    } finally {
      matchingStandin.week = WEEK_OF_THE_SEEDED_ASK;
      await ctx.db.close();
    }
  });
});

describe('a reset after Volta staff renamed or merged a topic (Laura 20 Nov, L5; J2)', () => {
  let ctx: TestContext;
  let startingPoint: Awaited<ReturnType<typeof countPrototypeData>>;
  let startingIds: Record<string, string[]>;

  /** The topic list as a founder's pages read it, and the record staff read. */
  async function selectTopicsAndChanges(): Promise<{ topics: unknown[]; changes: number }> {
    return asServiceInTest(ctx.db, async (sql) => ({
      topics: await sql.query(
        `select t.id, t.broad_name, t.specific_name, t.is_active, t.merged_into_topic_id
         from network.topics t order by t.sort_order, t.id`,
      ),
      changes:
        (
          await sql.query<{ changes: number }>(
            `select count(*)::int as changes from network.topic_changes`,
          )
        )[0]?.changes ?? -1,
    }));
  }

  beforeEach(async () => {
    ctx = await createSeededContext();
    startingPoint = await countPrototypeData(ctx);
    startingIds = await selectSeededIds(ctx);
  });
  afterEach(() => ctx.db.close());

  it('returns to the starting point after a rename: the topic has its seeded name again', async () => {
    const before = await selectTopicsAndChanges();
    await renameTopic(ctx, SEEDED_STAFF, 'office-and-leases', {
      broadName: 'Running the company',
      specificName: 'Leases and landlords',
    });

    await resetAndSeed(ctx);

    expect(await selectTopicsAndChanges()).toEqual({ ...before, changes: 0 });
    expect(await countPrototypeData(ctx)).toEqual(startingPoint);
  });

  it('returns to the starting point after a merge: the merged topic is back, with its blocker under it', async () => {
    const before = await selectTopicsAndChanges();
    const merged = await mergeTopic(
      ctx,
      SEEDED_STAFF,
      'office-and-leases',
      'large-customer-pricing',
    );
    expect(merged).toMatchObject({ wasMerged: true, blockersMoved: 1 });

    await resetAndSeed(ctx);

    expect(await selectTopicsAndChanges()).toEqual({ ...before, changes: 0 });
    expect(await selectSeededIds(ctx)).toEqual(startingIds);
    const underIt = await asServiceInTest(ctx.db, (sql) =>
      sql.query<{ id: string }>(`select b.id from network.blockers b where b.topic_id = $1`, [
        'office-and-leases',
      ]),
    );
    expect(underIt).toEqual([{ id: blockerId('B41') }]);
  });

  it('can be pressed again afterwards, and a topic added since goes with everything else', async () => {
    await insertTopic(ctx, ADDED_TOPIC);
    await renameTopic(ctx, SEEDED_STAFF, ADDED_TOPIC.id, {
      broadName: ADDED_TOPIC.broadName,
      specificName: 'Pricing for school boards',
    });

    await resetAndSeed(ctx);
    await resetAndSeed(ctx);

    expect(await countPrototypeData(ctx)).toEqual(startingPoint);
  });
});
