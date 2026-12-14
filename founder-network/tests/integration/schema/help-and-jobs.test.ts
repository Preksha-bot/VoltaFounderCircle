/**
 * The rules around help between two founders, and what the scheduled jobs keep:
 *
 *   replies and call offers   who may send one, on which blocker, and the asker's taps
 *   what an answer shares     set by the helper when sending, never changed (migration 0019)
 *   asks                      written by the job, answered once by the helper
 *   been_there                what a founder may and may not claim
 *   digests_sent, flags_sent  one row each, so nothing is sent or flagged twice
 *   the daily clean-up        reply text goes 30 days after the blocker closes; the fact stays
 *   settings and pilot list   who may change what
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Database, SqlExecutor } from '@/db/types';
import { addDays } from '@/lib/clock';

import { asPersonInTest, asServiceInTest, createTestDatabase } from '../../support/database';

import {
  countRows,
  countRowsAs,
  ensureSettings,
  firstRow,
  insertCompanyWithFounder,
  insertPerson,
  insertTopic,
  newBlockerPayload,
  NOT_PERMITTED,
  NOW,
  postBlocker,
  refusalOf,
  REPLY_TEXT,
  sendCallOffer,
  sendReply,
  setBlockerStatus,
  type TestPerson,
} from './schema-fixtures';

let db: Database;
let topicId: string;

beforeAll(async () => {
  db = await createTestDatabase();
  topicId = await insertTopic(db);
});

afterAll(async () => {
  await db.close();
});

interface HelpScenario {
  readonly asker: TestPerson;
  readonly coFounder: TestPerson;
  readonly helper: TestPerson;
  readonly blockerId: string;
}

/** An open blocker shared without a name, and a founder of another company ready to help. */
async function buildHelpScenario(): Promise<HelpScenario> {
  const { company, founder: asker } = await insertCompanyWithFounder(db);
  const coFounder = await insertPerson(db, 'founder', company);
  const { founder: helper } = await insertCompanyWithFounder(db);
  await ensureSettings(db, helper);
  const blocker = await postBlocker(db, asker, newBlockerPayload(topicId, 'without_name'));
  return { asker, coFounder, helper, blockerId: blocker.blocker_id };
}

/** Sends one ask the way the digest job does, and returns its id. */
async function sendAsk(blockerId: string, helper: TestPerson): Promise<string> {
  const rows = await asServiceInTest(db, (sql) =>
    sql.query<{ id: string }>(
      `insert into network.asks (blocker_id, helper_id, week, asked_at)
       values ($1, $2, '2026-W47', $3)
       returning id`,
      [blockerId, helper.id, NOW],
    ),
  );
  return firstRow(rows).id;
}

/** Sets an ask's answer as `person`, the way the help feature does. */
function answerAsk(person: TestPerson, askId: string, answer: string): Promise<unknown> {
  return asPersonInTest(db, person.id, (sql) =>
    sql.query(`update network.asks set answer = $1, answered_at = $2 where id = $3`, [
      answer,
      NOW,
      askId,
    ]),
  );
}

/** Reads one column of one row with row rules bypassed, to see what was really saved. */
async function savedValue(table: string, column: string, id: string): Promise<unknown> {
  // `table` and `column` are literals written in the tests, never input.
  const rows = await asServiceInTest(db, (sql) =>
    sql.query<{ value: unknown }>(`select ${column} as value from ${table} where id = $1`, [id]),
  );
  return firstRow(rows).value;
}

