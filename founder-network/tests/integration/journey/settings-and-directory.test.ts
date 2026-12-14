/**
 * The journey, step 7: what a founder sets in Settings is what the other features then do (F6,
 * F8, F13; connections C9, C11; spec 01 E-3, P-10; spec 07 A3.11; ASSUMPTIONS F6; Laura 20 Nov,
 * L4).
 *
 * Nothing is replaced. The directory switch is set through the settings feature and looked at
 * through the board feature, as ANOTHER founder; the email switches are set through the settings
 * feature and looked at through the weekly job and the matching it runs.
 */

import { randomUUID } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { getFounderDirectory } from '@/features/board';
import { sendReply } from '@/features/help';
import {
  getNetworkSettingsSection,
  setDigestSwitch,
  setDirectoryListing,
} from '@/features/settings';

import {
  insertBeenThereHistory,
  insertCoach,
  insertCompany,
  insertCompanyWithFounder,
  insertFounder,
  insertStaff,
  insertStartingTopics,
  setDirectoryConsent,
  TEST_TOPICS,
  type TestPerson,
} from '../../support/factories';

import {
  asksAbout,
  BUYER_HEADLINE,
  BUYER_TEXT,
  createJourneyContext,
  emailsTo,
  found,
  onlyEmailTo,
  postThroughMonthlyForm,
  runJobNow,
  signedInAs,
  type JourneyContext,
} from './journey-fixtures';

