/**
 * "Next" (the preview, which saves nothing) and the add-a-blocker page's final Submit
 * (spec 08 S1, S4, S6, S8, S9, S13; spec 02 A5.5, A5.6; spec 01 B-1; ASSUMPTIONS B9, B10).
 *
 * The tidy step is replaced by plain data of its contract's types: these tests are about what
 * the blockers feature does with a tidy result, not about the tidy step.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { getAddBlockerPage, postBlocker, previewBlockers } from '@/features/blockers/service';
import { readNewTopicOffer, tidyBlockers } from '@/features/tidy';
import type { LogFields } from '@/lib/logger';
import { ok } from '@/lib/result';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import {
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  postBlocker as postBlockerDirectly,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

import {
  cardInput,
  cardWithoutChoice,
  countRows,
  oneBlocker,
  readStoredBlockers,
  twoProblems,
} from './blockers-fixtures';

vi.mock('@/features/tidy', () => ({ tidyBlockers: vi.fn(), readNewTopicOffer: vi.fn() }));
vi.mock('@/features/help', () => ({
  summariseHelpOnBlockers: vi.fn(() => Promise.resolve([])),
  listMyDidYouTalkQuestions: vi.fn(() => Promise.resolve([])),
}));
vi.mock('@/features/board', () => ({
  listBestAnswersForTopics: vi.fn(() => Promise.resolve([])),
  countBeenThereBlockers: vi.fn(() => Promise.resolve(0)),
}));

const TYPED = 'Acme Robotics has had our bid for five months. How do we close it?';

describe('the preview and the add-a-blocker save', () => {
  let ctx: TestContext;

  async function newCompany(): Promise<{ company: TestCompany; founder: TestPerson }> {
    const company = await insertCompany(ctx);
    return { company, founder: await insertFounder(ctx, company) };
  }

  async function postOpenBlockers(founder: TestPerson, count: number): Promise<string[]> {
    const ids: string[] = [];
    for (let posted = 0; posted < count; posted += 1) {
      ids.push((await postBlockerDirectly(ctx, founder)).blockerId);
    }
    return ids;
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    await insertStartingTopics(ctx);
  });

  beforeEach(() => {
    vi.mocked(tidyBlockers).mockReset();
    vi.mocked(readNewTopicOffer).mockReset();
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('previewBlockers', () => {
    it('gives one card per box and saves nothing: no row and no log line', async () => {
      const { founder } = await newCompany();
      const logged: { event: string; fields: LogFields | undefined }[] = [];
      const record = (event: string, fields?: LogFields): void => {
        logged.push({ event, fields });
      };
      const person = await personContext(
        { ...ctx, logger: { info: record, warn: record, error: record } },
        founder.id,
      );
      vi.mocked(tidyBlockers).mockResolvedValue([oneBlocker(), oneBlocker()]);
      const before = await countRows(ctx);

      const result = await previewBlockers(person, {
        boxes: [
          { boxId: 'box-1', text: `  ${TYPED}  ` },
          { boxId: 'box-2', text: 'We cannot find a second engineer.' },
        ],
        closingBlockerIds: [],
      });

      expect(result).toMatchObject({
        ok: true,
        value: {
          cards: [
            { boxId: 'box-1', source: 'ai', split: null },
            { boxId: 'box-2', source: 'ai', split: null },
          ],
          notABlockerBoxIds: [],
          slotsForNewBlockers: 4,
        },
      });
      // One call for all boxes, with the text trimmed (B8) and in the order of the form.
      expect(tidyBlockers).toHaveBeenCalledExactlyOnceWith(person, {
        texts: [TYPED, 'We cannot find a second engineer.'],
      });
      expect(await countRows(ctx)).toEqual(before);
      expect(logged).toEqual([]);
    });

    it('returns the list behind "Change", with "Something else" last', async () => {
      const { founder } = await newCompany();
      vi.mocked(tidyBlockers).mockResolvedValue([oneBlocker()]);

      const result = await previewBlockers(await personContext(ctx, founder.id), {
        boxes: [{ boxId: 'box-1', text: TYPED }],
        closingBlockerIds: [],
      });

      if (!result.ok) throw new Error('The preview was refused.');
      expect(result.value.topicGroups.map((group) => group.broadName)).toEqual([
        'Sales',
        'Talent and team',
        'Funding and fundraising',
        'Something else',
      ]);
    });

    it('gives no card for a box that is not a blocker', async () => {
      const { founder } = await newCompany();
      vi.mocked(tidyBlockers).mockResolvedValue([
        { kind: 'not_a_blocker', source: 'ai' },
        oneBlocker(),
      ]);

      const result = await previewBlockers(await personContext(ctx, founder.id), {
        boxes: [
          { boxId: 'box-1', text: 'Nothing this month.' },
          { boxId: 'box-2', text: TYPED },
        ],
        closingBlockerIds: [],
      });

      expect(result).toMatchObject({
        ok: true,
        value: { cards: [{ boxId: 'box-2' }], notABlockerBoxIds: ['box-1'] },
      });
    });

    it('refuses more boxes than free slots before the text goes to the tidy step', async () => {
      const { founder } = await newCompany();
      await postOpenBlockers(founder, 3);

      const result = await previewBlockers(await personContext(ctx, founder.id), {
        boxes: [
          { boxId: 'box-1', text: TYPED },
          { boxId: 'box-2', text: 'A second new blocker.' },
        ],
        closingBlockerIds: [],
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'blocker_cap_reached' },
      });
      expect(tidyBlockers).not.toHaveBeenCalled();
    });

    it('counts a blocker being closed on the same form as a free slot, but only the company’s own', async () => {
      const other = await newCompany();
      const [theirs] = await postOpenBlockers(other.founder, 1);
      const { founder } = await newCompany();
      const [mine] = await postOpenBlockers(founder, 4);
      if (mine === undefined || theirs === undefined) throw new Error('No blocker was posted.');
      vi.mocked(tidyBlockers).mockResolvedValue([oneBlocker()]);
      const person = await personContext(ctx, founder.id);
      const boxes = [{ boxId: 'box-1', text: TYPED }];

      const closingMine = await previewBlockers(person, { boxes, closingBlockerIds: [mine] });
      const closingTheirs = await previewBlockers(person, { boxes, closingBlockerIds: [theirs] });

      expect(closingMine).toMatchObject({ ok: true, value: { slotsForNewBlockers: 1 } });
      expect(closingTheirs).toMatchObject({ ok: false, error: { reason: 'blocker_cap_reached' } });
    });

    it('offers a split when a slot is left for the second card', async () => {
      const { founder } = await newCompany();
      await postOpenBlockers(founder, 2);
      vi.mocked(tidyBlockers).mockResolvedValue([twoProblems()]);

      const result = await previewBlockers(await personContext(ctx, founder.id), {
        boxes: [{ boxId: 'box-1', text: TYPED }],
        closingBlockerIds: [],
      });

      expect(result).toMatchObject({
        ok: true,
        value: {
          cards: [{ split: [{ headline: 'First problem' }, { headline: 'Second problem' }] }],
        },
      });
    });

    it('keeps a box as one blocker when the split would pass the cap of 4', async () => {
      const { founder } = await newCompany();
      await postOpenBlockers(founder, 3);
      vi.mocked(tidyBlockers).mockResolvedValue([twoProblems()]);

      const result = await previewBlockers(await personContext(ctx, founder.id), {
        boxes: [{ boxId: 'box-1', text: TYPED }],
        closingBlockerIds: [],
      });

      expect(result).toMatchObject({
        ok: true,
        value: { cards: [{ boxId: 'box-1', split: null }], slotsForNewBlockers: 1 },
      });
    });

    it('refuses an empty box, a box that is too long and a fifth box, without calling the tidy step', async () => {
      const { founder } = await newCompany();
      const person = await personContext(ctx, founder.id);
      const box = (boxId: string, text: string) => ({ boxId, text });

      const empty = await previewBlockers(person, {
        boxes: [box('box-1', '   ')],
        closingBlockerIds: [],
      });
      const tooLong = await previewBlockers(person, {
        boxes: [box('box-1', 'x'.repeat(2001))],
        closingBlockerIds: [],
      });
      const five = await previewBlockers(person, {
        boxes: ['1', '2', '3', '4', '5'].map((serial) => box(`box-${serial}`, TYPED)),
        closingBlockerIds: [],
      });

      for (const result of [empty, tooLong, five]) {
        expect(result).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      }
      expect(tidyBlockers).not.toHaveBeenCalled();
    });
  });

  describe('getAddBlockerPage', () => {
    it('says how many more blockers the company can post', async () => {
      const { company, founder } = await newCompany();
      const coFounder = await insertFounder(ctx, company);
      await postOpenBlockers(founder, 3);

      const view = await getAddBlockerPage(await personContext(ctx, coFounder.id));

      expect(view).toEqual({ slots: { openCount: 3, maxOpen: 4, remaining: 1 } });
    });
  });

  describe('postBlocker', () => {
    it('posts every finished card with no update attached', async () => {
      const { company, founder } = await newCompany();
      const cards = [cardInput(), cardInput({ sharingChoice: 'volta_only' })];

      const result = await postBlocker(await personContext(ctx, founder.id), { blockers: cards });

      expect(result).toMatchObject({
        ok: true,
        value: [
          { blockerId: cards[0]?.id, wasNew: true, topic: { id: 'b2b-enterprise' } },
          { blockerId: cards[1]?.id, wasNew: true },
        ],
      });
      const stored = await readStoredBlockers(ctx, company.id);
      expect(stored).toHaveLength(2);
      expect(stored.every((blocker) => blocker.updateMonth === null)).toBe(true);
      expect(stored.every((blocker) => blocker.status === 'open')).toBe(true);
    });

    it('saves no card at all when one of them is refused', async () => {
      const other = await newCompany();
      const [taken] = await postOpenBlockers(other.founder, 1);
      const { founder } = await newCompany();
      vi.mocked(readNewTopicOffer).mockResolvedValue(
        ok({ broadName: 'Operations', specificName: 'Shipping insurance', example: null }),
      );
      const before = await countRows(ctx);

      // The first card and its new topic are written; the second card's id is another
      // company's, which the database refuses. The first must go with it.
      const result = await postBlocker(await personContext(ctx, founder.id), {
        blockers: [
          cardInput({ topic: { kind: 'offered_new', offerToken: 'signed-offer' } }),
          cardInput({ id: taken }),
        ],
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'invalid_input', reason: 'blocker_id_taken' },
      });
      expect(await countRows(ctx)).toEqual(before);
    });

    it('makes no copy when Submit is pressed a second time', async () => {
      const { company, founder } = await newCompany();
      await postOpenBlockers(founder, 2);
      const person = await personContext(ctx, founder.id);
      const input = { blockers: [cardInput(), cardInput()] };

      await postBlocker(person, input);
      const afterFirst = await countRows(ctx);
      const second = await postBlocker(person, input);

      // The company is at the cap after the first press; the repeat is still not refused.
      expect(second).toMatchObject({ ok: true, value: [{ wasNew: false }, { wasNew: false }] });
      expect(await countRows(ctx)).toEqual(afterFirst);
      expect(await readStoredBlockers(ctx, company.id)).toHaveLength(4);
    });

    it('refuses a fifth open blocker and saves nothing', async () => {
      const { founder } = await newCompany();
      await postOpenBlockers(founder, 3);
      const before = await countRows(ctx);

      const result = await postBlocker(await personContext(ctx, founder.id), {
        blockers: [cardInput(), cardInput()],
      });

      expect(result).toMatchObject({
        ok: false,
        error: { code: 'conflict', reason: 'blocker_cap_reached' },
      });
      expect(await countRows(ctx)).toEqual(before);
    });

    it('refuses no cards, a card without a choice and staff', async () => {
      const { founder } = await newCompany();
      const person = await personContext(ctx, founder.id);
      const staff = await personContext(ctx, (await insertStaff(ctx)).id);
      const before = await countRows(ctx);

      const none = await postBlocker(person, { blockers: [] });
      const noChoice = await postBlocker(person, { blockers: [cardWithoutChoice()] });
      const asStaff = await postBlocker(staff, { blockers: [cardInput()] });

      expect(none).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(noChoice).toMatchObject({ ok: false, error: { code: 'invalid_input' } });
      expect(asStaff).toMatchObject({
        ok: false,
        error: { code: 'not_allowed', reason: 'founders_only' },
      });
      expect(await countRows(ctx)).toEqual(before);
    });
  });
});