describe('sending a reply or a call offer (G1)', () => {
  it('allows one reply and one call offer per helper per blocker', async () => {
    const { helper, blockerId } = await buildHelpScenario();
    await sendReply(db, helper, blockerId);
    await sendCallOffer(db, helper, blockerId);

    const secondReply = await refusalOf(sendReply(db, helper, blockerId));
    const secondOffer = await refusalOf(sendCallOffer(db, helper, blockerId));

    expect([secondReply, secondOffer]).toEqual([
      'replies_one_per_helper_per_blocker',
      'call_offers_one_per_helper_per_blocker',
    ]);
  });

  it('refuses help on a blocker of the helper’s own company', async () => {
    const { coFounder, blockerId } = await buildHelpScenario();
    await ensureSettings(db, coFounder);

    const refusal = await refusalOf(sendReply(db, coFounder, blockerId));

    expect(refusal).toBe('cannot_help_own_company');
  });

  it('refuses help on a blocker that has closed', async () => {
    const { asker, helper, blockerId } = await buildHelpScenario();
    await setBlockerStatus(db, asker, { blocker_id: blockerId, status: 'solved' });

    const reply = await refusalOf(sendReply(db, helper, blockerId));
    const offer = await refusalOf(sendCallOffer(db, helper, blockerId));

    expect([reply, offer]).toEqual(['blocker_not_open_for_help', 'blocker_not_open_for_help']);
  });

  it('refuses help from a founder with no contact details on file (M4)', async () => {
    const { blockerId } = await buildHelpScenario();
    const { founder: unprepared } = await insertCompanyWithFounder(db);

    const refusal = await refusalOf(sendReply(db, unprepared, blockerId));

    expect(refusal).toBe('helper_contact_details_missing');
  });

  it('refuses a reply sent in someone else’s name', async () => {
    const { helper, blockerId } = await buildHelpScenario();
    const { founder: impostor } = await insertCompanyWithFounder(db);

    const refusal = await refusalOf(
      asPersonInTest(db, impostor.id, (sql) =>
        sql.query(
          `insert into network.replies (blocker_id, helper_id, sent_at) values ($1, $2, $3)`,
          [blockerId, helper.id, NOW],
        ),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });

  /** Sends a call offer from `helper` whose details are the given way to book. */
  function offerCall(
    helper: TestPerson,
    blockerId: string,
    wayToBook: { readonly bookingUrl?: string; readonly typedTimes?: readonly string[] },
  ): Promise<unknown> {
    return asPersonInTest(db, helper.id, async (sql) => {
      const callOfferId = randomUUID();
      await sql.query(
        `insert into network.call_offers (id, blocker_id, helper_id, sent_at)
         values ($1, $2, $3, $4)`,
        [callOfferId, blockerId, helper.id, NOW],
      );
      await sql.query(
        `insert into network.call_offer_details (call_offer_id, booking_url, typed_times)
         values ($1, $2, $3)`,
        [callOfferId, wayToBook.bookingUrl ?? null, wayToBook.typedTimes ?? []],
      );
    });
  }

  it('refuses a call offer with no way to book, and a link that is not a web address', async () => {
    const { helper, blockerId } = await buildHelpScenario();

    expect(await refusalOf(offerCall(helper, blockerId, {}))).toBe(
      'call_offer_details_has_a_way_to_book',
    );
    expect(
      await refusalOf(offerCall(helper, blockerId, { bookingUrl: 'javascript:alert(1)' })),
    ).toBe('call_offer_details_booking_url_is_a_web_link');
  });

  it('accepts one typed time with no booking link, and refuses none with no link (G8; 0014)', async () => {
    const withOneTime = await buildHelpScenario();
    const withNothing = await buildHelpScenario();

    await offerCall(withOneTime.helper, withOneTime.blockerId, {
      typedTimes: ['Tue 1 Dec, 10:00–11:00 am'],
    });
    const refusal = await refusalOf(
      offerCall(withNothing.helper, withNothing.blockerId, { typedTimes: [] }),
    );

    expect(await countRowsAs(db, withOneTime.helper, 'network.call_offer_details')).toBe(1);
    expect(refusal).toBe('call_offer_details_has_a_way_to_book');
  });

  it('refuses a blank typed time, and more than three (G8)', async () => {
    const { helper, blockerId } = await buildHelpScenario();
    const refusalFor = (typedTimes: readonly string[]): Promise<string> =>
      refusalOf(offerCall(helper, blockerId, { typedTimes }));

    expect(await refusalFor(['', '   '])).toBe('call_offer_details_typed_times_are_not_blank');
    expect(await refusalFor(['Mondays, 2:00–3:30 pm', ' '])).toBe(
      'call_offer_details_typed_times_are_not_blank',
    );
    expect(await refusalFor(['Mon', 'Tue', 'Wed', 'Thu'])).toBe(
      'call_offer_details_typed_times_are_few_and_short',
    );
  });

  it('takes a booking link on its own, with no typed times', async () => {
    const { helper, blockerId } = await buildHelpScenario();

    await offerCall(helper, blockerId, { bookingUrl: 'https://booking.example/mei' });

    expect(await countRowsAs(db, helper, 'network.call_offer_details')).toBe(1);
  });

  it('takes a booking link and typed times together (0014)', async () => {
    const { helper, blockerId } = await buildHelpScenario();

    await offerCall(helper, blockerId, {
      bookingUrl: 'https://booking.example/mei',
      typedTimes: ['Tue 1 Dec, 10:00–11:00 am', 'Mondays, 2:00–3:30 pm'],
    });

    expect(await countRowsAs(db, helper, 'network.call_offer_details')).toBe(1);
  });

  /*
   * Facts that belong to someone else. A reply's "This helped" is the asker's; a call offer's
   * "Did you talk?" answer is the asker's; the deletion dates are the clean-up's. A helper
   * who could set them when sending would hand Volta thanks nobody gave (spec 01 L-1).
   */
  describe('a reply or a call offer starts with nothing tapped', () => {
    const FORGED_REPLY_COLUMNS = ['helped_at', 'talk_more_at', 'text_deleted_at'] as const;
    const FORGED_OFFER_COLUMNS = [
      'booking_tapped_at',
      'did_talk_answered_at',
      'details_deleted_at',
    ] as const;

    it.each(FORGED_REPLY_COLUMNS)(
      'gives a helper no way to send a reply with %s set',
      async (column) => {
        const { helper, blockerId } = await buildHelpScenario();

        const refusal = await refusalOf(
          asPersonInTest(db, helper.id, (sql) =>
            sql.query(
              `insert into network.replies (id, blocker_id, helper_id, sent_at, ${column})
             values ($1, $2, $3, $4, $4)`,
              [randomUUID(), blockerId, helper.id, NOW],
            ),
          ),
        );

        expect(refusal).toBe(NOT_PERMITTED);
      },
    );

    it.each(FORGED_OFFER_COLUMNS)(
      'gives a helper no way to send a call offer with %s set',
      async (column) => {
        const { helper, blockerId } = await buildHelpScenario();

        const refusal = await refusalOf(
          asPersonInTest(db, helper.id, (sql) =>
            sql.query(
              `insert into network.call_offers (id, blocker_id, helper_id, sent_at, ${column})
               values ($1, $2, $3, $4, $4)`,
              [randomUUID(), blockerId, helper.id, NOW],
            ),
          ),
        );

        expect(refusal).toBe(NOT_PERMITTED);
      },
    );

    it('refuses an already-tapped reply or offer from the jobs too', async () => {
      const { helper, blockerId } = await buildHelpScenario();

      const reply = await refusalOf(
        asServiceInTest(db, (sql) =>
          sql.query(
            `insert into network.replies (blocker_id, helper_id, sent_at, helped_at)
             values ($1, $2, $3, $3)`,
            [blockerId, helper.id, NOW],
          ),
        ),
      );
      const offer = await refusalOf(
        asServiceInTest(db, (sql) =>
          sql.query(
            `insert into network.call_offers (blocker_id, helper_id, sent_at, did_talk_asked_count)
             values ($1, $2, $3, 7)`,
            [blockerId, helper.id, NOW],
          ),
        ),
      );

      expect([reply, offer]).toEqual([
        'reply_must_start_untapped',
        'call_offer_must_start_untapped',
      ]);
    });
  });
});

describe('the asker’s taps on a reply', () => {
  const tapBoth = (person: TestPerson, replyId: string): Promise<unknown> =>
    asPersonInTest(db, person.id, (sql) =>
      sql.query(`update network.replies set helped_at = $1, talk_more_at = $1 where id = $2`, [
        NOW,
        replyId,
      ]),
    );

  it('lets the asker tap "This helped" and "Talk more", and notes who tapped', async () => {
    const { asker, helper, blockerId } = await buildHelpScenario();
    const replyId = await sendReply(db, helper, blockerId);

    await tapBoth(asker, replyId);

    expect(await savedValue('network.replies', 'helped_at', replyId)).toEqual(new Date(NOW));
    expect(await savedValue('network.replies', 'talk_more_by_person_id', replyId)).toBe(asker.id);
  });

  it('does not let a co-founder tap for the asker: the reply was shown to the asker only', async () => {
    const { coFounder, helper, blockerId } = await buildHelpScenario();
    const replyId = await sendReply(db, helper, blockerId);

    await tapBoth(coFounder, replyId);

    expect(await savedValue('network.replies', 'helped_at', replyId)).toBeNull();
    expect(await savedValue('network.replies', 'talk_more_at', replyId)).toBeNull();
  });

  it('does not let the helper mark their own reply as having helped', async () => {
    const { helper, blockerId } = await buildHelpScenario();
    const replyId = await sendReply(db, helper, blockerId);

    await asPersonInTest(db, helper.id, (sql) =>
      sql.query(`update network.replies set helped_at = $1 where id = $2`, [NOW, replyId]),
    );

    expect(await savedValue('network.replies', 'helped_at', replyId)).toBeNull();
  });

  it('records each tap once: a second press keeps the first time', async () => {
    const { asker, helper, blockerId } = await buildHelpScenario();
    const replyId = await sendReply(db, helper, blockerId);
    const later = addDays(new Date(NOW), 2).toISOString();
    const tap = (at: string | null): Promise<unknown> =>
      asPersonInTest(db, asker.id, (sql) =>
        sql.query(`update network.replies set helped_at = $1 where id = $2`, [at, replyId]),
      );

    await tap(NOW);
    await tap(later);
    await tap(null);

    expect(await savedValue('network.replies', 'helped_at', replyId)).toEqual(new Date(NOW));
  });

  it('gives the asker no way to change the facts of a reply', async () => {
    const { asker, helper, blockerId } = await buildHelpScenario();
    const replyId = await sendReply(db, helper, blockerId);

    const refusal = await refusalOf(
      asPersonInTest(db, asker.id, (sql) =>
        sql.query(`update network.replies set helper_id = $1 where id = $2`, [asker.id, replyId]),
      ),
    );
    const byTheJobs = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(`update network.replies set helper_id = $1 where id = $2`, [asker.id, replyId]),
      ),
    );

    expect([refusal, byTheJobs]).toEqual([NOT_PERMITTED, 'reply_is_locked']);
  });
});

