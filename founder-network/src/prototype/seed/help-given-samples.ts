/**
 * PROTOTYPE ONLY. Help one made-up founder has given, so "Help you've given" (Preksha, 30 Nov;
 * ASSUMPTIONS G19) has something on it for the founder people sign in as: Desmond Achebe (F04,
 * Head of Sales at Brinewater Acoustics), whose seeded history otherwise holds no reply or offer.
 * This file goes when the stand-ins go.
 *
 * | Sample | On              | Asked by        | Shared       | What Desmond sent | Then                    |
 * | ------ | --------------- | --------------- | ------------ | ----------------- | ----------------------- |
 * | 1      | B09, Pebblepath | F11 Grace Oduya | with name    | a reply, 1 day ago | she tapped "This helped" |
 * | 2      | B12, Ebbline    | F16             | without name | a reply, 2 days ago | nothing yet            |
 * | 3      | B01, Plinthly   | F01 Ana Lund    | with name    | a call offer with two times, 8 days ago | nothing yet |
 *
 * So the list shows "It helped", "Still open" twice, a call offer, a named and an unnamed asker.
 * Each sample is sent after its blocker was posted (B09 2 days, B12 3 days, B01 12 days before
 * the seed: `./plan.ts`), and none of the three is in the README's walk-through.
 *
 * WHEN IT RUNS: at the end of the seeded history (a fresh seed and "Reset data"), and as a
 * top-up of a database seeded before this list existed, on the first visit to `/sign-in`. A
 * sample is written only while it can be: its blocker is open and shared, both founders still
 * have the network, and Desmond has sent nothing of that kind on it. Otherwise it is left out,
 * so a blocker closed in the running prototype never makes the sign-in page fail, and a second
 * run changes nothing.
 *
 * AS WHOM: each sample is sent AS DESMOND, through the same inserts the help feature uses, so the
 * database's own checks and triggers hold (help only on an open shared blocker of another
 * company; the "replied" been-there record). "This helped" is tapped AS THE FOUNDER WHO ASKED.
 * Only the check of what can be written runs as the service. Everything is made up (privacy rule
 * 8); nothing is logged.
 */

import 'server-only';

import type { AppContext } from '@/app-context';
import { asService } from '@/app-context/database';
import { runAs } from '@/db/actor';
import type { SqlExecutor } from '@/db/types';

import { seedId } from './ids';

/** The made-up founder the samples belong to: Desmond Achebe, Brinewater Acoustics. */
const HELPER_DATASET_ID = 'F04';

const MS_PER_HOUR = 60 * 60 * 1000;

/** One sample as planned: which blocker, what was sent, and how long before the seed. */
type PlannedSample =
  | {
      readonly kind: 'reply';
      /** A blocker of `./plan.ts`'s history, by its dataset row. */
      readonly blocker: string;
      readonly sentHoursAgo: number;
      readonly text: string;
      /** When the founder who asked tapped "This helped", or null when they did not. */
      readonly thankedHoursAgo: number | null;
    }
  | {
      readonly kind: 'call_offer';
      readonly blocker: string;
      readonly sentHoursAgo: number;
      /** The picked times, as the help feature saves their labels (G8). */
      readonly times: readonly string[];
    };

// Wording not in the drafts: the two replies below are made-up content, written so the list and
// the two askers' pages have something to show. The times are labels in the form the call-offer
// form saves them (`src/features/help/offered-times.ts`).
const PLANNED_SAMPLES: readonly PlannedSample[] = [
  {
    kind: 'reply',
    blocker: 'B09',
    sentHoursAgo: 24,
    text:
      'We sell to port authorities, and their tenders climb the same kind of approval ladder. ' +
      "Ask the procurement office for the board's meeting calendar: most boards only sign at set " +
      'meetings, so the date your answer lands decides the month you hear back. Happy to share ' +
      'the checklist we use.',
    thankedHoursAgo: 3,
  },
  {
    kind: 'reply',
    blocker: 'B12',
    sentHoursAgo: 48,
    text:
      'Marine contractors answer at the yard, not at head office. Our first ten conversations ' +
      'came through the harbour office and the safety officers on site, who know every project ' +
      'manager by name. A short note about their last project works better than a pitch.',
    thankedHoursAgo: null,
  },
  {
    kind: 'call_offer',
    blocker: 'B01',
    sentHoursAgo: 8 * 24,
    times: ['Tuesdays, 10:00–11:00 am', 'Thursdays, 2:00–3:00 pm'],
  },
];

/** A sample ready to write: fixed ids and dates counted back from now. */
type HelpGivenSample =
  | {
      readonly kind: 'reply';
      readonly id: string;
      readonly blockerId: string;
      readonly helperId: string;
      readonly sentAt: Date;
      readonly text: string;
      readonly thankedAt: Date | null;
    }
  | {
      readonly kind: 'call_offer';
      readonly id: string;
      readonly blockerId: string;
      readonly helperId: string;
      readonly sentAt: Date;
      readonly times: readonly string[];
    };

/**
 * Works out the samples from the plan and one "now". Pure. Every id is derived from the
 * blocker's dataset row (`./ids.ts`), so a reset writes the same rows again.
 */
