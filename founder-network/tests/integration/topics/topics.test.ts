/**
 * The topics feature against a real (in-memory) database: what each founder can read of the one
 * shared list, the order it comes in, and that the server compares names the way the database
 * does (D1 to D7).
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  collapseSpaces,
  findTopicById,
  findTopicsByIds,
  isSomethingElse,
  listActiveTopics,
  listAllTopicsForJob,
  listTopicsGroupedByBroad,
  normaliseTopicName,
} from '@/features/topics';
import { listAddedTopic } from '@/features/staff';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import {
  insertCoach,
  insertCompanyWithFounder,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  insertTopic,
  mergeTopic,
  postBlocker,
  renameTopic,
  TEST_TOPICS,
  type TestPerson,
} from '../../support/factories';

describe('the topic list', () => {
  let ctx: TestContext;
  let founder: TestPerson;
  let founderOffThePilot: TestPerson;
  let coach: TestPerson;

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
    const { company, founder: firstFounder } = await insertCompanyWithFounder(ctx);
    founder = firstFounder;
    founderOffThePilot = await insertFounder(ctx, company, { onPilotList: false });
    coach = await insertCoach(ctx);
    await insertTopic(ctx, {
      id: 'retired-topic',
      broadName: 'Sales',
      specificName: 'A topic no longer offered',
      isActive: false,
      origin: 'starting_list',
    });
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  it('lists the active topics in the fixed order of the list, "Something else" included', async () => {
    const topics = await listActiveTopics(await personContext(ctx, founder.id));

    expect(topics.map((topic) => topic.id)).toEqual([
      'first-customer',
      'b2b-enterprise',
      'hiring',
      'grants',
      'cashflow',
      'other',
    ]);
  });

  it('gives each topic as words and a day, never an instant', async () => {
    const [first] = await listActiveTopics(await personContext(ctx, founder.id));

    expect(first).toEqual({
      id: 'first-customer',
      broadName: 'Sales',
      specificName: 'First paying customer',
      example: 'Getting someone to pay you for the first time',
      isActive: true,
      isCatchAll: false,
      isListed: true,
      origin: 'starting_list',
      addedOn: '2026-09-01',
    });
  });

  it('leaves a hidden topic out of the list a founder picks from', async () => {
    const topics = await listActiveTopics(await personContext(ctx, founder.id));

    expect(topics.map((topic) => topic.id)).not.toContain('retired-topic');
  });

  it('groups the list under its broad topics with "Something else" last', async () => {
    const groups = await listTopicsGroupedByBroad(await personContext(ctx, founder.id));

    expect(groups.map((group) => group.broadName)).toEqual([
      'Sales',
      'Talent and team',
      'Funding and fundraising',
      'Something else',
    ]);
    expect(groups.map((group) => group.topics.map((topic) => topic.id))).toEqual([
      ['first-customer', 'b2b-enterprise'],
      ['hiring'],
      ['grants', 'cashflow'],
      ['other'],
    ]);
    expect(groups.at(-1)?.isCatchAll).toBe(true);
  });

  it('finds a topic by id, hidden or not, and knows "Something else"', async () => {
    const personCtx = await personContext(ctx, founder.id);

    const somethingElse = await findTopicById(personCtx, TEST_TOPICS.somethingElse.id);
    const retired = await findTopicById(personCtx, 'retired-topic');
    const hiring = await findTopicById(personCtx, TEST_TOPICS.hiring.id);

    expect(somethingElse !== null && isSomethingElse(somethingElse)).toBe(true);
    expect(retired?.isActive).toBe(false);
    expect(hiring !== null && isSomethingElse(hiring)).toBe(false);
  });

  it.each(['no-such-topic', 'Not A Slug', '', "x'; drop table network.topics; --"])(
    'finds nothing for the id %j',
    async (topicId) => {
      expect(await findTopicById(await personContext(ctx, founder.id), topicId)).toBeNull();
    },
  );

  it('finds several topics in one go, in list order, skipping ids that are not on the list', async () => {
    const topics = await findTopicsByIds(await personContext(ctx, founder.id), [
      'cashflow',
      'no-such-topic',
      'Not A Slug',
      'first-customer',
    ]);

    expect(topics.map((topic) => topic.id)).toEqual(['first-customer', 'cashflow']);
  });

  it('shows the list to a coach', async () => {
    const topics = await listActiveTopics(await personContext(ctx, coach.id));

    expect(topics).toHaveLength(6);
  });

  it('shows nothing to a founder who is not on the pilot list', async () => {
    const personCtx = await personContext(ctx, founderOffThePilot.id);

    expect(await listActiveTopics(personCtx)).toEqual([]);
    expect(await listTopicsGroupedByBroad(personCtx)).toEqual([]);
    expect(await findTopicById(personCtx, TEST_TOPICS.hiring.id)).toBeNull();
  });

  it('gives a job every topic, hidden ones included', async () => {
    const topics = await listAllTopicsForJob(ctx);

    expect(topics.map((topic) => topic.id)).toContain('retired-topic');
    expect(topics.filter((topic) => topic.isActive)).toHaveLength(6);
  });
});

describe('a topic added with a blocker', () => {
  let ctx: TestContext;
  let founder: TestPerson;
  let staff: TestPerson;

  /** Volta staff add a waiting topic to Laura's main list (30 Nov). */
  async function addToMainList(topicId: string): Promise<void> {
    const listed = await listAddedTopic(await personContext(ctx, staff.id), { topicId });
    expect(listed).toMatchObject({ ok: true, value: { wasListed: true } });
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
    founder = (await insertCompanyWithFounder(ctx)).founder;
    staff = await insertStaff(ctx);
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  it('waits off the main list, then joins its broad topic once staff add it, before "Something else"', async () => {
    const posted = await postBlocker(ctx, founder, {
      newTopic: { broadName: ' sales ', specificName: 'Selling  through partners' },
      sharingChoice: 'volta_only',
    });
    const person = await personContext(ctx, founder.id);

    const waiting = await listTopicsGroupedByBroad(person);
    expect(
      waiting.find((group) => group.broadName === 'Sales')?.topics.map((topic) => topic.id),
    ).toEqual(['first-customer', 'b2b-enterprise']);
    expect(await findTopicById(person, posted.topicId)).toMatchObject({ isListed: false });

    await addToMainList(posted.topicId);
    const groups = await listTopicsGroupedByBroad(person);
    const sales = groups.find((group) => group.broadName === 'Sales');
    const added = sales?.topics.at(-1);

    expect(posted.topicWasAdded).toBe(true);
    expect(sales?.topics.map((topic) => topic.id)).toEqual([
      'first-customer',
      'b2b-enterprise',
      posted.topicId,
    ]);
    expect(added).toMatchObject({
      specificName: 'Selling through partners',
      broadName: 'Sales',
      origin: 'added',
      isListed: true,
      addedOn: '2026-11-20',
    });
    expect(groups.at(-1)?.broadName).toBe('Something else');
  });

  it('starts a new broad topic after every starting one, still before "Something else", once staff add it', async () => {
    const posted = await postBlocker(ctx, founder, {
      newTopic: { broadName: 'Legal and IP', specificName: 'Protecting IP' },
      sharingChoice: 'volta_only',
    });
    await addToMainList(posted.topicId);

    const groups = await listTopicsGroupedByBroad(await personContext(ctx, founder.id));

    expect(groups.map((group) => group.broadName)).toEqual([
      'Sales',
      'Talent and team',
      'Funding and fundraising',
      'Legal and IP',
      'Something else',
    ]);
  });
});

