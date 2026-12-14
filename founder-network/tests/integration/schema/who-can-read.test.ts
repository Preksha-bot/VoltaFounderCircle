/**
 * One test per cell of the "who can read it" column of the feasibility draft's table list
 * (section 3), and the privacy rules of phase2-code-standards section 7 that are row rules:
 * each test signs in as someone who must not see a thing and tries to read it.
 *
 * The people in the scenario:
 *   asker, coFounder   two founders of the company that posts the blockers
 *   helper             a founder of another company, who replies and offers a call
 *   outsider           a founder of a third company, who has nothing to do with any of it
 *   notOnPilot         a founder of a fourth company who is not on the pilot list
 *   coach, staff       Volta's side
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { Database } from '@/db/types';

import { asPersonInTest, asServiceInTest, createTestDatabase } from '../../support/database';

import {
  CALL_OFFER_NOTE,
  countRows,
  countRowsAs,
  ensureSettings,
  firstRow,
  insertCompany,
  insertCompanyWithFounder,
  insertDirectoryConsent,
  insertPerson,
  insertTopic,
  newBlockerPayload,
  NOT_PERMITTED,
  NOW,
  ORIGINAL_TEXT,
  postBlocker,
  refusalOf,
  REPLY_TEXT,
  sendCallOffer,
  sendReply,
  setBlockerStatus,
  submitUpdate,
  TODAY,
  type TestCompany,
  type TestPerson,
} from './schema-fixtures';

interface Scenario {
  readonly topicId: string;
  readonly askerCompany: TestCompany;
  readonly asker: TestPerson;
  readonly coFounder: TestPerson;
  readonly helper: TestPerson;
  readonly outsider: TestPerson;
  readonly notOnPilot: TestPerson;
  readonly coach: TestPerson;
  readonly staff: TestPerson;
  readonly withNameId: string;
  readonly withoutNameId: string;
  readonly voltaOnlyId: string;
}

/** Three open blockers of one company, one for each sharing choice, and the people around them. */
async function buildScenario(db: Database): Promise<Scenario> {
  const topicId = await insertTopic(db);
  const { company: askerCompany, founder: asker } = await insertCompanyWithFounder(db);
  const coFounder = await insertPerson(db, 'founder', askerCompany);
  const { founder: helper } = await insertCompanyWithFounder(db);
  const { founder: outsider } = await insertCompanyWithFounder(db);
  const notOnPilot = await insertPerson(db, 'founder', await insertCompany(db), {
    onPilotList: false,
  });
  const coach = await insertPerson(db, 'coach');
  const staff = await insertPerson(db, 'staff');
  await ensureSettings(db, helper);

  const withName = await postBlocker(db, asker, newBlockerPayload(topicId, 'with_name'));
  const withoutName = await postBlocker(db, asker, newBlockerPayload(topicId, 'without_name'));
  const voltaOnly = await postBlocker(db, asker, newBlockerPayload(topicId, 'volta_only'));

  return {
    topicId,
    askerCompany,
    asker,
    coFounder,
    helper,
    outsider,
    notOnPilot,
    coach,
    staff,
    withNameId: withName.blocker_id,
    withoutNameId: withoutName.blocker_id,
    voltaOnlyId: voltaOnly.blocker_id,
  };
}

let db: Database;
/** Read-only tests share this scenario. A test that changes anything builds its own. */
let shared: Scenario;

beforeAll(async () => {
  db = await createTestDatabase();
  shared = await buildScenario(db);
});

afterAll(async () => {
  await db.close();
});

/** The ids of the scenario's three blockers, as a query parameter. */
function blockerIds(scenario: Scenario): string[] {
  return [scenario.withNameId, scenario.withoutNameId, scenario.voltaOnlyId];
}

describe('network.blockers: the founder’s company and Volta', () => {
  it('lets the founder who posted read all three', async () => {
    const seen = await countRowsAs(db, shared.asker, 'network.blockers', 'id = any($1)', [
      blockerIds(shared),
    ]);

    expect(seen).toBe(3);
  });

  it('lets a co-founder of the same company read all three (B14)', async () => {
    const seen = await countRowsAs(db, shared.coFounder, 'network.blockers', 'id = any($1)', [
      blockerIds(shared),
    ]);

    expect(seen).toBe(3);
  });

  it.each(['with_name', 'without_name', 'volta_only'])(
    'hides a %s blocker from a founder of another company',
    async (sharingChoice) => {
      const seen = await countRowsAs(
        db,
        shared.helper,
        'network.blockers',
        'id = any($1) and sharing_choice = $2',
        [blockerIds(shared), sharingChoice],
      );

      expect(seen).toBe(0);
    },
  );

  it('lets a coach and a staff member read all three', async () => {
    const seenByCoach = await countRowsAs(db, shared.coach, 'network.blockers', 'id = any($1)', [
      blockerIds(shared),
    ]);
    const seenByStaff = await countRowsAs(db, shared.staff, 'network.blockers', 'id = any($1)', [
      blockerIds(shared),
    ]);

    expect([seenByCoach, seenByStaff]).toEqual([3, 3]);
  });
});

describe('network.shared_blockers: what other founders see', () => {
  it('has no column for the founder, the company or the original text', async () => {
    const columns = await db.query<{ column_name: string }>(
      `select column_name::text
       from information_schema.columns
       where table_schema = 'network' and table_name = 'shared_blockers'
       order by column_name`,
    );

    expect(columns.map((column) => column.column_name)).toEqual([
      'blocker_id',
      'created_at',
      'headline',
      'is_open',
      'shared_on',
      'shown_company',
      'shown_name',
      'topic_id',
      'wording',
      'would_help',
    ]);
  });

  it('shows another founder a without-name blocker with no name and no company', async () => {
    const rows = await asPersonInTest(db, shared.helper.id, (sql) =>
      sql.query<{ shown_name: string | null; shown_company: string | null; wording: string }>(
        `select shown_name, shown_company, wording
         from network.shared_blockers where blocker_id = $1`,
        [shared.withoutNameId],
      ),
    );

    expect(rows).toHaveLength(1);
    expect(firstRow(rows).shown_name).toBeNull();
    expect(firstRow(rows).shown_company).toBeNull();
    expect(firstRow(rows).wording).not.toContain('Acme Robotics');
    expect(ORIGINAL_TEXT).toContain('Acme Robotics');
  });

  it('shows another founder a with-name blocker with the founder’s name and company', async () => {
    const rows = await asPersonInTest(db, shared.helper.id, (sql) =>
      sql.query<{ shown_name: string | null; shown_company: string | null }>(
        `select shown_name, shown_company from network.shared_blockers where blocker_id = $1`,
        [shared.withNameId],
      ),
    );

    expect(rows).toEqual([
      { shown_name: shared.asker.fullName, shown_company: shared.askerCompany.name },
    ]);
  });

  it('holds no row at all for a Volta-only blocker', async () => {
    const stored = await asServiceInTest(db, (sql) =>
      countRows(sql, 'network.shared_blockers', 'blocker_id = $1', [shared.voltaOnlyId]),
    );

    expect(stored).toBe(0);
  });

  it('leaves a company’s own posts off its board with "not exists" against network.blockers', async () => {
    const boardQuery = `network.shared_blockers s`;
    const boardFilter = `s.is_open
      and s.blocker_id = any($1)
      and not exists (select 1 from network.blockers b where b.id = s.blocker_id)`;

    const seenByOwnCompany = await countRowsAs(db, shared.coFounder, boardQuery, boardFilter, [
      blockerIds(shared),
    ]);
    const seenByOthers = await countRowsAs(db, shared.outsider, boardQuery, boardFilter, [
      blockerIds(shared),
    ]);

    expect(seenByOwnCompany).toBe(0);
    expect(seenByOthers).toBe(2);
  });
});

/*
 * Privacy rules 1 and 2, ASSUMPTIONS D4. One Submit can post a with-name card and a
 * without-name card, add a topic (here from a Volta-only blocker) and share a "What helped?"
 * line, all in one transaction and at one instant. Anything readable on two of those rows that
 * only that Submit has in common would let another founder put the named founder's name on the
 * other three. So the three tables every founder reads keep a day and never an instant, and a
 * signed-in person is granted their columns one by one.
 */
