/**
 * The database as the backstop for contact details (`docs/database.md`, section 9; CONTRACTS,
 * section 5, settings): a value that got past our own schema would be refused by a
 * `network_settings_…` constraint, and emptying the email address by the row rule (`42501`).
 *
 * The service's schema is at least as strict as the database, so no call through the service
 * reaches these refusals. These tests go below it on purpose: they make the REAL database raise
 * each one, and check that the feature's translator turns the real error into the reason and the
 * message for that field.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { contactDetailsErrorFromDatabase } from '@/features/settings/contact-validation';
import {
  ensureMySettings,
  updateContactDetails as saveContactDetails,
} from '@/features/settings/repository';
import type { UpdateContactDetailsInput } from '@/features/settings';

import { createTestContext, type TestContext } from '../../support/context';
import { asPersonInTest } from '../../support/database';
import { insertCompanyWithFounder, type TestPerson } from '../../support/factories';

import { defaultSettingsRow, readStoredSettings } from './settings-rows';

vi.mock('@/features/board', () => ({
  listMyBeenThere: () => Promise.resolve([]),
  MyBeenThereList: () => null,
}));

describe('the database as the backstop for contact details', () => {
  let ctx: TestContext;
  let founder: TestPerson;

  /** Runs work as the founder that is expected to be refused, and returns what was thrown. */
  async function refusalOf(work: Promise<unknown>): Promise<unknown> {
    try {
      await work;
    } catch (error) {
      return error;
    }
    throw new Error('Expected the database to refuse the statement.');
  }

  function saveUnchecked(changes: UpdateContactDetailsInput): Promise<unknown> {
    return asPersonInTest(ctx.db, founder.id, (sql) =>
      saveContactDetails(sql, founder.id, changes),
    );
  }

  beforeAll(async () => {
    ctx = await createTestContext();
    founder = (await insertCompanyWithFounder(ctx)).founder;
    await asPersonInTest(ctx.db, founder.id, ensureMySettings);
  });

  afterAll(async () => {
    await ctx.db.close();
  });

  it.each([
    ['an email address with no @', { email: 'mei' }, 'email_invalid'],
    ['a Slack display name', { slackMemberId: '@mei' }, 'slack_member_id_invalid'],
    [
      'a booking link that is not a web link',
      { bookingUrl: 'javascript:alert(1)' },
      'booking_url_invalid',
    ],
    ['a video link that is not a web link', { videoUrl: 'video.example/mei' }, 'video_url_invalid'],
    [
      'a link longer than 500 characters',
      { bookingUrl: `https://cal.example/${'m'.repeat(490)}` },
      'booking_url_invalid',
    ],
  ] as const)(
    'refuses %s by a named constraint, translated for its field',
    async (_case, changes, reason) => {
      const error = await refusalOf(saveUnchecked(changes));

      expect(contactDetailsErrorFromDatabase(error)).toMatchObject({
        code: 'invalid_input',
        reason,
      });
      expect(await readStoredSettings(ctx, founder.id)).toEqual(defaultSettingsRow(founder.email));
    },
  );

  it('refuses emptying the email address by the row rule (42501), translated as the email reason', async () => {
    const error = await refusalOf(
      asPersonInTest(ctx.db, founder.id, (sql) =>
        sql.query(`update network.network_settings set email = null where person_id = $1`, [
          founder.id,
        ]),
      ),
    );

    expect(error).toMatchObject({ code: '42501' });
    expect(contactDetailsErrorFromDatabase(error)).toMatchObject({
      code: 'invalid_input',
      reason: 'email_invalid',
    });
    expect((await readStoredSettings(ctx, founder.id))?.email).toBe(founder.email);
  });

  it('accepts what our own schema accepts: the two never disagree on a good value', async () => {
    const saved = await saveUnchecked({
      email: 'a@b',
      slackMemberId: 'W12345',
      bookingUrl: 'http://cal.example',
      videoUrl: `https://video.example/${'m'.repeat(478)}`,
    });

    expect(saved).toMatchObject({ email: 'a@b', slackMemberId: 'W12345' });
  });
});