describe('a topic Volta staff renamed or merged (D5, D6; Laura 20 Nov, L5)', () => {
  let ctx: TestContext;
  let founder: TestPerson;
  let staff: TestPerson;

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
    founder = (await insertCompanyWithFounder(ctx)).founder;
    staff = await insertStaff(ctx);
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  it('shows a renamed topic under its new names, with the same id', async () => {
    const posted = await postBlocker(ctx, founder, {
      newTopic: { broadName: 'Sales', specificName: 'Selling through partners' },
      sharingChoice: 'volta_only',
    });

    const changed = await renameTopic(ctx, staff, posted.topicId, {
      broadName: 'Talent and team',
      specificName: 'Channel partners',
    });
    const topic = await findTopicById(await personContext(ctx, founder.id), posted.topicId);

    expect(changed).toBe(true);
    expect(topic).toMatchObject({
      id: posted.topicId,
      broadName: 'Talent and team',
      specificName: 'Channel partners',
      origin: 'added',
      isActive: true,
    });
  });

  it('takes a merged topic out of the list a founder picks from, and keeps it findable as inactive', async () => {
    const posted = await postBlocker(ctx, founder, {
      newTopic: { broadName: 'Funding and fundraising', specificName: 'SR&ED claims' },
      sharingChoice: 'volta_only',
    });

    const merged = await mergeTopic(ctx, staff, posted.topicId, TEST_TOPICS.grants.id);
    const person = await personContext(ctx, founder.id);
    const pickable = await listActiveTopics(person);
    const stillOnRecord = await findTopicById(person, posted.topicId);

    expect(merged).toMatchObject({ wasMerged: true, blockersMoved: 1 });
    expect(pickable.map((topic) => topic.id)).not.toContain(posted.topicId);
    expect(stillOnRecord).toMatchObject({ id: posted.topicId, isActive: false });
  });

  it('tells a founder nothing about who merged a topic or which blocker it came from (D4)', async () => {
    const person = await personContext(ctx, founder.id);

    const topics = await listAllTopicsForJob(ctx);
    const visibleKeys = new Set(
      (
        await findTopicsByIds(
          person,
          topics.map((topic) => topic.id),
        )
      ).flatMap((topic) => Object.keys(topic)),
    );

    expect([...visibleKeys].sort()).toEqual([
      'addedOn',
      'broadName',
      'example',
      'id',
      'isActive',
      'isCatchAll',
      'isListed',
      'origin',
      'specificName',
    ]);
  });
});

describe('comparing topic names', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  const NAMES = [
    'First paying customer',
    '  First  paying   CUSTOMER ',
    'HR,\tpayroll\nand benefits',
    '\tLeading tab',
    'Trailing line break\n',
    'B2B and enterprise sales',
    'Pricing: plans & tiers (2026)',
    'Café and Élan',
    '',
    '   ',
  ];

  it.each(NAMES)('normalises %j exactly as the database does', async (name) => {
    const rows = await ctx.db.query<{ normalised: string; collapsed: string }>(
      `select network.normalise_topic_name($1) as normalised,
              network.collapse_spaces($1) as collapsed`,
      [name],
    );

    expect(normaliseTopicName(name)).toBe(rows[0]?.normalised);
    expect(collapseSpaces(name)).toBe(rows[0]?.collapsed);
  });

  it('treats names that differ only in capitals and spacing as the same', () => {
    expect(normaliseTopicName(' First  paying CUSTOMER')).toBe(
      normaliseTopicName('first paying customer'),
    );
  });
});