function planHelpGivenSamples(now: Date): HelpGivenSample[] {
  const hoursAgo = (hours: number): Date => new Date(now.getTime() - hours * MS_PER_HOUR);
  const helperId = seedId('person', HELPER_DATASET_ID);
  return PLANNED_SAMPLES.map((planned) => {
    const shared = {
      blockerId: seedId('blocker', planned.blocker),
      helperId,
      sentAt: hoursAgo(planned.sentHoursAgo),
    };
    if (planned.kind === 'call_offer') {
      return {
        kind: 'call_offer',
        id: seedId('call_offer', `help-given/${planned.blocker}`),
        ...shared,
        times: planned.times,
      };
    }
    return {
      kind: 'reply',
      id: seedId('reply', `help-given/${planned.blocker}`),
      ...shared,
      text: planned.text,
      thankedAt: planned.thankedHoursAgo === null ? null : hoursAgo(planned.thankedHoursAgo),
    };
  });
}

/**
 * Finds which samples can be written now, as the service, in one statement: the blocker is open
 * and shared, its founder and the helper both have the network, they are of different companies,
 * and the helper has sent nothing of that kind on it (G1), under this id or another.
 *
 * @returns the founder who posted each writable sample's blocker, by the sample's id.
 */
async function selectWritableSamples(
  sql: SqlExecutor,
  samples: readonly HelpGivenSample[],
): Promise<Map<string, string>> {
  const rows = await sql.query<{ sample_id: string; asker_id: string }>(
    `select p.sample_id::text as sample_id, b.founder_id::text as asker_id
     from jsonb_to_recordset($1::jsonb) as p (
       sample_id uuid, kind text, blocker_id uuid, helper_id uuid
     )
     join network.blockers b on b.id = p.blocker_id
     where b.status = 'open'
       and b.sharing_choice <> 'volta_only'
       and network.person_has_network(b.founder_id)
       and network.person_has_network(p.helper_id)
       and not exists (
         select 1 from os.people h where h.id = p.helper_id and h.company_id = b.company_id
       )
       and not exists (
         select 1 from network.replies r
         where p.kind = 'reply'
           and (r.id = p.sample_id or (r.blocker_id = p.blocker_id and r.helper_id = p.helper_id))
       )
       and not exists (
         select 1 from network.call_offers o
         where p.kind = 'call_offer'
           and (o.id = p.sample_id or (o.blocker_id = p.blocker_id and o.helper_id = p.helper_id))
       )`,
    [
      JSON.stringify(
        samples.map((sample) => ({
          sample_id: sample.id,
          kind: sample.kind,
          blocker_id: sample.blockerId,
          helper_id: sample.helperId,
        })),
      ),
    ],
  );
  return new Map(rows.map((row) => [row.sample_id, row.asker_id]));
}

/**
 * Sends one sample AS THE HELPER, in the order the help feature saves: the settings row, the
 * fact, then its words or details (G3, G7; Laura 20 Nov, L2). New offers carry no video link and
 * no optional line (the owner's change of 27 Nov).
 */
async function insertSample(sql: SqlExecutor, sample: HelpGivenSample): Promise<void> {
  await sql.query(`select s.person_id from network.ensure_my_settings() s`);
  const fact = [sample.id, sample.blockerId, sample.helperId, sample.sentAt.toISOString()];
  if (sample.kind === 'reply') {
    await sql.query(
      `insert into network.replies (id, blocker_id, helper_id, sent_at) values ($1, $2, $3, $4)`,
      fact,
    );
    await sql.query(`insert into network.reply_texts (reply_id, text) values ($1, $2)`, [
      sample.id,
      sample.text,
    ]);
    return;
  }
  await sql.query(
    `insert into network.call_offers (id, blocker_id, helper_id, sent_at) values ($1, $2, $3, $4)`,
    fact,
  );
  await sql.query(
    `insert into network.call_offer_details
       (call_offer_id, booking_url, typed_times, video_url, note)
     values ($1, null, $2::text[], null, null)`,
    [sample.id, sample.times],
  );
}

/** Taps "This helped" on a reply AS THE FOUNDER WHO ASKED, as the help feature's tap does. */
async function tapThisHelped(sql: SqlExecutor, replyId: string, tappedAt: Date): Promise<void> {
  await sql.query(`update network.replies set helped_at = $2 where id = $1`, [
    replyId,
    tappedAt.toISOString(),
  ]);
}

/**
 * PROTOTYPE ONLY. Writes the samples of help Desmond Achebe has given that can be written now,
 * and nothing else (see the top of this file). Safe to run on every visit to `/sign-in`: a
 * sample already written, or one whose blocker has closed, is left alone.
 *
 * Each step is a transaction of its own because each has its own actor, as in the seed's
 * history: the database reads who is replying or tapping from the sign-in id.
 */
export async function topUpHelpGivenSamples(ctx: AppContext): Promise<void> {
  const samples = planHelpGivenSamples(ctx.clock.now());
  const writable = await asService(ctx, (sql) => selectWritableSamples(sql, samples));
  for (const sample of samples) {
    const askerId = writable.get(sample.id);
    if (askerId === undefined) continue;
    await runAs(ctx.db, { kind: 'person', personId: sample.helperId }, (sql) =>
      insertSample(sql, sample),
    );
    if (sample.kind === 'reply' && sample.thankedAt !== null) {
      const { thankedAt } = sample;
      await runAs(ctx.db, { kind: 'person', personId: askerId }, (sql) =>
        tapThisHelped(sql, sample.id, thankedAt),
      );
    }
  }
}