describe('the asker’s taps on a call offer', () => {
  const answer = (person: TestPerson, callOfferId: string, value: string): Promise<unknown> =>
    asPersonInTest(db, person.id, (sql) =>
      sql.query(
        `update network.call_offers set did_talk_answer = $1, did_talk_answered_at = $2
         where id = $3`,
        [value, NOW, callOfferId],
      ),
    );

  const tapToBook = (person: TestPerson, callOfferId: string): Promise<unknown> =>
    asPersonInTest(db, person.id, (sql) =>
      sql.query(`update network.call_offers set booking_tapped_at = $1 where id = $2`, [
        NOW,
        callOfferId,
      ]),
    );

  it('asks "Did you talk?" only after a booking tap (G9, G10)', async () => {
    const { asker, helper, blockerId } = await buildHelpScenario();
    const callOfferId = await sendCallOffer(db, helper, blockerId);

    const refusal = await refusalOf(answer(asker, callOfferId, 'yes'));

    expect(refusal).toBe('call_offers_answer_needs_a_booking_tap');
  });

  it('takes the four answers of the spec and no other', async () => {
    const { asker, helper, blockerId } = await buildHelpScenario();
    const callOfferId = await sendCallOffer(db, helper, blockerId);
    await tapToBook(asker, callOfferId);

    const refusal = await refusalOf(answer(asker, callOfferId, 'maybe'));
    for (const value of ['not_yet', 'did_not_happen', 'yes', 'yes_it_helped']) {
      await answer(asker, callOfferId, value);
    }

    expect(refusal).toBe('call_offers_did_talk_answer_is_known');
    expect(await savedValue('network.call_offers', 'did_talk_answer', callOfferId)).toBe(
      'yes_it_helped',
    );
  });

  it('lets the helper see the answer but not give it, and a co-founder neither tap nor answer', async () => {
    const { asker, coFounder, helper, blockerId } = await buildHelpScenario();
    const callOfferId = await sendCallOffer(db, helper, blockerId);
    await tapToBook(coFounder, callOfferId);
    const tappedByCoFounder = await savedValue(
      'network.call_offers',
      'booking_tapped_at',
      callOfferId,
    );
    await tapToBook(asker, callOfferId);
    await answer(asker, callOfferId, 'not_yet');

    await answer(helper, callOfferId, 'yes_it_helped');
    await answer(coFounder, callOfferId, 'yes_it_helped');
    const seenByHelper = await countRowsAs(
      db,
      helper,
      'network.call_offers',
      `id = $1 and did_talk_answer = 'not_yet'`,
      [callOfferId],
    );

    expect(tappedByCoFounder).toBeNull();
    expect(seenByHelper).toBe(1);
  });
});