describe('what one Submit wrote cannot be put back together by another founder', () => {
  const TABLES_EVERY_FOUNDER_READS = ['shared_blockers', 'shared_answers', 'topics'] as const;
  type SharedTable = (typeof TABLES_EVERY_FOUNDER_READS)[number];

  /** The Submit described above, and a founder of another company who reads what it left. */
  async function submitEverythingAtOnce(): Promise<{
    reader: TestPerson;
    namedCardId: string;
    unnamedCardId: string;
    addedTopicId: string;
    sharedLine: string;
  }> {
    const { founder: reader } = await insertCompanyWithFounder(db);
    const { founder: asker } = await insertCompanyWithFounder(db);
    const [solvedTopicId, namedTopicId, unnamedTopicId] = [
      await insertTopic(db),
      await insertTopic(db),
      await insertTopic(db),
    ];
    const suffix = randomUUID().slice(0, 8);
    const sharedLine = `A private thing that worked for us ${suffix}`;
    // Posted a month earlier, so only its closing belongs to the Submit under test.
    const solved = await postBlocker(
      db,
      asker,
      newBlockerPayload(solvedTopicId, 'volta_only'),
      '2026-10-20T09:00:00.000Z',
    );
    const namedCard = newBlockerPayload(namedTopicId, 'with_name', {
      headline: `Named card ${suffix}`,
      wording: `Wording of the named card ${suffix}`,
      would_help: `help for the named card ${suffix}`,
    });
    const unnamedCard = newBlockerPayload(unnamedTopicId, 'without_name', {
      headline: `Unnamed card ${suffix}`,
      wording: `Wording of the unnamed card ${suffix}`,
      would_help: `help for the unnamed card ${suffix}`,
    });

    const result = await submitUpdate(db, asker, {
      statusTaps: [
        {
          blocker_id: solved.blocker_id,
          status: 'solved',
          outcome: { what_helped: sharedLine, share_what_helped: true },
        },
      ],
      newBlockers: [
        namedCard,
        unnamedCard,
        newBlockerPayload(
          { broad_name: 'Talent and team', specific_name: `Falling out ${suffix}` },
          'volta_only',
        ),
      ],
    });

    const addedTopicId = result.new_blockers[2]?.topic_id;
    if (addedTopicId === undefined) throw new Error('The Submit did not add its topic.');
    return {
      reader,
      namedCardId: namedCard.id,
      unnamedCardId: unnamedCard.id,
      addedTopicId,
      sharedLine,
    };
  }

  interface SelectableColumn {
    readonly column_name: string;
    readonly data_type: string;
  }

  /** The columns of `table` a signed-in person may select, with their types. */
  function selectableColumns(table: SharedTable): Promise<SelectableColumn[]> {
    return db.query<SelectableColumn>(
      `select c.column_name::text, c.data_type::text
       from information_schema.columns c
       where c.table_schema = 'network'
         and c.table_name = $1
         and has_column_privilege('authenticated', 'network.' || c.table_name, c.column_name, 'select')
       order by c.ordinal_position`,
      [table],
    );
  }

  /**
   * Every value `reader` can read on one row of `table`, as text. Switches are left out: two
   * rows both being open says nothing about who wrote them.
   */
  async function valuesReadableOn(
    reader: TestPerson,
    table: SharedTable,
    where: string,
    param: string,
  ): Promise<string[]> {
    const columns = (await selectableColumns(table)).filter(
      (column) => column.data_type !== 'boolean',
    );
    // Column names come from the catalogue and `where` is a literal written below, never input.
    const selectList = columns.map((column) => `${column.column_name}::text`).join(', ');
    const rows = await asPersonInTest(db, reader.id, (sql) =>
      sql.query<Record<string, string | null>>(
        `select ${selectList} from network.${table} where ${where}`,
        [param],
      ),
    );
    return Object.values(firstRow(rows)).filter((value) => value !== null);
  }

  it('lets a signed-in person select no instant on those three tables', async () => {
    const columns = (
      await Promise.all(TABLES_EVERY_FOUNDER_READS.map((table) => selectableColumns(table)))
    ).flat();

    expect(columns.length).toBeGreaterThan(0);
    expect(columns.filter((column) => column.data_type.startsWith('time'))).toEqual([]);
    expect(columns.map((column) => column.column_name)).not.toContain('created_at');
  });

  // xmin is the id of the transaction that wrote a row and ctid is where the row sits: either
  // would tie the rows of one save together as surely as a timestamp.
  it.each(
    TABLES_EVERY_FOUNDER_READS.flatMap((table) =>
      ['created_at', 'xmin', 'ctid'].map((column) => [table, column] as const),
    ),
  )('refuses another founder %s.%s', async (table, column) => {
    const refusal = await refusalOf(
      asPersonInTest(db, shared.outsider.id, (sql) =>
        sql.query(`select ${column}::text from network.${table} limit 1`),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });

  it('leaves the named card with nothing but the day in common with the other three rows', async () => {
    const written = await submitEverythingAtOnce();
    const read = (table: SharedTable, where: string, param: string): Promise<string[]> =>
      valuesReadableOn(written.reader, table, where, param);

    const namedCard = await read('shared_blockers', 'blocker_id = $1::uuid', written.namedCardId);
    const others = {
      unnamedCard: await read('shared_blockers', 'blocker_id = $1::uuid', written.unnamedCardId),
      addedTopic: await read('topics', 'id = $1', written.addedTopicId),
      sharedAnswer: await read('shared_answers', 'what_helped = $1', written.sharedLine),
    };
    const inCommonWithTheNamedCard = Object.fromEntries(
      Object.entries(others).map(([row, values]) => [
        row,
        values.filter((value) => namedCard.includes(value)),
      ]),
    );

    expect(inCommonWithTheNamedCard).toEqual({
      unnamedCard: [TODAY],
      addedTopic: [TODAY],
      sharedAnswer: [TODAY],
    });
  });

  it('keeps the Atlantic calendar day, whatever the hour: an evening post is shared "today"', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    const { founder: reader } = await insertCompanyWithFounder(db);
    // 8:30 pm on 24 November in Halifax is already the 25th in UTC. Every other date on the
    // screens is Atlantic, so the day another founder reads must be the 24th too.
    const lateEvening = '2026-11-25T00:30:00.000Z';
    const suffix = randomUUID().slice(0, 8);
    const sharedLine = `What worked that evening ${suffix}`;
    const solved = await postBlocker(
      db,
      founder,
      newBlockerPayload(shared.topicId, 'volta_only'),
      '2026-10-20T09:00:00.000Z',
    );

    const result = await submitUpdate(
      db,
      founder,
      {
        statusTaps: [
          {
            blocker_id: solved.blocker_id,
            status: 'solved',
            outcome: { what_helped: sharedLine, share_what_helped: true },
          },
        ],
        newBlockers: [
          newBlockerPayload(
            { broad_name: 'Sales', specific_name: `Evening topic ${suffix}` },
            'without_name',
          ),
        ],
      },
      lateEvening,
    );
    const [saved] = result.new_blockers;
    if (saved === undefined) throw new Error('Expected the Submit to save one blocker.');
    const days = await asPersonInTest(db, reader.id, async (sql) => ({
      sharedBlocker: await sql.query<{ day: string }>(
        `select shared_on::text as day from network.shared_blockers where blocker_id = $1`,
        [saved.blocker_id],
      ),
      sharedAnswer: await sql.query<{ day: string }>(
        `select shared_on::text as day from network.shared_answers where what_helped = $1`,
        [sharedLine],
      ),
      addedTopic: await sql.query<{ day: string }>(
        `select added_on::text as day from network.topics where id = $1`,
        [saved.topic_id],
      ),
    }));

    expect(days).toEqual({
      sharedBlocker: [{ day: '2026-11-24' }],
      sharedAnswer: [{ day: '2026-11-24' }],
      addedTopic: [{ day: '2026-11-24' }],
    });
  });

  it('follows daylight saving in Halifax: three hours behind UTC in summer', async () => {
    const days = await asServiceInTest(db, (sql) =>
      sql.query<{ before_midnight: string; after_midnight: string }>(
        `select network.atlantic_day('2026-07-02T02:30:00Z')::text as before_midnight,
                network.atlantic_day('2026-07-02T03:30:00Z')::text as after_midnight`,
      ),
    );

    expect(days).toEqual([{ before_midnight: '2026-07-01', after_midnight: '2026-07-02' }]);
  });
});

describe('a Volta-only blocker: seen by no other founder, anywhere', () => {
  it('cannot be replied to, and the refusal does not say that it exists', async () => {
    const refusal = await refusalOf(sendReply(db, shared.helper, shared.voltaOnlyId));
    const refusalForUnknownId = await refusalOf(sendReply(db, shared.helper, randomUUID()));

    expect(refusal).toBe('blocker_not_open_for_help');
    expect(refusalForUnknownId).toBe('blocker_not_open_for_help');
  });

  it('cannot be offered a call', async () => {
    const refusal = await refusalOf(sendCallOffer(db, shared.helper, shared.voltaOnlyId));

    expect(refusal).toBe('blocker_not_open_for_help');
  });

  it('cannot be put in an ask, even by the digest job (E9)', async () => {
    const refusal = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(
          `insert into network.asks (blocker_id, helper_id, week, asked_at)
           values ($1, $2, '2026-W47', $3)`,
          [shared.voltaOnlyId, shared.helper.id, NOW],
        ),
      ),
    );

    expect(refusal).toBe('ask_needs_an_open_shared_blocker');
  });

  it('cannot be the source of an "I’ve been through this" tap', async () => {
    const refusal = await refusalOf(
      asPersonInTest(db, shared.helper.id, (sql) =>
        sql.query(
          `insert into network.been_there (person_id, topic_id, source, source_blocker_id, happened_at)
           values ($1, $2, 'tapped', $3, $4)`,
          [shared.helper.id, shared.topicId, shared.voltaOnlyId, NOW],
        ),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });
});

describe('a founder who is not on the pilot list (I3)', () => {
  it.each([
    'network.topics',
    'network.shared_blockers',
    'network.shared_answers',
    'network.directory_entries',
    'network.blockers',
    'network.network_settings',
  ])('reads nothing from %s', async (table) => {
    const seen = await countRowsAs(db, shared.notOnPilot, table);

    expect(seen).toBe(0);
  });

  it('cannot post a blocker', async () => {
    const refusal = await refusalOf(
      postBlocker(db, shared.notOnPilot, newBlockerPayload(shared.topicId, 'volta_only')),
    );

    expect(refusal).toBe('network_not_enabled');
  });

  it('is refused by the row rule too, when the save function is bypassed', async () => {
    const refusal = await refusalOf(
      asPersonInTest(db, shared.notOnPilot.id, (sql) =>
        sql.query(
          `insert into network.blockers (
             company_id, founder_id, original_text, headline, wording, topic_id, topic_set_by,
             topic_certainty, anonymity, sharing_choice, posted_at
           )
           values ($1, $2, 'text', 'headline', 'wording', $3, 'founder', 'picked', 'yes',
                   'volta_only', $4)`,
          [shared.notOnPilot.companyId, shared.notOnPilot.id, shared.topicId, NOW],
        ),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });
});

describe('a shared blocker whose founder is taken off the pilot list (I3)', () => {
  let scenario: Scenario;
  /** A founder of another company who replied to the with-name blocker before the change. */
  let earlierHelper: TestPerson;

  /** Takes a founder off the pilot list, or puts them back, the way Volta staff do. */
  async function setOnPilotList(person: TestPerson, isOn: boolean): Promise<void> {
    await asPersonInTest(db, scenario.staff.id, (sql) =>
      isOn
        ? sql.query(`insert into network.pilot_list (person_id, added_at) values ($1, $2)`, [
            person.id,
            NOW,
          ])
        : sql.query(`delete from network.pilot_list where person_id = $1`, [person.id]),
    );
  }

  /** How many of the scenario's two shared blockers `reader` can read. */
  function sharedRowsSeenBy(reader: TestPerson): Promise<number> {
    return countRowsAs(db, reader, 'network.shared_blockers', 'blocker_id = any($1)', [
      [scenario.withNameId, scenario.withoutNameId],
    ]);
  }

  beforeEach(async () => {
    scenario = await buildScenario(db);
    earlierHelper = (await insertCompanyWithFounder(db)).founder;
    await ensureSettings(db, earlierHelper);
    await sendReply(db, earlierHelper, scenario.withNameId);
    await setOnPilotList(scenario.asker, false);
  });

  it('leaves every other founder’s board, with or without a name', async () => {
    const named = await asPersonInTest(db, scenario.outsider.id, (sql) =>
      sql.query<{ shown_name: string | null }>(
        `select shown_name from network.shared_blockers where blocker_id = any($1)`,
        [[scenario.withNameId, scenario.withoutNameId]],
      ),
    );

    expect(named).toEqual([]);
  });

  it('is still read by its own company, by Volta, and by a founder who had already replied', async () => {
    const seen = {
      coFounder: await sharedRowsSeenBy(scenario.coFounder),
      coach: await sharedRowsSeenBy(scenario.coach),
      staff: await sharedRowsSeenBy(scenario.staff),
      earlierHelper: await sharedRowsSeenBy(earlierHelper),
    };

    expect(seen).toEqual({ coFounder: 2, coach: 2, staff: 2, earlierHelper: 1 });
  });

  it('takes no reply and no call offer, with the refusal a Volta-only blocker gets', async () => {
    const refusals = [
      await refusalOf(sendReply(db, scenario.helper, scenario.withNameId)),
      await refusalOf(sendReply(db, scenario.helper, scenario.withoutNameId)),
      await refusalOf(sendCallOffer(db, scenario.helper, scenario.withNameId)),
      // A founder who replied earlier still reads the blocker, and is refused all the same.
      await refusalOf(sendCallOffer(db, earlierHelper, scenario.withNameId)),
    ];

    expect(refusals).toEqual(Array.from({ length: 4 }, () => 'blocker_not_open_for_help'));
  });

  it('cannot be the source of an "I’ve been through this" tap', async () => {
    const refusal = await refusalOf(
      asPersonInTest(db, scenario.outsider.id, (sql) =>
        sql.query(
          `insert into network.been_there (person_id, topic_id, source, source_blocker_id, happened_at)
           values ($1, $2, 'tapped', $3, $4)`,
          [scenario.outsider.id, scenario.topicId, scenario.withNameId, NOW],
        ),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });

  it('is back on the board, and open for help, once the founder is back on the list', async () => {
    await setOnPilotList(scenario.asker, true);

    const seenByOutsider = await sharedRowsSeenBy(scenario.outsider);
    const replyId = await sendReply(db, scenario.helper, scenario.withoutNameId);

    expect(seenByOutsider).toBe(2);
    expect(replyId).toEqual(expect.any(String));
  });

  it('keeps a co-founder’s blocker on the board: the rule is about the founder who posted it', async () => {
    const byCoFounder = await postBlocker(
      db,
      scenario.coFounder,
      newBlockerPayload(scenario.topicId, 'without_name'),
    );

    const seenByOutsider = await countRowsAs(
      db,
      scenario.outsider,
      'network.shared_blockers',
      'blocker_id = $1',
      [byCoFounder.blocker_id],
    );

    expect(seenByOutsider).toBe(1);
  });

  describe('network.asker_has_network, the yes or no behind the row rule', () => {
    /** Asks the function about a blocker as `caller`. */
    async function askAs(caller: TestPerson, blockerId: string): Promise<boolean> {
      const rows = await asPersonInTest(db, caller.id, (sql) =>
        sql.query<{ answer: boolean }>(`select network.asker_has_network($1) as answer`, [
          blockerId,
        ]),
      );
      return firstRow(rows).answer;
    }

    it('says yes only for a shared blocker whose founder has the network', async () => {
      const whileOff = await askAs(scenario.outsider, scenario.withoutNameId);
      await setOnPilotList(scenario.asker, true);
      const backOn = await askAs(scenario.outsider, scenario.withoutNameId);

      expect({ whileOff, backOn }).toEqual({ whileOff: false, backOn: true });
    });

    it('says no for a Volta-only blocker and for an unknown id alike, so it cannot show that one exists', async () => {
      await setOnPilotList(scenario.asker, true);

      const voltaOnly = await askAs(scenario.outsider, scenario.voltaOnlyId);
      const unknown = await askAs(scenario.outsider, randomUUID());

      expect({ voltaOnly, unknown }).toEqual({ voltaOnly: false, unknown: false });
    });

    it('says no to a founder who is not on the pilot list themselves', async () => {
      await setOnPilotList(scenario.asker, true);

      expect(await askAs(scenario.notOnPilot, scenario.withNameId)).toBe(false);
    });

    it('cannot be called by the jobs or with no sign-in', async () => {
      const callable = await db.query<{ role: string }>(
        `select r.role
         from unnest(array['service_role', 'anon']) as r(role)
         where has_function_privilege(r.role, 'network.asker_has_network(uuid)', 'execute')`,
      );

      expect(callable).toEqual([]);
    });
  });
});

describe('posting in someone else’s name', () => {
  /** Inserts a Volta-only blocker straight into the table, as `asWhom`. */
  function insertBlockerFor(asWhom: TestPerson, companyId: string | null, founderId: string) {
    return asPersonInTest(db, asWhom.id, (sql) =>
      sql.query(
        `insert into network.blockers (
           company_id, founder_id, original_text, headline, wording, topic_id, topic_set_by,
           topic_certainty, anonymity, sharing_choice, posted_at
         )
         values ($1, $2, 'text', 'headline', 'wording', $3, 'founder', 'picked', 'yes',
                 'volta_only', $4)`,
        [companyId, founderId, shared.topicId, NOW],
      ),
    );
  }

  it('refuses a blocker posted for another company', async () => {
    const refusal = await refusalOf(
      insertBlockerFor(shared.outsider, shared.askerCompany.id, shared.outsider.id),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });

  it('refuses a blocker posted as another founder, even a co-founder', async () => {
    const refusal = await refusalOf(
      insertBlockerFor(shared.coFounder, shared.askerCompany.id, shared.asker.id),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });

  it('refuses a blocker posted by a coach or a staff member', async () => {
    const byCoach = await refusalOf(
      insertBlockerFor(shared.coach, shared.askerCompany.id, shared.coach.id),
    );
    const byStaff = await refusalOf(
      insertBlockerFor(shared.staff, shared.askerCompany.id, shared.staff.id),
    );

    expect([byCoach, byStaff]).toEqual([NOT_PERMITTED, NOT_PERMITTED]);
  });
});

describe('a closed blocker', () => {
  it('leaves other founders’ view, but its helper and its own company still read it (B13)', async () => {
    const scenario = await buildScenario(db);
    await sendReply(db, scenario.helper, scenario.withoutNameId);
    await setBlockerStatus(db, scenario.asker, {
      blocker_id: scenario.withoutNameId,
      status: 'no_longer_priority',
    });

    const where = 'blocker_id = $1';
    const params = [scenario.withoutNameId];
    const seenByOutsider = await countRowsAs(
      db,
      scenario.outsider,
      'network.shared_blockers',
      where,
      params,
    );
    const seenByHelper = await countRowsAs(
      db,
      scenario.helper,
      'network.shared_blockers',
      where,
      params,
    );
    const seenByCoFounder = await countRowsAs(
      db,
      scenario.coFounder,
      'network.shared_blockers',
      where,
      params,
    );

    expect({ seenByOutsider, seenByHelper, seenByCoFounder }).toEqual({
      seenByOutsider: 0,
      seenByHelper: 1,
      seenByCoFounder: 1,
    });
  });
});

describe('network.replies and network.call_offers: the facts', () => {
  let scenario: Scenario;
  let replyId: string;
  let callOfferId: string;

  beforeAll(async () => {
    scenario = await buildScenario(db);
    replyId = await sendReply(db, scenario.helper, scenario.withoutNameId);
    callOfferId = await sendCallOffer(db, scenario.helper, scenario.withoutNameId);
  });

  it.each(['helper', 'asker', 'coFounder', 'coach', 'staff'] as const)(
    'lets the %s see that a reply and a call offer happened',
    async (who) => {
      const replies = await countRowsAs(db, scenario[who], 'network.replies', 'id = $1', [replyId]);
      const offers = await countRowsAs(db, scenario[who], 'network.call_offers', 'id = $1', [
        callOfferId,
      ]);

      expect([replies, offers]).toEqual([1, 1]);
    },
  );

  it('hides them from a founder who is neither the helper nor the asker', async () => {
    const replies = await countRowsAs(db, scenario.outsider, 'network.replies', 'id = $1', [
      replyId,
    ]);
    const offers = await countRowsAs(db, scenario.outsider, 'network.call_offers', 'id = $1', [
      callOfferId,
    ]);

    expect([replies, offers]).toEqual([0, 0]);
  });

  describe('network.reply_texts and network.call_offer_details: the words (Laura 20 Nov, L2)', () => {
    // "Seen by the founder who asked and by Volta's team. Not shown to other founders."
    it.each(['helper', 'asker', 'staff'] as const)(
      'lets the %s read the reply text and the offer’s details',
      async (who) => {
        const words = await asPersonInTest(db, scenario[who].id, async (sql) => ({
          texts: await sql.query(`select text from network.reply_texts where reply_id = $1`, [
            replyId,
          ]),
          details: await sql.query(
            `select note, typed_times, video_url, booking_url
             from network.call_offer_details
             where call_offer_id = $1`,
            [callOfferId],
          ),
        }));

        expect(words).toEqual({
          texts: [{ text: REPLY_TEXT }],
          details: [
            {
              note: CALL_OFFER_NOTE,
              typed_times: ['Tue 2 pm', 'Wed 10 am'],
              video_url: 'https://video.example/room',
              booking_url: null,
            },
          ],
        });
      },
    );

    // G15: a co-founder sees that a reply happened (the fact, above) and never the words. A
    // coach reads the facts for the dashboard and is left out of the words (not decided). Both
    // read the very row in network.replies, which is why the words are not a column of it.
    it.each(['coFounder', 'coach', 'outsider', 'notOnPilot'] as const)(
      'never shows the %s the reply text or the offer’s details',
      async (who) => {
        const texts = await countRowsAs(db, scenario[who], 'network.reply_texts');
        const details = await countRowsAs(db, scenario[who], 'network.call_offer_details');

        expect([texts, details]).toEqual([0, 0]);
      },
    );

    // L3 asks two founders about one blocker over a month, so two helpers can sit on it. Each
    // reads what they wrote themselves and nothing of the other's; a helper's own co-founder
    // reads neither. The asker and staff read both.
    it('shows a second helper on the same blocker only their own words, and a helper’s co-founder none', async () => {
      const own = await buildScenario(db);
      const helperCompany = await insertCompany(db);
      const secondHelper = await insertPerson(db, 'founder', helperCompany);
      const secondHelpersCoFounder = await insertPerson(db, 'founder', helperCompany);
      await ensureSettings(db, secondHelper);
      const firstReplyId = await sendReply(db, own.helper, own.withoutNameId);
      const firstOfferId = await sendCallOffer(db, own.helper, own.withoutNameId);
      const secondReplyId = await sendReply(db, secondHelper, own.withoutNameId);

      const seenBy = async (person: TestPerson): Promise<unknown> =>
        asPersonInTest(db, person.id, async (sql) => ({
          texts: (
            await sql.query<{ reply_id: string }>(
              `select reply_id from network.reply_texts order by reply_id`,
            )
          ).map((row) => row.reply_id),
          details: (
            await sql.query<{ call_offer_id: string }>(
              `select call_offer_id from network.call_offer_details`,
            )
          ).map((row) => row.call_offer_id),
        }));

      expect(await seenBy(secondHelper)).toEqual({ texts: [secondReplyId], details: [] });
      expect(await seenBy(own.helper)).toEqual({ texts: [firstReplyId], details: [firstOfferId] });
      expect(await seenBy(secondHelpersCoFounder)).toEqual({ texts: [], details: [] });
      expect(await seenBy(own.asker)).toEqual({
        texts: [firstReplyId, secondReplyId].sort(),
        details: [firstOfferId],
      });
    });

    it('keeps the words out of the rows a co-founder and a coach can read', async () => {
      const columns = await db.query<{ table_name: string; column_name: string }>(
        `select table_name::text, column_name::text
         from information_schema.columns
         where table_schema = 'network'
           and table_name in ('replies', 'call_offers')
           and data_type in ('text', 'ARRAY', 'jsonb')
         order by table_name, column_name`,
      );

      // The one text column on either facts table is a closed set of four words.
      expect(columns).toEqual([{ table_name: 'call_offers', column_name: 'did_talk_answer' }]);
    });

    it('stores the words as plain text: nothing is encrypted and no key is needed', async () => {
      const saved = await asServiceInTest(db, async (sql) => ({
        text: firstRow(
          await sql.query<{ text: string }>(
            `select text from network.reply_texts where reply_id = $1`,
            [replyId],
          ),
        ).text,
        note: firstRow(
          await sql.query<{ note: string }>(
            `select note from network.call_offer_details where call_offer_id = $1`,
            [callOfferId],
          ),
        ).note,
      }));

      expect(saved).toEqual({ text: REPLY_TEXT, note: CALL_OFFER_NOTE });
    });

    it('refuses a reply that is empty or longer than 600 characters (B8)', async () => {
      const otherHelper = scenario.outsider;
      await ensureSettings(db, otherHelper);
      const sendWithText = (text: string): Promise<unknown> =>
        asPersonInTest(db, otherHelper.id, async (sql) => {
          const newReplyId = randomUUID();
          await sql.query(
            `insert into network.replies (id, blocker_id, helper_id, sent_at)
             values ($1, $2, $3, $4)`,
            [newReplyId, scenario.withNameId, otherHelper.id, NOW],
          );
          await sql.query(`insert into network.reply_texts (reply_id, text) values ($1, $2)`, [
            newReplyId,
            text,
          ]);
        });

      const tooLong = await refusalOf(sendWithText('a'.repeat(601)));
      const onlySpaces = await refusalOf(sendWithText('   '));

      expect([tooLong, onlySpaces]).toEqual(['reply_texts_text_length', 'reply_texts_text_length']);
    });

    it('refuses an optional line on a call offer that is longer than 200 characters (B8)', async () => {
      const otherHelper = scenario.outsider;
      await ensureSettings(db, otherHelper);

      const refusal = await refusalOf(
        asPersonInTest(db, otherHelper.id, async (sql) => {
          const newOfferId = randomUUID();
          await sql.query(
            `insert into network.call_offers (id, blocker_id, helper_id, sent_at)
             values ($1, $2, $3, $4)`,
            [newOfferId, scenario.withNameId, otherHelper.id, NOW],
          );
          await sql.query(
            `insert into network.call_offer_details (call_offer_id, booking_url, note)
             values ($1, 'https://booking.example/mei', $2)`,
            [newOfferId, 'a'.repeat(201)],
          );
        }),
      );

      expect(refusal).toBe('call_offer_details_note_length');
    });

    it.each(['asker', 'staff', 'coach'] as const)(
      'lets only the helper write the words: the %s cannot change or remove them',
      async (who) => {
        const rewording = await refusalOf(
          asPersonInTest(db, scenario[who].id, (sql) =>
            sql.query(`update network.reply_texts set text = 'changed' where reply_id = $1`, [
              replyId,
            ]),
          ),
        );
        const removing = await refusalOf(
          asPersonInTest(db, scenario[who].id, (sql) =>
            sql.query(`delete from network.call_offer_details where call_offer_id = $1`, [
              callOfferId,
            ]),
          ),
        );

        expect([rewording, removing]).toEqual([NOT_PERMITTED, NOT_PERMITTED]);
      },
    );

    it('lets staff read the words but not write them for the helper', async () => {
      // A reply whose text was never saved: the fact alone.
      const otherHelper = (await insertCompanyWithFounder(db)).founder;
      await ensureSettings(db, otherHelper);
      const replyWithNoText = randomUUID();
      await asPersonInTest(db, otherHelper.id, (sql) =>
        sql.query(
          `insert into network.replies (id, blocker_id, helper_id, sent_at) values ($1, $2, $3, $4)`,
          [replyWithNoText, scenario.withNameId, otherHelper.id, NOW],
        ),
      );

      const refusal = await refusalOf(
        asPersonInTest(db, scenario.staff.id, (sql) =>
          sql.query(`insert into network.reply_texts (reply_id, text) values ($1, $2)`, [
            replyWithNoText,
            'Written by staff',
          ]),
        ),
      );

      expect(refusal).toBe(NOT_PERMITTED);
    });
  });
});

describe('how to reach the helper (G12) and who asked (G13)', () => {
  /** What `network.helper_contact` gives `person` about the scenario's helper. */
  function helperContactSeenBy(scenario: Scenario, person: TestPerson): Promise<unknown[]> {
    return asPersonInTest(db, person.id, (sql) =>
      sql.query(`select email, slack_member_id from network.helper_contact($1, $2)`, [
        scenario.withoutNameId,
        scenario.helper.id,
      ]),
    );
  }

  /** What `network.revealed_asker` tells `person` about who posted the without-name blocker. */
  function revealedAskerSeenBy(scenario: Scenario, person: TestPerson): Promise<unknown[]> {
    return asPersonInTest(db, person.id, (sql) =>
      sql.query(`select person_id, company_id from network.revealed_asker($1)`, [
        scenario.withoutNameId,
      ]),
    );
  }

  it('keeps both founders unknown to each other before "Talk more" (M19, M20)', async () => {
    const scenario = await buildScenario(db);
    await sendReply(db, scenario.helper, scenario.withoutNameId);

    expect(await helperContactSeenBy(scenario, scenario.asker)).toEqual([]);
    expect(await revealedAskerSeenBy(scenario, scenario.helper)).toEqual([]);
  });

  it('after "Talk more", shows the helper’s contact details to the asker and nobody else', async () => {
    const scenario = await buildScenario(db);
    const replyId = await sendReply(db, scenario.helper, scenario.withoutNameId);
    await asPersonInTest(db, scenario.asker.id, (sql) =>
      sql.query(`update network.replies set talk_more_at = $1 where id = $2`, [NOW, replyId]),
    );

    expect(await helperContactSeenBy(scenario, scenario.asker)).toEqual([
      { email: scenario.helper.email, slack_member_id: null },
    ]);
    expect(await helperContactSeenBy(scenario, scenario.coFounder)).toEqual([]);
    expect(await helperContactSeenBy(scenario, scenario.outsider)).toEqual([]);
    expect(await helperContactSeenBy(scenario, scenario.staff)).toEqual([]);
  });

  it('after "Talk more", tells that one helper who asked, and nobody else', async () => {
    const scenario = await buildScenario(db);
    const replyId = await sendReply(db, scenario.helper, scenario.withoutNameId);
    await asPersonInTest(db, scenario.asker.id, (sql) =>
      sql.query(`update network.replies set talk_more_at = $1 where id = $2`, [NOW, replyId]),
    );

    expect(await revealedAskerSeenBy(scenario, scenario.helper)).toEqual([
      { person_id: scenario.asker.id, company_id: scenario.askerCompany.id },
    ]);
    expect(await revealedAskerSeenBy(scenario, scenario.outsider)).toEqual([]);
  });

  /*
   * The owner's change of 11 Dec (migration 0019): what an answer shares is the helper's choice.
   * `network.helper_contact` answers the same person at the same moment as before, and hands
   * over only what an answer that already opens contact shares.
   */
  describe('a helper who chose what to share', () => {
    const SLACK_MEMBER_ID = 'U1H63D8SZ';

    /** Gives the scenario's helper a Slack member ID, as their Settings page would save it. */
    async function holdSlackMemberId(scenario: Scenario): Promise<void> {
      await asPersonInTest(db, scenario.helper.id, (sql) =>
        sql.query(`update network.network_settings set slack_member_id = $2 where person_id = $1`, [
          scenario.helper.id,
          SLACK_MEMBER_ID,
        ]),
      );
    }

    /** Records the asker's "Talk more" on a reply, as the asker. */
    async function tapTalkMore(scenario: Scenario, replyId: string): Promise<void> {
      await asPersonInTest(db, scenario.asker.id, (sql) =>
        sql.query(`update network.replies set talk_more_at = $1 where id = $2`, [NOW, replyId]),
      );
    }

    it('gives the asker neither detail for a reply that shares nothing, even after "Talk more"', async () => {
      const scenario = await buildScenario(db);
      await holdSlackMemberId(scenario);
      const replyId = await sendReply(db, scenario.helper, scenario.withoutNameId, NOW, {
        email: false,
        slack: false,
      });
      await tapTalkMore(scenario, replyId);

      expect(await helperContactSeenBy(scenario, scenario.asker)).toEqual([
        { email: null, slack_member_id: null },
      ]);
      expect(await helperContactSeenBy(scenario, scenario.coFounder)).toEqual([]);
    });

    it('gives the asker only the Slack member ID when that is all the reply shares', async () => {
      const scenario = await buildScenario(db);
      await holdSlackMemberId(scenario);
      const replyId = await sendReply(db, scenario.helper, scenario.withoutNameId, NOW, {
        email: false,
        slack: true,
      });
      await tapTalkMore(scenario, replyId);

      expect(await helperContactSeenBy(scenario, scenario.asker)).toEqual([
        { email: null, slack_member_id: SLACK_MEMBER_ID },
      ]);
    });

    it('gives the asker only the email address when that is all the reply shares', async () => {
      const scenario = await buildScenario(db);
      await holdSlackMemberId(scenario);
      const replyId = await sendReply(db, scenario.helper, scenario.withoutNameId, NOW, {
        email: true,
        slack: false,
      });
      await tapTalkMore(scenario, replyId);

      expect(await helperContactSeenBy(scenario, scenario.asker)).toEqual([
        { email: scenario.helper.email, slack_member_id: null },
      ]);
    });

    it('still opens nothing before "Talk more", whatever the reply shares', async () => {
      const scenario = await buildScenario(db);
      await holdSlackMemberId(scenario);
      await sendReply(db, scenario.helper, scenario.withoutNameId, NOW, {
        email: true,
        slack: true,
      });

      expect(await helperContactSeenBy(scenario, scenario.asker)).toEqual([]);
    });

    it('gives the asker what a call offer shares at once, and nothing it does not share', async () => {
      const sharesSlack = await buildScenario(db);
      const sharesNothing = await buildScenario(db);
      await holdSlackMemberId(sharesSlack);
      await holdSlackMemberId(sharesNothing);
      await sendCallOffer(db, sharesSlack.helper, sharesSlack.withoutNameId, NOW, {
        email: false,
        slack: true,
      });
      await sendCallOffer(db, sharesNothing.helper, sharesNothing.withoutNameId, NOW, {
        email: false,
        slack: false,
      });

      expect(await helperContactSeenBy(sharesSlack, sharesSlack.asker)).toEqual([
        { email: null, slack_member_id: SLACK_MEMBER_ID },
      ]);
      expect(await helperContactSeenBy(sharesNothing, sharesNothing.asker)).toEqual([
        { email: null, slack_member_id: null },
      ]);
    });

    it('does not count what a reply shares until its "Talk more", beside a call offer that shares nothing', async () => {
      const scenario = await buildScenario(db);
      const replyId = await sendReply(db, scenario.helper, scenario.withoutNameId, NOW, {
        email: true,
        slack: false,
      });
      await sendCallOffer(db, scenario.helper, scenario.withoutNameId, NOW, {
        email: false,
        slack: false,
      });

      const beforeTheTap = await helperContactSeenBy(scenario, scenario.asker);
      await tapTalkMore(scenario, replyId);
      const afterTheTap = await helperContactSeenBy(scenario, scenario.asker);

      expect(beforeTheTap).toEqual([{ email: null, slack_member_id: null }]);
      expect(afterTheTap).toEqual([{ email: scenario.helper.email, slack_member_id: null }]);
    });

    it('shares both on a reply sent before the choice existed', async () => {
      const scenario = await buildScenario(db);
      await holdSlackMemberId(scenario);
      const replyId = await sendReply(db, scenario.helper, scenario.withoutNameId);
      await tapTalkMore(scenario, replyId);

      expect(await helperContactSeenBy(scenario, scenario.asker)).toEqual([
        { email: scenario.helper.email, slack_member_id: SLACK_MEMBER_ID },
      ]);
    });

    it('still answers nobody but the asker, whatever was shared', async () => {
      const scenario = await buildScenario(db);
      await sendCallOffer(db, scenario.helper, scenario.withoutNameId, NOW, {
        email: true,
        slack: true,
      });

      for (const person of [
        scenario.coFounder,
        scenario.outsider,
        scenario.coach,
        scenario.staff,
      ]) {
        expect(await helperContactSeenBy(scenario, person)).toEqual([]);
      }
    });
  });

  it('does not let a co-founder make the taps that put the two founders in touch', async () => {
    const scenario = await buildScenario(db);
    const replyId = await sendReply(db, scenario.helper, scenario.withoutNameId);
    const callOfferId = await sendCallOffer(db, scenario.helper, scenario.withoutNameId);

    // The row rule hides both rows from the co-founder's update, so nothing changes.
    await asPersonInTest(db, scenario.coFounder.id, async (sql) => {
      await sql.query(`update network.replies set talk_more_at = $1 where id = $2`, [NOW, replyId]);
      await sql.query(`update network.call_offers set booking_tapped_at = $1 where id = $2`, [
        NOW,
        callOfferId,
      ]);
    });

    expect(await revealedAskerSeenBy(scenario, scenario.helper)).toEqual([]);
    expect(await helperContactSeenBy(scenario, scenario.coFounder)).toEqual([]);
  });

  /*
   * G13, privacy rule 2. A helper must not be able to make the asker's tap themselves. Three
   * things stand in the way, and each is tried here: a person cannot set the tap columns when
   * sending; a reply or an offer cannot be inserted already tapped by anyone; and a tap with
   * no person behind it reveals nothing.
   */
  describe('a helper who tries to find out who posted a without-name blocker', () => {
    it('cannot send a reply that already carries the asker’s "Talk more"', async () => {
      const scenario = await buildScenario(db);

      const refusal = await refusalOf(
        asPersonInTest(db, scenario.helper.id, (sql) =>
          sql.query(
            `insert into network.replies (id, blocker_id, helper_id, sent_at, talk_more_at)
             values ($1, $2, $3, $4, $4)`,
            [randomUUID(), scenario.withoutNameId, scenario.helper.id, NOW],
          ),
        ),
      );

      expect(refusal).toBe(NOT_PERMITTED);
      expect(await revealedAskerSeenBy(scenario, scenario.helper)).toEqual([]);
    });

    it('cannot send a call offer that already carries the asker’s booking tap', async () => {
      const scenario = await buildScenario(db);

      const refusal = await refusalOf(
        asPersonInTest(db, scenario.helper.id, (sql) =>
          sql.query(
            `insert into network.call_offers (id, blocker_id, helper_id, sent_at, booking_tapped_at)
             values ($1, $2, $3, $4, $4)`,
            [randomUUID(), scenario.withoutNameId, scenario.helper.id, NOW],
          ),
        ),
      );

      expect(refusal).toBe(NOT_PERMITTED);
      expect(await revealedAskerSeenBy(scenario, scenario.helper)).toEqual([]);
    });

    it('is told nothing by a tap that no person made, even one the jobs wrote', async () => {
      const scenario = await buildScenario(db);
      const replyId = await sendReply(db, scenario.helper, scenario.withoutNameId);

      await asServiceInTest(db, (sql) =>
        sql.query(`update network.replies set talk_more_at = $1 where id = $2`, [NOW, replyId]),
      );

      expect(await revealedAskerSeenBy(scenario, scenario.helper)).toEqual([]);
    });

    it('gets the same refusal whichever founder they name as the helper', async () => {
      const scenario = await buildScenario(db);
      const { founder: bystanderWithSettings } = await insertCompanyWithFounder(db);
      const { founder: bystanderWithoutSettings } = await insertCompanyWithFounder(db);
      await ensureSettings(db, bystanderWithSettings);
      const candidates = [
        scenario.asker,
        scenario.coFounder,
        bystanderWithSettings,
        bystanderWithoutSettings,
      ];

      const refusals: string[] = [];
      for (const table of ['network.replies', 'network.call_offers']) {
        for (const candidate of candidates) {
          refusals.push(
            await refusalOf(
              asPersonInTest(db, scenario.helper.id, (sql) =>
                sql.query(
                  `insert into ${table} (id, blocker_id, helper_id, sent_at) values ($1, $2, $3, $4)`,
                  [randomUUID(), scenario.withoutNameId, candidate.id, NOW],
                ),
              ),
            ),
          );
        }
      }

      // Had the reason differed, the two founders of the asker's company would stand out.
      expect(new Set(refusals)).toEqual(new Set([NOT_PERMITTED]));
    });

    it('gets that same refusal as a founder who is not on the pilot list', async () => {
      const scenario = await buildScenario(db);

      const sendAs = (namedAsHelper: TestPerson): Promise<string> =>
        refusalOf(
          asPersonInTest(db, scenario.notOnPilot.id, (sql) =>
            sql.query(
              `insert into network.replies (id, blocker_id, helper_id, sent_at)
               values ($1, $2, $3, $4)`,
              [randomUUID(), scenario.withoutNameId, namedAsHelper.id, NOW],
            ),
          ),
        );

      const asThemselves = await sendAs(scenario.notOnPilot);
      const asTheAsker = await sendAs(scenario.asker);

      expect([asThemselves, asTheAsker]).toEqual([NOT_PERMITTED, NOT_PERMITTED]);
    });
  });

  it('shows the contact details as soon as a call is offered, and the asker at the booking tap', async () => {
    const scenario = await buildScenario(db);
    const callOfferId = await sendCallOffer(db, scenario.helper, scenario.withoutNameId);

    const contactBeforeTap = await helperContactSeenBy(scenario, scenario.asker);
    const askerBeforeTap = await revealedAskerSeenBy(scenario, scenario.helper);
    await asPersonInTest(db, scenario.asker.id, (sql) =>
      sql.query(`update network.call_offers set booking_tapped_at = $1 where id = $2`, [
        NOW,
        callOfferId,
      ]),
    );
    const askerAfterTap = await revealedAskerSeenBy(scenario, scenario.helper);

    expect(contactBeforeTap).toHaveLength(1);
    expect(askerBeforeTap).toEqual([]);
    expect(askerAfterTap).toEqual([
      { person_id: scenario.asker.id, company_id: scenario.askerCompany.id },
    ]);
  });

  it('still lets nobody but the helper read the helper’s settings row', async () => {
    const seenByAsker = await countRowsAs(
      db,
      shared.asker,
      'network.network_settings',
      'person_id = $1',
      [shared.helper.id],
    );

    expect(seenByAsker).toBe(0);
  });
});

describe('rows a person reads only for themselves', () => {
  it('network_settings: the person, and nobody else', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    await ensureSettings(db, founder);
    const where = 'person_id = $1';

    const seenByOwner = await countRowsAs(db, founder, 'network.network_settings', where, [
      founder.id,
    ]);
    const seenByFounder = await countRowsAs(
      db,
      shared.outsider,
      'network.network_settings',
      where,
      [founder.id],
    );
    const seenByStaff = await countRowsAs(db, shared.staff, 'network.network_settings', where, [
      founder.id,
    ]);

    expect({ seenByOwner, seenByFounder, seenByStaff }).toEqual({
      seenByOwner: 1,
      seenByFounder: 0,
      seenByStaff: 0,
    });
  });

  it('network_settings: nobody can change another person’s row', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    await ensureSettings(db, founder);

    await asPersonInTest(db, shared.outsider.id, (sql) =>
      sql.query(`update network.network_settings set is_digest_on = false where person_id = $1`, [
        founder.id,
      ]),
    );
    const stillOn = await asServiceInTest(db, (sql) =>
      countRows(sql, 'network.network_settings', 'person_id = $1 and is_digest_on', [founder.id]),
    );

    expect(stillOn).toBe(1);
  });

  it('been_there: the founder, and nobody else', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    await asServiceInTest(db, (sql) =>
      sql.query(
        `insert into network.been_there (person_id, topic_id, source, happened_at)
         values ($1, $2, 'solved', $3)`,
        [founder.id, shared.topicId, NOW],
      ),
    );
    const where = 'person_id = $1';

    const seenByOwner = await countRowsAs(db, founder, 'network.been_there', where, [founder.id]);
    const seenByFounder = await countRowsAs(db, shared.outsider, 'network.been_there', where, [
      founder.id,
    ]);
    const seenByStaff = await countRowsAs(db, shared.staff, 'network.been_there', where, [
      founder.id,
    ]);

    expect({ seenByOwner, seenByFounder, seenByStaff }).toEqual({
      seenByOwner: 1,
      seenByFounder: 0,
      seenByStaff: 0,
    });
  });

  it('asks: the helper who was asked. The asker sees only a count (R15)', async () => {
    const scenario = await buildScenario(db);
    await asServiceInTest(db, (sql) =>
      sql.query(
        `insert into network.asks (blocker_id, helper_id, week, asked_at)
         values ($1, $2, '2026-W47', $3)`,
        [scenario.withoutNameId, scenario.helper.id, NOW],
      ),
    );
    const where = 'blocker_id = $1';
    const params = [scenario.withoutNameId];

    const seenByHelper = await countRowsAs(db, scenario.helper, 'network.asks', where, params);
    const seenByAsker = await countRowsAs(db, scenario.asker, 'network.asks', where, params);
    const seenByOutsider = await countRowsAs(db, scenario.outsider, 'network.asks', where, params);
    const seenByStaff = await countRowsAs(db, scenario.staff, 'network.asks', where, params);
    const countOnBlocker = await asPersonInTest(db, scenario.asker.id, (sql) =>
      sql.query<{ asks_sent_count: number }>(
        `select asks_sent_count from network.blockers where id = $1`,
        params,
      ),
    );

    expect({ seenByHelper, seenByAsker, seenByOutsider, seenByStaff }).toEqual({
      seenByHelper: 1,
      seenByAsker: 0,
      seenByOutsider: 0,
      seenByStaff: 0,
    });
    expect(countOnBlocker).toEqual([{ asks_sent_count: 1 }]);
  });

  it('pilot_list: a founder sees their own row; staff see the list', async () => {
    const seenByFounder = await countRowsAs(db, shared.asker, 'network.pilot_list');
    const seenByStaff = await countRowsAs(db, shared.staff, 'network.pilot_list');
    const seenByCoach = await countRowsAs(db, shared.coach, 'network.pilot_list');

    expect(seenByFounder).toBe(1);
    expect(seenByStaff).toBeGreaterThan(1);
    expect(seenByCoach).toBe(0);
  });
});

describe('outcomes and shared answers', () => {
  let scenario: Scenario;

  beforeAll(async () => {
    scenario = await buildScenario(db);
    await setBlockerStatus(db, scenario.asker, {
      blocker_id: scenario.withoutNameId,
      status: 'solved',
      outcome: { what_helped: 'Asked our champion to book procurement.', share_what_helped: true },
    });
    await setBlockerStatus(db, scenario.asker, {
      blocker_id: scenario.withNameId,
      status: 'solved',
      outcome: { what_helped: 'A line kept private.', share_what_helped: false },
    });
  });

  it('shows the outcome to the blocker’s company and Volta, never to another founder', async () => {
    const where = 'blocker_id = any($1)';
    const params = [blockerIds(scenario)];

    const seenByCoFounder = await countRowsAs(
      db,
      scenario.coFounder,
      'network.outcomes',
      where,
      params,
    );
    const seenByStaff = await countRowsAs(db, scenario.staff, 'network.outcomes', where, params);
    const seenByOutsider = await countRowsAs(
      db,
      scenario.outsider,
      'network.outcomes',
      where,
      params,
    );

    expect({ seenByCoFounder, seenByStaff, seenByOutsider }).toEqual({
      seenByCoFounder: 2,
      seenByStaff: 2,
      seenByOutsider: 0,
    });
  });

  it('publishes a "What helped?" line only when the founder chose to share it (K-1)', async () => {
    const lines = await asPersonInTest(db, scenario.outsider.id, (sql) =>
      sql.query<{ what_helped: string }>(
        `select what_helped from network.shared_answers where topic_id = $1`,
        [scenario.topicId],
      ),
    );

    expect(lines).toEqual([{ what_helped: 'Asked our champion to book procurement.' }]);
  });

  it('says nothing in a shared answer about who wrote it or which blocker it came from', async () => {
    const columns = await db.query<{ column_name: string }>(
      `select column_name::text
       from information_schema.columns
       where table_schema = 'network' and table_name = 'shared_answers'
       order by column_name`,
    );
    const linkedToBlocker = await asServiceInTest(db, (sql) =>
      countRows(sql, 'network.shared_answers', 'outcome_id = any($1)', [blockerIds(scenario)]),
    );

    expect(columns.map((column) => column.column_name)).toEqual([
      'created_at',
      'outcome_id',
      'search',
      'shared_on',
      'topic_id',
      'what_helped',
    ]);
    expect(linkedToBlocker).toBe(0);
  });

  it('leaves a company’s own answers off its cards with "not exists" against network.outcomes (F4)', async () => {
    const answersFilter = `a.topic_id = $1
      and not exists (select 1 from network.outcomes o where o.id = a.outcome_id)`;

    const seenByOwnCompany = await countRowsAs(
      db,
      scenario.coFounder,
      'network.shared_answers a',
      answersFilter,
      [scenario.topicId],
    );
    const seenByOthers = await countRowsAs(
      db,
      scenario.outsider,
      'network.shared_answers a',
      answersFilter,
      [scenario.topicId],
    );

    expect([seenByOwnCompany, seenByOthers]).toEqual([0, 1]);
  });

  it('finds a shared answer by a word in it (F12)', async () => {
    const found = await countRowsAs(
      db,
      scenario.outsider,
      'network.shared_answers',
      `topic_id = $1 and search @@ websearch_to_tsquery('english', $2)`,
      [scenario.topicId, 'procurement champion'],
    );

    expect(found).toBe(1);
  });
});

describe('what only Volta staff read', () => {
  it('sharing_log: staff, not coaches, not founders', async () => {
    const where = 'blocker_id = any($1)';
    const params = [blockerIds(shared)];

    const seenByStaff = await countRowsAs(db, shared.staff, 'network.sharing_log', where, params);
    const seenByCoach = await countRowsAs(db, shared.coach, 'network.sharing_log', where, params);
    const seenByAsker = await countRowsAs(db, shared.asker, 'network.sharing_log', where, params);

    expect({ seenByStaff, seenByCoach, seenByAsker }).toEqual({
      seenByStaff: 3,
      seenByCoach: 0,
      seenByAsker: 0,
    });
  });

  it('flags_sent and job_runs: staff only', async () => {
    await asServiceInTest(db, async (sql) => {
      await sql.query(
        `insert into network.flags_sent (kind, subject_id, sent_at) values ('new_topic', $1, $2)`,
        [`topic-${randomUUID()}`, NOW],
      );
      await sql.query(
        `insert into network.job_runs (job_name, started_at) values ('flag_check', $1)`,
        [NOW],
      );
    });

    const flagsSeenByStaff = await countRowsAs(db, shared.staff, 'network.flags_sent');
    const runsSeenByStaff = await countRowsAs(db, shared.staff, 'network.job_runs');
    const flagsSeenByFounder = await countRowsAs(db, shared.asker, 'network.flags_sent');
    const runsSeenByCoach = await countRowsAs(db, shared.coach, 'network.job_runs');

    expect(flagsSeenByStaff).toBeGreaterThan(0);
    expect(runsSeenByStaff).toBeGreaterThan(0);
    expect([flagsSeenByFounder, runsSeenByCoach]).toEqual([0, 0]);
  });

  it('digests_sent: no signed-in person at all, staff included', async () => {
    const refusal = await refusalOf(countRowsAs(db, shared.staff, 'network.digests_sent'));

    expect(refusal).toBe(NOT_PERMITTED);
  });
});

describe('the Founder directory (F6, F13; Laura 20 Nov, L4)', () => {
  /** Whether `founder` is in the directory, as another founder sees it. */
  async function isListed(founder: TestPerson): Promise<boolean> {
    const found = await countRowsAs(
      db,
      shared.outsider,
      'network.directory_entries',
      'person_id = $1',
      [founder.id],
    );
    return found === 1;
  }

  /** Sets the founder's own directory choice, the way Settings does. */
  async function chooseDirectory(founder: TestPerson, choice: string): Promise<void> {
    await ensureSettings(db, founder);
    await asPersonInTest(db, founder.id, (sql) =>
      sql.query(`update network.network_settings set directory_choice = $2 where person_id = $1`, [
        founder.id,
        choice,
      ]),
    );
  }

  it('lists a founder on Volta’s consent list from the start, with no settings row at all', async () => {
    const { company, founder } = await insertCompanyWithFounder(db);
    await insertDirectoryConsent(db, founder, true);

    const entries = await asPersonInTest(db, shared.outsider.id, (sql) =>
      sql.query(`select * from network.directory_entries where person_id = $1`, [founder.id]),
    );

    // The company has no directory profile in the OS, so nothing of its card is given
    // (Preksha, 30 Nov; 0016_directory_profiles.sql): what it does is not shown.
    expect(entries).toEqual([
      {
        person_id: founder.id,
        full_name: founder.fullName,
        company_id: company.id,
        company_name: company.name,
        company_description: null,
        company_logo_url: null,
        company_website_url: null,
        photo_url: null,
      },
    ]);
  });

  it('still lists them once they have a settings row but made no choice', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    await insertDirectoryConsent(db, founder, true);
    await ensureSettings(db, founder);

    expect(await isListed(founder)).toBe(true);
  });

  it('lets a founder on the list switch themselves off, and on again', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    await insertDirectoryConsent(db, founder, true);

    await chooseDirectory(founder, 'hidden');
    const afterSwitchingOff = await isListed(founder);
    await chooseDirectory(founder, 'listed');
    const afterSwitchingOn = await isListed(founder);

    expect({ afterSwitchingOff, afterSwitchingOn }).toEqual({
      afterSwitchingOff: false,
      afterSwitchingOn: true,
    });
  });

  it.each([
    ['said no on the form', false],
    ['never answered the form', null],
  ] as const)('hides a founder who %s, until they switch themselves on', async (_what, answer) => {
    const { founder } = await insertCompanyWithFounder(db);
    if (answer !== null) await insertDirectoryConsent(db, founder, answer);
    await ensureSettings(db, founder);

    const before = await isListed(founder);
    await chooseDirectory(founder, 'listed');
    const afterSwitchingOn = await isListed(founder);
    await chooseDirectory(founder, 'hidden');
    const afterSwitchingOff = await isListed(founder);

    expect({ before, afterSwitchingOn, afterSwitchingOff }).toEqual({
      before: false,
      afterSwitchingOn: true,
      afterSwitchingOff: false,
    });
  });

  it('goes back to the consent list when a choice is set back to none', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    await insertDirectoryConsent(db, founder, true);
    await chooseDirectory(founder, 'hidden');

    await chooseDirectory(founder, 'none');

    expect(await isListed(founder)).toBe(true);
  });

  it('takes no fourth state for the choice', async () => {
    const { founder } = await insertCompanyWithFounder(db);

    const refusal = await refusalOf(chooseDirectory(founder, 'on'));

    expect(refusal).toBe('network_settings_directory_choice_is_known');
  });

  it('never lists a founder who is not on the pilot list, consent or not (I3)', async () => {
    const founder = await insertPerson(db, 'founder', await insertCompany(db), {
      onPilotList: false,
    });
    await insertDirectoryConsent(db, founder, true);

    expect(await isListed(founder)).toBe(false);
  });

  it('shows the directory to nobody without the network', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    await insertDirectoryConsent(db, founder, true);

    const seen = await countRowsAs(db, shared.notOnPilot, 'network.directory_entries');

    expect(seen).toBe(0);
  });

  describe('the consent list itself (connection C11)', () => {
    it('shows a founder their own answer and nobody else’s; staff see the list', async () => {
      const { founder } = await insertCompanyWithFounder(db);
      await insertDirectoryConsent(db, founder, true);
      const where = 'person_id = $1';
      const seenBy = (person: TestPerson): Promise<number> =>
        countRowsAs(db, person, 'network.directory_consents', where, [founder.id]);

      expect({
        own: await seenBy(founder),
        otherFounder: await seenBy(shared.outsider),
        coach: await seenBy(shared.coach),
        staff: await seenBy(shared.staff),
      }).toEqual({ own: 1, otherFounder: 0, coach: 0, staff: 1 });
    });

    it('holds no row for a founder who said no', async () => {
      const { founder } = await insertCompanyWithFounder(db);
      await insertDirectoryConsent(db, founder, false);

      const rows = await countRows(db, 'network.directory_consents', 'person_id = $1', [
        founder.id,
      ]);

      expect(rows).toBe(0);
    });

    it('cannot be written by a founder: the answer is Volta’s to record', async () => {
      const { founder } = await insertCompanyWithFounder(db);

      const refusal = await refusalOf(
        asPersonInTest(db, founder.id, (sql) =>
          sql.query(`insert into os.directory_consents (person_id, said_yes) values ($1, true)`, [
            founder.id,
          ]),
        ),
      );

      expect(refusal).toBe(NOT_PERMITTED);
    });
  });
});

describe('the stand-in OS (O12 assumed "yes")', () => {
  it('lets a signed-in person read names, but never another person’s email address', async () => {
    const names = await countRowsAs(
      db,
      shared.outsider,
      'network.company_people',
      'person_id = $1',
      [shared.asker.id],
    );
    const refusal = await refusalOf(
      asPersonInTest(db, shared.outsider.id, (sql) =>
        sql.query(`select email from os.people where id = $1`, [shared.asker.id]),
      ),
    );
    const ownPerson = await asPersonInTest(db, shared.outsider.id, (sql) =>
      sql.query<{ person_id: string; email: string }>(
        `select person_id, email from network.current_person`,
      ),
    );

    expect(names).toBe(1);
    expect(refusal).toBe(NOT_PERMITTED);
    expect(ownPerson).toEqual([{ person_id: shared.outsider.id, email: shared.outsider.email }]);
  });
});
