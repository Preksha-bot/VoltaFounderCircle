/**
 * Small helpers for the settings tests: reading a `network.network_settings` row as the service,
 * so a test can check exactly which columns a use case changed and which it left alone.
 *
 * Reading as the service is for the tests only. The feature itself reads a person's row as that
 * person (the row rules apply) and reads switches only as the service, for the jobs.
 */

import type { AppContext } from '@/app-context/types';

import { asServiceInTest } from '../../support/database';

/** Every column of a settings row a use case can set, as the database holds it. */
export interface StoredSettingsRow {
  readonly is_digest_on: boolean;
  readonly is_replies_part_on: boolean;
  readonly is_asks_part_on: boolean;
  readonly is_thanks_part_on: boolean;
  readonly is_status_part_on: boolean;
  readonly email: string | null;
  readonly slack_member_id: string | null;
  readonly booking_url: string | null;
  readonly video_url: string | null;
  /** F6 (Laura 20 Nov, L4): `none` until the founder uses the switch, then `listed` or `hidden`. */
  readonly directory_choice: string;
}

/**
 * What a row holds when nothing but the defaults and the person's OS address is in it: every
 * switch on, and no directory choice, so Volta's consent list decides (F6).
 */
export function defaultSettingsRow(email: string | null): StoredSettingsRow {
  return {
    is_digest_on: true,
    is_replies_part_on: true,
    is_asks_part_on: true,
    is_thanks_part_on: true,
    is_status_part_on: true,
    email,
    slack_member_id: null,
    booking_url: null,
    video_url: null,
    directory_choice: 'none',
  };
}

/** Reads one person's settings row as the service. Null when they have none. */
export async function readStoredSettings(
  ctx: AppContext,
  personId: string,
): Promise<StoredSettingsRow | null> {
  const [row] = await asServiceInTest(ctx.db, (sql) =>
    sql.query<StoredSettingsRow>(
      `select s.is_digest_on, s.is_replies_part_on, s.is_asks_part_on, s.is_thanks_part_on,
              s.is_status_part_on, s.email, s.slack_member_id, s.booking_url, s.video_url,
              s.directory_choice
       from network.network_settings s
       where s.person_id = $1`,
      [personId],
    ),
  );
  return row ?? null;
}

/** Counts every settings row there is, as the service. */
export async function countStoredSettings(ctx: AppContext): Promise<number> {
  const [row] = await asServiceInTest(ctx.db, (sql) =>
    sql.query<{ row_count: number }>(
      `select count(*)::integer as row_count from network.network_settings`,
    ),
  );
  return row?.row_count ?? 0;
}