describe('what a reply or a call offer shares of the helper’s contact details (migration 0019)', () => {
  const NOTHING = { email: false, slack: false };

  /** The two columns of one row, read with row rules bypassed. */
  async function savedShares(table: string, id: string): Promise<unknown[]> {
    return [
      await savedValue(table, 'shares_email', id),
      await savedValue(table, 'shares_slack', id),
    ];
  }

  /** Tries to change what a row shares, as a person or as the jobs, and returns the refusal. */
  function changeShares(table: string, id: string, person: TestPerson | null): Promise<string> {
    // `table` is a literal written in the tests, never input.
    const statement = `update ${table} set shares_email = true, shares_slack = true where id = $1`;
    return refusalOf(
      person === null
        ? asServiceInTest(db, (sql) => sql.query(statement, [id]))
        : asPersonInTest(db, person.id, (sql) => sql.query(statement, [id])),
    );
  }

  it('shares both on a reply and a call offer that do not say: the rows sent before the choice existed', async () => {
    const { helper, blockerId } = await buildHelpScenario();

    const replyId = await sendReply(db, helper, blockerId);
    const callOfferId = await sendCallOffer(db, helper, blockerId);

    expect(await savedShares('network.replies', replyId)).toEqual([true, true]);
    expect(await savedShares('network.call_offers', callOfferId)).toEqual([true, true]);
  });

  it('lets a helper send a reply and a call offer that share nothing', async () => {
    const { helper, blockerId } = await buildHelpScenario();

    const replyId = await sendReply(db, helper, blockerId, NOW, NOTHING);
    const callOfferId = await sendCallOffer(db, helper, blockerId, NOW, NOTHING);

    expect(await savedShares('network.replies', replyId)).toEqual([false, false]);
    expect(await savedShares('network.call_offers', callOfferId)).toEqual([false, false]);
  });

  it('keeps one of the two when the helper shares only that one', async () => {
    const { helper, blockerId } = await buildHelpScenario();

    const replyId = await sendReply(db, helper, blockerId, NOW, { email: false, slack: true });

    expect(await savedShares('network.replies', replyId)).toEqual([false, true]);
  });

  it('never lets what a reply shares be changed: not by the helper, the asker or the jobs', async () => {
    const { asker, helper, blockerId } = await buildHelpScenario();
    const replyId = await sendReply(db, helper, blockerId, NOW, NOTHING);

    const refusals = [
      await changeShares('network.replies', replyId, helper),
      await changeShares('network.replies', replyId, asker),
      await changeShares('network.replies', replyId, null),
    ];

    expect(refusals).toEqual([NOT_PERMITTED, NOT_PERMITTED, 'reply_is_locked']);
    expect(await savedShares('network.replies', replyId)).toEqual([false, false]);
  });

  it('never lets what a call offer shares be changed: not by the helper, the asker or the jobs', async () => {
    const { asker, helper, blockerId } = await buildHelpScenario();
    const callOfferId = await sendCallOffer(db, helper, blockerId, NOW, NOTHING);

    const refusals = [
      await changeShares('network.call_offers', callOfferId, helper),
      await changeShares('network.call_offers', callOfferId, asker),
      await changeShares('network.call_offers', callOfferId, null),
    ];

    expect(refusals).toEqual([NOT_PERMITTED, NOT_PERMITTED, 'call_offer_is_locked']);
    expect(await savedShares('network.call_offers', callOfferId)).toEqual([false, false]);
  });

  it('does not let a shared detail be taken back either', async () => {
    const { helper, blockerId } = await buildHelpScenario();
    const replyId = await sendReply(db, helper, blockerId);

    const byTheJobs = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(`update network.replies set shares_email = false where id = $1`, [replyId]),
      ),
    );

    expect(byTheJobs).toBe('reply_is_locked');
    expect(await savedShares('network.replies', replyId)).toEqual([true, true]);
  });

  it('still records the asker’s taps on a reply and a call offer that share nothing', async () => {
    const { asker, helper, blockerId } = await buildHelpScenario();
    const replyId = await sendReply(db, helper, blockerId, NOW, NOTHING);
    const callOfferId = await sendCallOffer(db, helper, blockerId, NOW, NOTHING);

    await asPersonInTest(db, asker.id, async (sql) => {
      await sql.query(`update network.replies set helped_at = $1 where id = $2`, [NOW, replyId]);
      await sql.query(`update network.call_offers set booking_tapped_at = $1 where id = $2`, [
        NOW,
        callOfferId,
      ]);
    });

    expect(await savedValue('network.replies', 'helped_at', replyId)).toEqual(new Date(NOW));
    expect(await savedValue('network.call_offers', 'booking_tapped_at', callOfferId)).toEqual(
      new Date(NOW),
    );
    expect(await savedShares('network.replies', replyId)).toEqual([false, false]);
  });

  it('still needs an email address in the helper’s settings before any help is sent', async () => {
    const { blockerId } = await buildHelpScenario();
    const { founder: withoutSettings } = await insertCompanyWithFounder(db);

    const refusal = await refusalOf(sendReply(db, withoutSettings, blockerId, NOW, NOTHING));

    expect(refusal).toBe('helper_contact_details_missing');
  });
});

