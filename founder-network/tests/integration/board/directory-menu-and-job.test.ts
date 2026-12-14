/**
 * The Founder directory, the menu item and the read the weekly email uses, against a real
 * (in-memory) database (F5, F6, F13; C4; spec 01 P-10; spec 07 A3.7; spec 08 H6; ASSUMPTIONS F2,
 * I3; Laura 20 Nov, L4; privacy rules 1 and 2).
 *
 * The directory starts from Volta's consent list (connection C11). The people of this file cover
 * each case: on the list with no choice of their own (shown), not on it and switched on (shown),
 * no answer on the form, a "no" on the form, on the list and switched off, and off the pilot
 * list (none of those four shown). No company here chose to show anything on its card: the
 * card's details (Preksha, 30 Nov) are tested in `./directory-profiles.test.ts`.
 */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  findSharedBlockersForJob,
  getFounderDirectory,
  getNetworkMenuItem,
  type DirectoryEntry,
} from '@/features/board';

import { createTestContext, personContext, type TestContext } from '../../support/context';
import {
  closeBlocker,
  insertBeenThereHistory,
  insertCoach,
  insertCompany,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  postBlocker,
  TEST_TOPICS,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

import {
  blockerIdEnding,
  daysAgo,
  setDirectoryChoice,
  storeListedChoiceAsService,
} from './board-fixtures';

const NAMED_OPEN = blockerIdEnding(1);
const UNNAMED_OPEN = blockerIdEnding(2);
const NAMED_CLOSED = blockerIdEnding(3);
const VOLTA_ONLY = blockerIdEnding(4);
const UNKNOWN_BLOCKER = blockerIdEnding(99);

const ORIGINAL_TEXT_MARK = 'ORIGINAL-TEXT';

const BRIGHTWATER_DESCRIPTION = 'Forecasts water demand for small utilities';
const LUMEN_DESCRIPTION = 'Schedules home-care visits';
const KELPLINE_DESCRIPTION = 'Maps kelp beds for seaweed farmers';

/** Every founder's name in the directory, company by company. */
function founderNamesOf(entries: readonly DirectoryEntry[]): string[] {
  return entries.flatMap((entry) => entry.founders.map((founder) => founder.fullName));
}

describe('the directory, the menu item and the weekly email’s read', () => {
  let ctx: TestContext;
  let offCtx: TestContext;
  let brightwater: TestCompany;
  let priya: TestPerson;
  let lucas: TestPerson;
  let lumen: TestCompany;
  let mei: TestPerson;
  let sam: TestPerson;
  let noor: TestPerson;
  let quinn: TestPerson;
  let founderOffThePilot: TestPerson;
  let staff: TestPerson;
  let coach: TestPerson;

  beforeAll(async () => {
    ctx = await createTestContext();
    offCtx = await createTestContext({ db: ctx.db, isNetworkEnabled: false });
    await insertStartingTopics(ctx);

    brightwater = await insertCompany(ctx, {
      name: 'Brightwater AI',
      description: BRIGHTWATER_DESCRIPTION,
    });
    // On Volta's consent list, and never used the switch: shown.
    priya = await insertFounder(ctx, brightwater, {
      fullName: 'Priya Raman',
      saidYesToDirectory: true,
    });
    // Her co-founder gave no answer on the form: not shown.
    lucas = await insertFounder(ctx, brightwater, { fullName: 'Lucas Brandt' });
    lumen = await insertCompany(ctx, { name: 'Lumen Health', description: LUMEN_DESCRIPTION });
    // Not on the consent list, switched herself on in Settings: shown.
    mei = await insertFounder(ctx, lumen, { fullName: 'Mei Tanaka' });
    await setDirectoryChoice(ctx, mei, 'listed');
    // Said no on the form: not shown.
    sam = await insertFounder(ctx, await insertCompany(ctx, { name: 'Tidewrack Labs' }), {
      fullName: 'Sam Oduya',
      saidYesToDirectory: false,
    });
    // On the consent list, switched herself off in Settings: not shown.
    noor = await insertFounder(
      ctx,
      await insertCompany(ctx, { name: 'Kelpline Systems', description: KELPLINE_DESCRIPTION }),
      { fullName: 'Noor Haddad', saidYesToDirectory: true },
    );
    await setDirectoryChoice(ctx, noor, 'hidden');
    // On the consent list, of a company whose description in the OS is blank: shown.
    quinn = await insertFounder(
      ctx,
      await insertCompany(ctx, { name: 'Quayside Robotics', description: '  ' }),
      { fullName: 'Quinn Arsenault', saidYesToDirectory: true },
    );
    // Off the pilot list, though on the consent list AND stored as switched on: never shown.
    founderOffThePilot = await insertFounder(
      ctx,
      await insertCompany(ctx, { name: 'Saltmarsh Analytics' }),
      { fullName: 'Ines Okafor', onPilotList: false, saidYesToDirectory: true },
    );
    await storeListedChoiceAsService(ctx, founderOffThePilot);
    staff = await insertStaff(ctx);
    coach = await insertCoach(ctx);

    await postBlocker(ctx, mei, {
      id: NAMED_OPEN,
      topicId: TEST_TOPICS.hiring.id,
      sharingChoice: 'with_name',
      headline: 'First engineering hire keeps falling through',
      originalText: `${ORIGINAL_TEXT_MARK} our first hire fell through twice`,
    });
    await postBlocker(ctx, sam, {
      id: UNNAMED_OPEN,
      topicId: TEST_TOPICS.grants.id,
      sharingChoice: 'without_name',
      headline: 'Grant decision is three months late',
      wouldHelp: null,
      originalText: `${ORIGINAL_TEXT_MARK} Tidewrack Labs is waiting on a grant`,
    });
    await postBlocker(ctx, mei, {
      id: NAMED_CLOSED,
      topicId: TEST_TOPICS.firstCustomer.id,
      sharingChoice: 'with_name',
      headline: 'Nobody will pay for the pilot',
      at: daysAgo(ctx, 9),
    });
    await closeBlocker(ctx, mei, NAMED_CLOSED, { at: daysAgo(ctx, 2) });
    await postBlocker(ctx, sam, {
      id: VOLTA_ONLY,
      topicId: TEST_TOPICS.cashflow.id,
      sharingChoice: 'volta_only',
      headline: 'Two months of runway left',
    });
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  describe('getFounderDirectory', () => {
    it('lists the company of a founder on Volta’s consent list and of one who switched themselves on, with those founders', async () => {
      const entries = await getFounderDirectory(await personContext(ctx, sam.id));

      expect(entries).toEqual([
        {
          companyName: 'Brightwater AI',
          companyDescription: null,
          logoUrl: null,
          websiteUrl: null,
          founders: [{ fullName: 'Priya Raman', photoUrl: null }],
        },
        {
          companyName: 'Lumen Health',
          companyDescription: null,
          logoUrl: null,
          websiteUrl: null,
          founders: [{ fullName: 'Mei Tanaka', photoUrl: null }],
        },
        {
          companyName: 'Quayside Robotics',
          companyDescription: null,
          logoUrl: null,
          websiteUrl: null,
          founders: [{ fullName: 'Quinn Arsenault', photoUrl: null }],
        },
      ]);
    });

    it('returns nothing of what a company does while the company has not chosen to show it', async () => {
      const entries = await getFounderDirectory(await personContext(ctx, sam.id));
      const everything = JSON.stringify(entries);

      for (const entry of entries) expect(entry.companyDescription).toBeNull();
      expect(everything).not.toContain(BRIGHTWATER_DESCRIPTION);
      expect(everything).not.toContain(LUMEN_DESCRIPTION);
      expect(everything).not.toContain(KELPLINE_DESCRIPTION);
    });

    it('leaves out a founder who gave no answer on the form, a co-founder of a listed one included', async () => {
      const entries = await getFounderDirectory(await personContext(ctx, sam.id));

      expect(founderNamesOf(entries)).not.toContain('Lucas Brandt');
      expect(JSON.stringify(entries)).not.toContain('Lucas Brandt');
    });

    it('leaves out a founder who said no on the form, to themselves as to everyone', async () => {
      for (const viewer of [sam, priya]) {
        const entries = await getFounderDirectory(await personContext(ctx, viewer.id));

        expect(JSON.stringify(entries)).not.toContain('Sam Oduya');
        expect(JSON.stringify(entries)).not.toContain('Tidewrack Labs');
      }
    });

    it('leaves out a founder on the consent list who switched themselves off, and their company', async () => {
      const entries = await getFounderDirectory(await personContext(ctx, priya.id));
      const everything = JSON.stringify(entries);

      expect(everything).not.toContain('Noor Haddad');
      expect(everything).not.toContain('Kelpline Systems');
      expect(everything).not.toContain(KELPLINE_DESCRIPTION);
    });

    it('never lists a founder who is off the pilot list, whatever the consent list and their settings say', async () => {
      const entries = await getFounderDirectory(await personContext(ctx, priya.id));
      const everything = JSON.stringify(entries);

      expect(everything).not.toContain('Ines Okafor');
      expect(everything).not.toContain('Saltmarsh Analytics');
    });

    it('says nothing of anyone’s consent answer, own choice or id: an entry holds the card’s facts only', async () => {
      const entries = await getFounderDirectory(await personContext(ctx, sam.id));

      for (const entry of entries) {
        expect(Object.keys(entry).sort()).toEqual([
          'companyDescription',
          'companyName',
          'founders',
          'logoUrl',
          'websiteUrl',
        ]);
        for (const founder of entry.founders) {
          expect(Object.keys(founder).sort()).toEqual(['fullName', 'photoUrl']);
        }
      }
      // Priya is listed by the consent list and Mei by her own switch: nothing in what comes
      // back tells the two apart, and no id reaches the browser.
      const everything = JSON.stringify(entries);
      expect(everything).not.toMatch(/consent|listed|hidden|said_yes|choice/i);
      for (const person of [priya, mei, quinn]) expect(everything).not.toContain(person.id);
    });

    it('includes the viewer’s own company when they are listed', async () => {
      const entries = await getFounderDirectory(await personContext(ctx, priya.id));

      expect(founderNamesOf(entries)).toContain('Priya Raman');
    });

    it('carries no email address', async () => {
      const entries = await getFounderDirectory(await personContext(ctx, lucas.id));
      const everything = JSON.stringify(entries);

      expect(everything).not.toContain('@');
      for (const person of [priya, mei, quinn]) expect(everything).not.toContain(person.email);
    });

    it('is empty for a founder the network is not switched on for', async () => {
      expect(await getFounderDirectory(await personContext(ctx, founderOffThePilot.id))).toEqual(
        [],
      );
    });
  });

  describe('getNetworkMenuItem', () => {
    it('leads a founder with the network to /network, with the size of their top group', async () => {
      const helper = await insertFounder(ctx, await insertCompany(ctx));
      await insertBeenThereHistory(ctx, helper, TEST_TOPICS.grants.id);

      expect(await getNetworkMenuItem(await personContext(ctx, helper.id))).toEqual({
        href: '/network',
        beenThereCount: 1,
      });
      expect(await getNetworkMenuItem(await personContext(ctx, priya.id))).toEqual({
        href: '/network',
        beenThereCount: 0,
      });
    });

    it('is not shown while the off switch is set', async () => {
      expect(await getNetworkMenuItem(await personContext(offCtx, priya.id))).toBeNull();
    });

    it('is not shown to staff, a coach, or a founder who is not on the pilot list', async () => {
      expect(await getNetworkMenuItem(await personContext(ctx, staff.id))).toBeNull();
      expect(await getNetworkMenuItem(await personContext(ctx, coach.id))).toBeNull();
      expect(await getNetworkMenuItem(await personContext(ctx, founderOffThePilot.id))).toBeNull();
    });
  });

  describe('findSharedBlockersForJob', () => {
    it('reads shared blockers, open or closed, in the order of the ids given, each once', async () => {
      const cards = await findSharedBlockersForJob(ctx, {
        blockerIds: [NAMED_CLOSED, UNNAMED_OPEN, NAMED_OPEN, UNNAMED_OPEN.toUpperCase()],
      });

      expect(cards.map((card) => card.blockerId)).toEqual([NAMED_CLOSED, UNNAMED_OPEN, NAMED_OPEN]);
    });

    it('leaves out an Only Volta blocker, an unknown id and anything that is not an id', async () => {
      const cards = await findSharedBlockersForJob(ctx, {
        blockerIds: [VOLTA_ONLY, UNKNOWN_BLOCKER, 'not-a-blocker-id', NAMED_OPEN],
      });

      expect(cards.map((card) => card.blockerId)).toEqual([NAMED_OPEN]);
      expect(JSON.stringify(cards)).not.toContain('Two months of runway left');
    });

    it('has no name to put in an email for a blocker shared without one', async () => {
      const [card] = await findSharedBlockersForJob(ctx, { blockerIds: [UNNAMED_OPEN] });

      expect(card).toEqual({
        blockerId: UNNAMED_OPEN,
        headline: 'Grant decision is three months late',
        wouldHelp: null,
        topic: {
          id: 'grants',
          broadName: 'Funding and fundraising',
          specificName: 'Grants and non-dilutive funding',
        },
        author: { kind: 'unnamed' },
        sharedOn: '2026-11-20',
      });
      expect(JSON.stringify(card)).not.toContain('Sam Oduya');
      expect(JSON.stringify(card)).not.toContain('Tidewrack Labs');
    });

    it('carries name and company for a blocker shared with a name', async () => {
      const [card] = await findSharedBlockersForJob(ctx, { blockerIds: [NAMED_OPEN] });

      expect(card?.author).toEqual({
        kind: 'named',
        fullName: 'Mei Tanaka',
        companyName: 'Lumen Health',
      });
    });

    it('never returns original text, a founder id or a company id', async () => {
      const cards = await findSharedBlockersForJob(ctx, {
        blockerIds: [NAMED_OPEN, UNNAMED_OPEN, NAMED_CLOSED],
      });
      const everything = JSON.stringify(cards);

      expect(everything).not.toContain(ORIGINAL_TEXT_MARK);
      for (const person of [mei, sam]) expect(everything).not.toContain(person.id);
      expect(everything).not.toContain(lumen.id);
    });

    it('reads nothing for no ids', async () => {
      expect(await findSharedBlockersForJob(ctx, { blockerIds: [] })).toEqual([]);
    });
  });
});
