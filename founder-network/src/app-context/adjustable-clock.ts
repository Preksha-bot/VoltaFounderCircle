/**
 * PROTOTYPE ONLY: a clock that can be moved forward (ASSUMPTIONS J5).
 *
 * The weekly digest, the cap of two asks a month and the 30-day rules cannot be shown in one
 * sitting on the real clock. The prototype's clock is the real time plus an offset, kept in the
 * one row of `prototype.clock` so it survives a restart, and `/prototype/controls` moves it.
 *
 * `now()` is synchronous, as the `Clock` port requires: the offset is read from the database
 * once, when the clock is built, and kept in memory. A second process (a script run while the
 * server is up) sees a new offset the next time it starts.
 *
 * To remove: use `systemClock` in `src/app-context/index.ts` and delete this file.
 */

import 'server-only';

import { runAs } from '@/db/actor';
import type { Database } from '@/db/types';
import { systemClock, type Clock } from '@/lib/clock';

/** A clock that runs a set number of seconds ahead of the real one. */
export interface AdjustableClock extends Clock {
  /** How many seconds this clock is ahead of the real time. Never negative. */
  offsetSeconds(): number;
  /**
   * PROTOTYPE ONLY. Sets how far ahead this clock runs, and saves it. Zero is the real time.
   *
   * @throws RangeError when `seconds` is negative or not a whole number.
   */
  setOffsetSeconds(seconds: number): Promise<void>;
}

/**
 * Builds the prototype's clock from the offset saved in `prototype.clock`.
 *
 * @param realClock the clock the offset is added to. The system clock, except in tests.
 */
export async function createAdjustableClock(
  db: Database,
  realClock: Clock = systemClock,
): Promise<AdjustableClock> {
  // Read as text: a bigint column does not arrive as a plain number from every driver.
  const rows = await runAs(db, { kind: 'service' }, (sql) =>
    sql.query<{ offset_seconds: string }>(
      `select c.offset_seconds::text as offset_seconds from prototype.clock c`,
    ),
  );
  let offsetSeconds = Number(rows[0]?.offset_seconds ?? 0);
  if (!Number.isSafeInteger(offsetSeconds) || offsetSeconds < 0) {
    throw new Error('prototype.clock holds an offset that is not a whole number of seconds.');
  }

  return {
    now: () => new Date(realClock.now().getTime() + offsetSeconds * 1000),
    offsetSeconds: () => offsetSeconds,
    async setOffsetSeconds(seconds) {
      if (!Number.isSafeInteger(seconds) || seconds < 0) {
        throw new RangeError('The clock offset must be a whole number of seconds, zero or more.');
      }
      await runAs(db, { kind: 'service' }, (sql) =>
        sql.query(`update prototype.clock set offset_seconds = $1, updated_at = now()`, [seconds]),
      );
      offsetSeconds = seconds;
    },
  };
}