describe('asks', () => {
  it('are written by the digest job only', async () => {
    const { helper, blockerId } = await buildHelpScenario();

    const refusal = await refusalOf(
      asPersonInTest(db, helper.id, (sql) =>
        sql.query(
          `insert into network.asks (blocker_id, helper_id, week, asked_at)
           values ($1, $2, '2026-W47', $3)`,
          [blockerId, helper.id, NOW],
        ),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });

  it('put a blocker to a helper once (E4)', async () => {
    const { helper, blockerId } = await buildHelpScenario();
    await sendAsk(blockerId, helper);

    const refusal = await refusalOf(sendAsk(blockerId, helper));

    expect(refusal).toBe('asks_one_per_blocker_and_helper');
  });

  it('let the helper answer their own ask', async () => {
    const { helper, blockerId } = await buildHelpScenario();
    const askId = await sendAsk(blockerId, helper);

    await answerAsk(helper, askId, 'can_help');

    expect(await savedValue('network.asks', 'answer', askId)).toBe('can_help');
    expect(await savedValue('network.asks', 'answered_at', askId)).toEqual(new Date(NOW));
  });

  it('do not let anyone else answer it: not another founder, not the asker', async () => {
    const { asker, helper, blockerId } = await buildHelpScenario();
    const { founder: someoneElse } = await insertCompanyWithFounder(db);
    const askId = await sendAsk(blockerId, helper);

    await answerAsk(someoneElse, askId, 'can_help');
    await answerAsk(asker, askId, 'not_this_time');

    expect(await savedValue('network.asks', 'answer', askId)).toBe('none');
  });

  it('refuse a second, different answer once the helper said "I can help"', async () => {
    const { helper, blockerId } = await buildHelpScenario();
    const askId = await sendAsk(blockerId, helper);
    await answerAsk(helper, askId, 'can_help');

    const changedMind = await refusalOf(answerAsk(helper, askId, 'not_this_time'));
    const takenBack = await refusalOf(
      asPersonInTest(db, helper.id, (sql) =>
        sql.query(`update network.asks set answer = 'none', answered_at = null where id = $1`, [
          askId,
        ]),
      ),
    );

    expect([changedMind, takenBack]).toEqual(['ask_already_answered', 'ask_already_answered']);
  });

  it('treat the same answer again as harmless: the first time stands (H4)', async () => {
    const { helper, blockerId } = await buildHelpScenario();
    const askId = await sendAsk(blockerId, helper);
    const later = addDays(new Date(NOW), 3).toISOString();
    await answerAsk(helper, askId, 'not_this_time');

    await asPersonInTest(db, helper.id, (sql) =>
      sql.query(
        `update network.asks set answer = 'not_this_time', answered_at = $1 where id = $2`,
        [later, askId],
      ),
    );

    expect(await savedValue('network.asks', 'answered_at', askId)).toEqual(new Date(NOW));
  });

  it('let "Not this time" become "I can help" after signing in, and nothing else (H4)', async () => {
    const { helper, blockerId } = await buildHelpScenario();
    const askId = await sendAsk(blockerId, helper);
    await answerAsk(helper, askId, 'not_this_time');

    await answerAsk(helper, askId, 'can_help');

    expect(await savedValue('network.asks', 'answer', askId)).toBe('can_help');
  });

  it('never let the facts of an ask change, even for the jobs', async () => {
    const { helper, blockerId } = await buildHelpScenario();
    const { founder: someoneElse } = await insertCompanyWithFounder(db);
    const askId = await sendAsk(blockerId, helper);

    const refusal = await refusalOf(
      asServiceInTest(db, (sql) =>
        sql.query(`update network.asks set helper_id = $1 where id = $2`, [someoneElse.id, askId]),
      ),
    );

    expect(refusal).toBe('ask_is_locked');
  });
});

describe('been_there (spec 03 R1 to R4)', () => {
  const tap = (person: TestPerson, blockerId: string, topic: string, source = 'tapped') =>
    asPersonInTest(db, person.id, (sql) =>
      sql.query(
        `insert into network.been_there (person_id, topic_id, source, source_blocker_id, happened_at)
         values ($1, $2, $3, $4, $5)`,
        [person.id, topic, source, blockerId, NOW],
      ),
    );

  it('records "I’ve been through this" on another company’s shared blocker', async () => {
    const { helper, blockerId } = await buildHelpScenario();

    await tap(helper, blockerId, topicId);
    const rows = await asPersonInTest(db, helper.id, (sql) =>
      sql.query(`select topic_id, source, source_blocker_id from network.been_there`),
    );

    expect(rows).toEqual([{ topic_id: topicId, source: 'tapped', source_blocker_id: blockerId }]);
  });

  it('does not let a founder claim to have solved or replied', async () => {
    const { helper, blockerId } = await buildHelpScenario();

    const solved = await refusalOf(tap(helper, blockerId, topicId, 'solved'));
    const replied = await refusalOf(tap(helper, blockerId, topicId, 'replied'));

    expect([solved, replied]).toEqual([NOT_PERMITTED, NOT_PERMITTED]);
  });

  it('refuses a tap for a topic other than the blocker’s, and one on the founder’s own company’s blocker', async () => {
    const { coFounder, helper, blockerId } = await buildHelpScenario();
    const otherTopicId = await insertTopic(db);

    const wrongTopic = await refusalOf(tap(helper, blockerId, otherTopicId));
    const ownCompany = await refusalOf(tap(coFounder, blockerId, topicId));

    expect([wrongTopic, ownCompany]).toEqual([NOT_PERMITTED, NOT_PERMITTED]);
  });

  it('adds a "replied" record when a founder sends a reply or a call offer, once per topic', async () => {
    const { helper, blockerId } = await buildHelpScenario();

    await sendReply(db, helper, blockerId);
    await sendCallOffer(db, helper, blockerId);
    const rows = await asPersonInTest(db, helper.id, (sql) =>
      sql.query(`select topic_id, source, source_blocker_id from network.been_there`),
    );

    expect(rows).toEqual([{ topic_id: topicId, source: 'replied', source_blocker_id: blockerId }]);
  });

  it('lets a founder remove a record from their own list, and nobody else’s (R4)', async () => {
    const { helper, blockerId } = await buildHelpScenario();
    const { founder: someoneElse } = await insertCompanyWithFounder(db);
    await tap(helper, blockerId, topicId);
    const removeAll = (person: TestPerson): Promise<unknown> =>
      asPersonInTest(db, person.id, (sql) =>
        sql.query(`delete from network.been_there where person_id = $1`, [helper.id]),
      );

    await removeAll(someoneElse);
    const afterSomeoneElse = await countRowsAs(db, helper, 'network.been_there');
    await removeAll(helper);
    const afterOwner = await countRowsAs(db, helper, 'network.been_there');

    expect([afterSomeoneElse, afterOwner]).toEqual([1, 0]);
  });
});

describe('what the jobs keep', () => {
  it('allows one digest per founder per week, so a second run sends nothing (A4.4)', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    const claim = (week: string): Promise<unknown> =>
      asServiceInTest(db, (sql) =>
        sql.query(
          `insert into network.digests_sent (person_id, week, contents, sent_at)
           values ($1, $2, $3::jsonb, $4)`,
          [founder.id, week, JSON.stringify({ asks: 1, replies: 0 }), NOW],
        ),
      );

    await claim('2026-W47');
    const sameWeek = await refusalOf(claim('2026-W47'));
    await claim('2026-W48');

    expect(sameWeek).toBe('digests_sent_one_per_person_per_week');
  });

  it('flags a thing to Volta staff once (A4.8)', async () => {
    const subjectId = randomUUID();
    const flag = (kind: string): Promise<unknown> =>
      asServiceInTest(db, (sql) =>
        sql.query(
          `insert into network.flags_sent (kind, subject_id, sent_at) values ($1, $2, $3)`,
          [kind, subjectId, NOW],
        ),
      );

    await flag('blocker_open_too_long');
    const again = await refusalOf(flag('blocker_open_too_long'));
    const unknownKind = await refusalOf(flag('something_else'));

    expect([again, unknownKind]).toEqual([
      'flags_sent_one_per_kind_and_subject',
      'flags_sent_kind_is_known',
    ]);
  });

  it('gives no signed-in person a way to write a digest, a flag or a job run', async () => {
    const staff = await insertPerson(db, 'staff');

    const refusal = await refusalOf(
      asPersonInTest(db, staff.id, (sql) =>
        sql.query(`insert into network.job_runs (job_name, started_at) values ('flag_check', $1)`, [
          NOW,
        ]),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });
});

describe('the daily clean-up (spec 08 P2, ASSUMPTIONS G7)', () => {
  const closedAt = new Date(NOW);
  const runCleanUp = async (at: Date): Promise<unknown> => {
    const rows = await asServiceInTest(db, (sql) =>
      sql.query<{ counts: unknown }>(
        `select network.delete_expired_help_texts($1::timestamptz) as counts`,
        [at.toISOString()],
      ),
    );
    return firstRow(rows).counts;
  };

  /** A closed blocker with one reply and one call offer on it. */
  async function closedBlockerWithHelp(): Promise<{ replyId: string; callOfferId: string }> {
    const { asker, helper, blockerId } = await buildHelpScenario();
    const replyId = await sendReply(db, helper, blockerId);
    const callOfferId = await sendCallOffer(db, helper, blockerId);
    await setBlockerStatus(db, asker, { blocker_id: blockerId, status: 'solved' });
    return { replyId, callOfferId };
  }

  it('leaves the words alone until 30 days after the blocker closed', async () => {
    const { replyId, callOfferId } = await closedBlockerWithHelp();

    await runCleanUp(addDays(closedAt, 29));
    const kept = await asServiceInTest(db, async (sql) => [
      await countRows(sql, 'network.reply_texts', 'reply_id = $1', [replyId]),
      await countRows(sql, 'network.call_offer_details', 'call_offer_id = $1', [callOfferId]),
    ]);

    expect(kept).toEqual([1, 1]);
  });

  it('then deletes the words, keeps the facts, and notes when', async () => {
    const { replyId, callOfferId } = await closedBlockerWithHelp();
    const runAt = addDays(closedAt, 30);

    await runCleanUp(runAt);
    const left = await asServiceInTest(db, async (sql) => ({
      replyTexts: await countRows(sql, 'network.reply_texts', 'reply_id = $1', [replyId]),
      offerDetails: await countRows(sql, 'network.call_offer_details', 'call_offer_id = $1', [
        callOfferId,
      ]),
      replies: await countRows(sql, 'network.replies', 'id = $1', [replyId]),
      callOffers: await countRows(sql, 'network.call_offers', 'id = $1', [callOfferId]),
    }));

    expect(left).toEqual({ replyTexts: 0, offerDetails: 0, replies: 1, callOffers: 1 });
    expect(await savedValue('network.replies', 'text_deleted_at', replyId)).toEqual(runAt);
    expect(await savedValue('network.call_offers', 'details_deleted_at', callOfferId)).toEqual(
      runAt,
    );
  });

  it('gives the same result however many times it runs', async () => {
    const { replyId } = await closedBlockerWithHelp();
    const firstRunAt = addDays(closedAt, 31);

    await runCleanUp(firstRunAt);
    const secondRun = await runCleanUp(addDays(closedAt, 32));

    expect(secondRun).toMatchObject({ reply_texts_deleted: 0, call_offer_details_deleted: 0 });
    expect(await savedValue('network.replies', 'text_deleted_at', replyId)).toEqual(firstRunAt);
  });

  it('never touches the words on a blocker that is still open', async () => {
    const { helper, blockerId } = await buildHelpScenario();
    const replyId = await sendReply(db, helper, blockerId);

    await runCleanUp(addDays(closedAt, 400));
    const kept = await asServiceInTest(db, (sql) =>
      countRows(sql, 'network.reply_texts', 'reply_id = $1', [replyId]),
    );

    expect(kept).toBe(1);
  });

  it('does not let the helper write the words back after they were deleted', async () => {
    const { asker, helper, blockerId } = await buildHelpScenario();
    const replyId = await sendReply(db, helper, blockerId);
    const callOfferId = await sendCallOffer(db, helper, blockerId);
    await setBlockerStatus(db, asker, { blocker_id: blockerId, status: 'solved' });
    await runCleanUp(addDays(closedAt, 35));

    const textAgain = await refusalOf(
      asPersonInTest(db, helper.id, (sql) =>
        sql.query(`insert into network.reply_texts (reply_id, text) values ($1, $2)`, [
          replyId,
          REPLY_TEXT,
        ]),
      ),
    );
    const detailsAgain = await refusalOf(
      asPersonInTest(db, helper.id, (sql) =>
        sql.query(
          `insert into network.call_offer_details (call_offer_id, booking_url)
           values ($1, 'https://booking.example/mei')`,
          [callOfferId],
        ),
      ),
    );
    const left = await asServiceInTest(db, async (sql) => [
      await countRows(sql, 'network.reply_texts', 'reply_id = $1', [replyId]),
      await countRows(sql, 'network.call_offer_details', 'call_offer_id = $1', [callOfferId]),
    ]);

    expect([textAgain, detailsAgain]).toEqual(['help_text_closed', 'help_text_closed']);
    expect(left).toEqual([0, 0]);
  });

  it('takes no words for a reply once its blocker has closed, deleted yet or not', async () => {
    const { asker, helper, blockerId } = await buildHelpScenario();
    const replyId = randomUUID();
    // The fact alone: a reply whose text was never saved.
    await asPersonInTest(db, helper.id, (sql) =>
      sql.query(
        `insert into network.replies (id, blocker_id, helper_id, sent_at) values ($1, $2, $3, $4)`,
        [replyId, blockerId, helper.id, NOW],
      ),
    );
    await setBlockerStatus(db, asker, { blocker_id: blockerId, status: 'solved' });

    const refusal = await refusalOf(
      asPersonInTest(db, helper.id, (sql) =>
        sql.query(`insert into network.reply_texts (reply_id, text) values ($1, $2)`, [
          replyId,
          REPLY_TEXT,
        ]),
      ),
    );

    expect(refusal).toBe('help_text_closed');
  });

  it('can be run by the jobs only', async () => {
    const staff = await insertPerson(db, 'staff');

    const refusal = await refusalOf(
      asPersonInTest(db, staff.id, (sql) =>
        sql.query(`select network.delete_expired_help_texts($1::timestamptz)`, [NOW]),
      ),
    );

    expect(refusal).toBe(NOT_PERMITTED);
  });
});

describe('settings', () => {
  it('are created on first use with every digest part on, no directory choice, and the OS email', async () => {
    const { founder } = await insertCompanyWithFounder(db);

    const rows = await asPersonInTest(db, founder.id, (sql) =>
      sql.query(
        `select person_id, is_digest_on, is_replies_part_on, is_asks_part_on, is_thanks_part_on,
                is_status_part_on, email, slack_member_id, booking_url, video_url,
                directory_choice
         from network.ensure_my_settings()`,
      ),
    );

    expect(rows).toEqual([
      {
        person_id: founder.id,
        is_digest_on: true,
        is_replies_part_on: true,
        is_asks_part_on: true,
        is_thanks_part_on: true,
        is_status_part_on: true,
        email: founder.email,
        slack_member_id: null,
        booking_url: null,
        video_url: null,
        directory_choice: 'none',
      },
    ]);
  });

  it('keep what the founder changed when asked for again', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    await ensureSettings(db, founder);
    await asPersonInTest(db, founder.id, (sql) =>
      sql.query(
        `update network.network_settings
         set is_asks_part_on = false, slack_member_id = 'U1H63D8SZ'
         where person_id = $1`,
        [founder.id],
      ),
    );

    const rows = await asPersonInTest(db, founder.id, (sql) =>
      sql.query(`select is_asks_part_on, slack_member_id from network.ensure_my_settings()`),
    );

    expect(rows).toEqual([{ is_asks_part_on: false, slack_member_id: 'U1H63D8SZ' }]);
  });

  it('take a Slack member ID, never a display name, and only web links', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    await ensureSettings(db, founder);
    const change = (setClause: string): Promise<unknown> =>
      asPersonInTest(db, founder.id, (sql) =>
        sql.query(`update network.network_settings set ${setClause} where person_id = $1`, [
          founder.id,
        ]),
      );

    expect(await refusalOf(change(`slack_member_id = '@mei'`))).toBe(
      'network_settings_slack_member_id_format',
    );
    expect(await refusalOf(change(`booking_url = 'javascript:alert(1)'`))).toBe(
      'network_settings_booking_url_is_a_web_link',
    );
  });

  /** "Stop these emails", as the no-login email action saves it (spec 07 A1.3, A3.10). */
  const stopDigestFor = (person: TestPerson): Promise<unknown> =>
    asServiceInTest(db, (sql) =>
      sql.query(
        `insert into network.network_settings (person_id, is_digest_on) values ($1, false)
         on conflict (person_id) do update set is_digest_on = false`,
        [person.id],
      ),
    );

  it('let "Stop these emails" work for a founder who never opened Settings', async () => {
    const { founder } = await insertCompanyWithFounder(db);

    await stopDigestFor(founder);
    const stopped = await asServiceInTest(db, (sql) =>
      sql.query(`select is_digest_on, email from network.network_settings where person_id = $1`, [
        founder.id,
      ]),
    );
    const afterSigningIn = await asPersonInTest(db, founder.id, (sql) =>
      sql.query(`select is_digest_on, email, is_asks_part_on from network.ensure_my_settings()`),
    );

    // The jobs cannot read a person's email address, so the row starts without one...
    expect(stopped).toEqual([{ is_digest_on: false, email: null }]);
    // ...and gets it the next time the founder is signed in. The stop still stands.
    expect(afterSigningIn).toEqual([
      { is_digest_on: false, email: founder.email, is_asks_part_on: true },
    ]);
  });

  it('let "Stop these emails" switch off a digest whose other settings were already chosen', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    await ensureSettings(db, founder);
    await asPersonInTest(db, founder.id, (sql) =>
      sql.query(
        `update network.network_settings set is_thanks_part_on = false where person_id = $1`,
        [founder.id],
      ),
    );

    await stopDigestFor(founder);
    const rows = await asPersonInTest(db, founder.id, (sql) =>
      sql.query(`select is_digest_on, is_thanks_part_on, email from network.network_settings`),
    );

    expect(rows).toEqual([{ is_digest_on: false, is_thanks_part_on: false, email: founder.email }]);
  });

  it('do not count as contact details on file until they hold an email address (M4)', async () => {
    const { blockerId } = await buildHelpScenario();
    const { founder: stoppedOnly } = await insertCompanyWithFounder(db);
    await stopDigestFor(stoppedOnly);

    const beforeSigningIn = await refusalOf(sendReply(db, stoppedOnly, blockerId));
    await ensureSettings(db, stoppedOnly);
    const replyId = await sendReply(db, stoppedOnly, blockerId);

    expect(beforeSigningIn).toBe('helper_contact_details_missing');
    expect(replyId).toEqual(expect.any(String));
  });

  it('never lose their email address once a person has one', async () => {
    const { founder } = await insertCompanyWithFounder(db);
    const { founder: withoutRow } = await insertCompanyWithFounder(db);
    await ensureSettings(db, founder);

    const emptied = await refusalOf(
      asPersonInTest(db, founder.id, (sql) =>
        sql.query(`update network.network_settings set email = null where person_id = $1`, [
          founder.id,
        ]),
      ),
    );
    const createdWithout = await refusalOf(
      asPersonInTest(db, withoutRow.id, (sql) =>
        sql.query(`insert into network.network_settings (person_id) values ($1)`, [withoutRow.id]),
      ),
    );

    expect([emptied, createdWithout]).toEqual([NOT_PERMITTED, NOT_PERMITTED]);
  });

  it('give nothing to a founder who does not have the network', async () => {
    const { company } = await insertCompanyWithFounder(db);
    const notOnPilot = await insertPerson(db, 'founder', company, { onPilotList: false });

    const rows = await asPersonInTest(db, notOnPilot.id, (sql) =>
      sql.query(`select person_id from network.ensure_my_settings()`),
    );

    expect(rows).toEqual([]);
  });
});