describe('the journey, step 7: Settings, as the other features act on it', () => {
  let ctx: JourneyContext;

  beforeEach(async () => {
    ctx = await createJourneyContext();
    await insertStartingTopics(ctx);
  });

  afterEach(async () => {
    await ctx.db.close();
  });

  /** How the directory switch stands for a founder, as their own Settings section says it. */
  async function directorySwitchOf(founder: TestPerson): Promise<unknown> {
    const section = await getNetworkSettingsSection(await signedInAs(ctx, founder));
    return found(section, 'the settings section').settings.directory;
  }

  it('lists a founder from Volta’s consent list until they switch off, and one not on it once they switch on', async () => {
    const yesCompany = await insertCompany(ctx, {
      name: 'Aster Tidal',
      description: 'Sensors for tidal turbines',
    });
    const onTheList = await insertFounder(ctx, yesCompany, { saidYesToDirectory: true });
    const noCompany = await insertCompany(ctx, {
      name: 'Birch Ledger',
      description: 'Bookkeeping for co-ops',
    });
    const saidNo = await insertFounder(ctx, noCompany, { saidYesToDirectory: false });
    const quietCompany = await insertCompany(ctx, {
      name: 'Cedar Freight',
      description: 'Routing for small carriers',
    });
    const neverAnswered = await insertFounder(ctx, quietCompany);
    const { founder: viewer } = await insertCompanyWithFounder(ctx);
    // Staff and coaches are not founders: neither is ever in the directory.
    await insertStaff(ctx);
    await insertCoach(ctx);
    const asViewer = await signedInAs(ctx, viewer);

    /** Who another founder sees in the directory, as `name, company`. */
    async function listedNow(): Promise<string[]> {
      const entries = await getFounderDirectory(asViewer);
      return entries.flatMap((entry) =>
        entry.founders.map((founder) => `${founder.fullName}, ${entry.companyName}`),
      );
    }

    // The three starting states, each as its own Settings section shows the switch.
    expect(await directorySwitchOf(onTheList)).toEqual({
      choice: 'none',
      isOnConsentList: true,
      isListed: true,
    });
    for (const founder of [saidNo, neverAnswered]) {
      expect(await directorySwitchOf(founder)).toEqual({
        choice: 'none',
        isOnConsentList: false,
        isListed: false,
      });
    }

    // The company chose nothing for its directory card (Preksha, 30 Nov): its name and its
    // listed founder, and no description at all.
    expect(await getFounderDirectory(asViewer)).toEqual([
      {
        companyName: 'Aster Tidal',
        companyDescription: null,
        logoUrl: null,
        websiteUrl: null,
        founders: [{ fullName: onTheList.fullName, photoUrl: null }],
      },
    ]);

    // On the list and switches off: gone at once. Not on it and switches on: shown at once.
    expect(
      await setDirectoryListing(await signedInAs(ctx, onTheList), { isListed: false }),
    ).toEqual({ ok: true, value: false });
    expect(await setDirectoryListing(await signedInAs(ctx, saidNo), { isListed: true })).toEqual({
      ok: true,
      value: true,
    });
    expect(await directorySwitchOf(onTheList)).toEqual({
      choice: 'hidden',
      isOnConsentList: true,
      isListed: false,
    });
    expect(await directorySwitchOf(saidNo)).toEqual({
      choice: 'listed',
      isOnConsentList: false,
      isListed: true,
    });
    expect(await listedNow()).toEqual([`${saidNo.fullName}, Birch Ledger`]);

    // Volta loads a later answer: a founder with no choice of their own follows the list, and a
    // founder's own choice still wins over it.
    await setDirectoryConsent(ctx, neverAnswered, true);
    await setDirectoryConsent(ctx, saidNo, false);
    await setDirectoryConsent(ctx, onTheList, true);
    expect(await listedNow()).toEqual([
      `${saidNo.fullName}, Birch Ledger`,
      `${neverAnswered.fullName}, Cedar Freight`,
    ]);

    // The viewer is told nothing about anyone's consent answer or choice, their own apart, and
    // an entry holds a company and its listed founders' names: no address, no id.
    const everythingTheViewerGets = JSON.stringify([
      await getFounderDirectory(asViewer),
      await getNetworkSettingsSection(asViewer),
    ]);
    for (const hidden of [onTheList.id, onTheList.fullName, saidNo.email, noCompany.id]) {
      expect(everythingTheViewerGets).not.toContain(hidden);
    }

    // The viewer's own entry appears once they switch themselves on (CONTRACTS, position 25).
    expect(await setDirectoryListing(asViewer, { isListed: true })).toEqual({
      ok: true,
      value: true,
    });
    const namesNow = (await getFounderDirectory(asViewer)).flatMap((entry) =>
      entry.founders.map((founder) => founder.fullName),
    );
    expect(namesNow).toContain(viewer.fullName);
  });

  it('sends no weekly email once the whole email is switched off in Settings, and sends again once it is back on', async () => {
    const { founder: asker } = await insertCompanyWithFounder(ctx);
    const { founder: firstHelper } = await insertCompanyWithFounder(ctx);
    const { founder: secondHelper } = await insertCompanyWithFounder(ctx);
    const [saved] = await postThroughMonthlyForm(ctx, asker, [BUYER_TEXT], 'without_name');
    const { blockerId } = found(saved, 'the saved blocker');
    const asAsker = await signedInAs(ctx, asker);

    async function replyFrom(helper: TestPerson, text: string): Promise<void> {
      const sent = await sendReply(await signedInAs(ctx, helper), {
        replyId: randomUUID(),
        blockerId,
        text,
        contact: null,
        share: { email: true, slackMemberId: true },
      });
      if (!sent.ok) throw new Error(`The reply was refused: ${sent.error.reason}`);
    }

    // Week 1: a reply, so the asker gets the email.
    await replyFrom(firstHelper, 'Ask for the budget holder by name.');
    ctx.clock.set('2026-11-03T13:00:00.000Z');
    expect(await runJobNow(ctx, 'weekly_digest')).toMatchObject({ digestsSent: 1 });
    expect(onlyEmailTo(ctx, asker).textBody).toContain(`1 reply on "${BUYER_HEADLINE}"`);

    // They switch the whole email off in Settings. All five switches come back; one changed.
    expect(await setDigestSwitch(asAsker, { name: 'digest', isOn: false })).toEqual({
      ok: true,
      value: {
        isDigestOn: false,
        isRepliesPartOn: true,
        isAsksPartOn: true,
        isThanksPartOn: true,
        isStatusPartOn: true,
      },
    });

    // Week 2: there is news again, and nothing is sent (spec 07 A3.11).
    ctx.connections.email.clear();
    ctx.clock.set('2026-11-09T10:00:00.000Z');
    await replyFrom(secondHelper, 'We offered a shorter pilot instead.');
    ctx.clock.set('2026-11-10T13:00:00.000Z');
    expect(await runJobNow(ctx, 'weekly_digest')).toMatchObject({
      digestsSent: 0,
      switchedOff: 1,
    });
    expect(emailsTo(ctx, asker)).toEqual([]);

    // Back on: a later run of the same week writes to them about the reply they were not told
    // of (a week with the email off left no row: H9).
    expect(await setDigestSwitch(asAsker, { name: 'digest', isOn: true })).toMatchObject({
      ok: true,
      value: { isDigestOn: true },
    });
    expect(await runJobNow(ctx, 'weekly_digest')).toMatchObject({ digestsSent: 1 });
    expect(onlyEmailTo(ctx, asker).textBody).toContain(`1 reply on "${BUYER_HEADLINE}"`);
  });

  it('does not ask a founder who switched the asks off in Settings, and asks the next best one instead', async () => {
    const { founder: asker } = await insertCompanyWithFounder(ctx);
    const { founder: bestMatch } = await insertCompanyWithFounder(ctx);
    const { founder: nextBest } = await insertCompanyWithFounder(ctx);
    await insertBeenThereHistory(ctx, bestMatch, TEST_TOPICS.b2bEnterprise.id, {
      source: 'solved',
      at: new Date('2026-03-14T12:00:00.000Z'),
    });
    await insertBeenThereHistory(ctx, nextBest, TEST_TOPICS.b2bEnterprise.id, {
      source: 'tapped',
      at: new Date('2026-03-14T12:00:00.000Z'),
    });
    expect(
      await setDigestSwitch(await signedInAs(ctx, bestMatch), { name: 'asks_part', isOn: false }),
    ).toMatchObject({ ok: true, value: { isAsksPartOn: false, isDigestOn: true } });
    const [saved] = await postThroughMonthlyForm(ctx, asker, [BUYER_TEXT], 'without_name');
    const { blockerId } = found(saved, 'the saved blocker');

    ctx.clock.set('2026-11-03T13:00:00.000Z');
    expect(await runJobNow(ctx, 'weekly_digest')).toMatchObject({ asksSent: 1 });

    // Spec 06 M11b: an ask is not spent on a founder who will never be shown it.
    expect((await asksAbout(ctx, blockerId)).map((ask) => ask.helperId)).toEqual([nextBest.id]);
    expect(emailsTo(ctx, bestMatch)).toEqual([]);
    expect(onlyEmailTo(ctx, nextBest).textBody).toContain(BUYER_HEADLINE);
  });
});