describe('the pilot list (I3)', () => {
  it('is changed by Volta staff, and switches a founder’s access on and off', async () => {
    const { company } = await insertCompanyWithFounder(db);
    const founder = await insertPerson(db, 'founder', company, { onPilotList: false });
    const staff = await insertPerson(db, 'staff');
    const topicsSeen = (): Promise<number> => countRowsAs(db, founder, 'network.topics');

    const before = await topicsSeen();
    await asPersonInTest(db, staff.id, (sql) =>
      sql.query(`insert into network.pilot_list (person_id, added_at) values ($1, $2)`, [
        founder.id,
        NOW,
      ]),
    );
    const whileOn = await topicsSeen();
    await asPersonInTest(db, staff.id, (sql) =>
      sql.query(`delete from network.pilot_list where person_id = $1`, [founder.id]),
    );
    const after = await topicsSeen();

    expect(before).toBe(0);
    expect(whileOn).toBeGreaterThan(0);
    expect(after).toBe(0);
  });

  it('answers for any founder when the jobs ask, and for the caller when a person asks', async () => {
    const { company, founder: onPilot } = await insertCompanyWithFounder(db);
    const notOnPilot = await insertPerson(db, 'founder', company, { onPilotList: false });
    const hasNetwork = (sql: SqlExecutor, person: TestPerson): Promise<boolean> =>
      sql
        .query<{ has_network: boolean }>(`select network.person_has_network($1) as has_network`, [
          person.id,
        ])
        .then((rows) => firstRow(rows).has_network);

    const askedByTheJobs = await asServiceInTest(db, async (sql) => [
      await hasNetwork(sql, onPilot),
      await hasNetwork(sql, notOnPilot),
    ]);
    const jobsOwnAccess = await asServiceInTest(db, (sql) =>
      sql.query(`select network.has_network_access() as has_access`),
    );
    const askedByThemselves = await asPersonInTest(db, onPilot.id, (sql) =>
      hasNetwork(sql, onPilot),
    );

    expect(askedByTheJobs).toEqual([true, false]);
    // The jobs act for nobody, which is why they need the per-person question.
    expect(jobsOwnAccess).toEqual([{ has_access: false }]);
    expect(askedByThemselves).toBe(true);
  });

  it('is read in one place: no other function, row rule or view names it', async () => {
    const readers = await db.query<{ reader: string }>(
      `select 'function ' || p.proname as reader
       from pg_catalog.pg_proc p
       join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'network' and p.prosrc like '%pilot_list%'
       union all
       select 'row rule ' || pol.polname
       from pg_catalog.pg_policy pol
       where pol.polrelid <> 'network.pilot_list'::regclass
         and coalesce(pg_get_expr(pol.polqual, pol.polrelid), '')
             || coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), '') like '%pilot_list%'
       union all
       select 'view ' || v.viewname
       from pg_catalog.pg_views v
       where v.schemaname = 'network' and v.definition like '%pilot_list%'
       order by reader`,
    );

    expect(readers).toEqual([{ reader: 'function person_has_network' }]);
  });

  it('opens the network to every founder by changing that one function (I3)', async () => {
    // A database of its own: the change below would switch the pilot off for every other test.
    const openDb = await createTestDatabase();
    try {
      const { founder: listed } = await insertCompanyWithFounder(openDb);
      const { founder: reader } = await insertCompanyWithFounder(openDb);
      await openDb.query(`delete from network.pilot_list`);

      await openDb.query(
        `create or replace function network.person_has_network(p_person_id uuid)
         returns boolean language sql stable set search_path = '' as $$ select true $$`,
      );
      await asPersonInTest(openDb, listed.id, async (sql) => {
        await sql.query(`select person_id from network.ensure_my_settings()`);
        await sql.query(
          `update network.network_settings set directory_choice = 'listed' where person_id = $1`,
          [listed.id],
        );
      });
      const directory = await asPersonInTest(openDb, reader.id, (sql) =>
        sql.query(`select person_id from network.directory_entries`),
      );

      expect(directory).toEqual([{ person_id: listed.id }]);
    } finally {
      await openDb.close();
    }
  });

  it('cannot be joined by a founder on their own, nor changed by a coach', async () => {
    const { company } = await insertCompanyWithFounder(db);
    const founder = await insertPerson(db, 'founder', company, { onPilotList: false });
    const coach = await insertPerson(db, 'coach');
    const join = (asWhom: TestPerson): Promise<unknown> =>
      asPersonInTest(db, asWhom.id, (sql) =>
        sql.query(`insert into network.pilot_list (person_id, added_at) values ($1, $2)`, [
          founder.id,
          NOW,
        ]),
      );

    expect(await refusalOf(join(founder))).toBe(NOT_PERMITTED);
    expect(await refusalOf(join(coach))).toBe(NOT_PERMITTED);
  });
});
