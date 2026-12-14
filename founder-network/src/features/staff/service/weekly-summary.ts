/**
 * The weekly summary for Volta: once a week, ONE email with what needs attention, what happened
 * in the last 7 days, the dashboard's main numbers, the new topics waiting, and a link to the
 * staff dashboard (F14; connections C5, C6, C7; ASSUMPTIONS I7: Preksha, 11 Dec; I3; spec 07
 * A3.12, A4.4, A4.8).
 *
 * The daily flag email (I2; `./flag-check.ts`) is kept as it is: it tells staff about a
 * blocker's 30-day mark and a new topic the day they happen, each once. This email is the
 * round-up: it lists everything that is true NOW, flagged before or not.
 *
 * The check runs as the service, for the job runner alone. It writes one row a week in
 * `network.flags_sent` (kind `weekly_summary`, the ISO week as its subject; migration 0022).
 *
 * Privacy rule 6: a name, an address and a headline never go into a log line or into
 * `flags_sent`. A headline goes into the email and nowhere else. The email names nobody, so no
 * founder's or company's name is read for it at all.
 */

import 'server-only';

import { asService } from '@/app-context/database';
import type { AppContext } from '@/app-context/types';
import { readStaffPeople } from '@/connections/os/os-data';
import type { EmailMessage, EmailSendResult } from '@/connections/types';
import { isoWeekOf } from '@/features/matching';
import { listAllTopicsForJob } from '@/features/topics';
import { addDays } from '@/lib/clock';
import { STAFF_SUMMARY_PERIOD_DAYS } from '@/lib/limits';
import { errorKind } from '@/lib/logger';

import { buildStaffBlockerRows } from '../dashboard-view';
import {
  deleteFlags,
  insertFlags,
  selectFlaggedSubjectIds,
  selectLastDaysActivity,
  selectProgrammeHistory,
  type FlagSubject,
} from '../repository';
import { STAFF_DASHBOARD_PATH } from '../staff-addresses';
import type { StaffEmailParts } from '../staff-email';
import type { StaffWeeklySummaryCounts } from '../types';
import { buildWeeklySummaryEmail, type WeeklySummaryContent } from '../weekly-summary-email';
import { summariseBlockersForWeeklySummary } from '../weekly-summary-numbers';

import { dashboardNames } from './shared';
import { splitWaitingTopics, withSourceHeadlines } from './waiting-topics';

/** What a run of the weekly summary that sent nothing reports. */
const NOTHING_SENT: StaffWeeklySummaryCounts = {
  summariesSent: 0,
  blockersOpenTooLong: 0,
  newTopicsWaiting: 0,
  emailsSent: 0,
  emailsFailed: 0,
};

/**
 * Who one summary email goes to (I7): the one address in the app's settings, which may belong to
 * nobody the OS knows, or a person with the staff role, whose address the email connection holds.
 */
type SummaryAddressee =
  | { readonly kind: 'settings_address'; readonly address: string }
  | { readonly kind: 'staff_member'; readonly personId: string };

/** Everything a run found, before the week is claimed. */
interface SummaryFacts {
  readonly content: WeeklySummaryContent;
  readonly addressees: readonly SummaryAddressee[];
}

/** True when a run already holds this week's row: the week's summary was sent, or is being sent. */
async function isWeekClaimed(ctx: AppContext, claim: FlagSubject): Promise<boolean> {
  const claimed = await asService(ctx, (sql) =>
    selectFlaggedSubjectIds(sql, claim.kind, [claim.subjectId]),
  );
  return claimed.length > 0;
}

/**
 * Step 3 of the weekly summary: reads what the email says and who it goes to. One transaction, as
 * the service, after the topic list is read through the topics feature.
 *
 * The blockers are read with the statements the dashboard is built from and turned into the
 * dashboard's own rows (`buildStaffBlockerRows`), so every number is counted by the one rule of
 * `../blocker-categories.ts`. No name is handed to the rows: the email names nobody.
 */
async function findSummaryFacts(ctx: AppContext, now: Date): Promise<SummaryFacts> {
  const { newTopics: waitingNewTopics, subtopicsInPile } = splitWaitingTopics(
    await listAllTopicsForJob(ctx),
  );
  const { staffSummaryEmail } = ctx.config;

  return asService(ctx, async (sql) => {
    const rows = buildStaffBlockerRows(
      await selectProgrammeHistory(sql),
      dashboardNames([], []),
      now,
    );
    const lastDays = await selectLastDaysActivity(
      sql,
      addDays(now, -STAFF_SUMMARY_PERIOD_DAYS),
      now,
    );
    const newTopics = await withSourceHeadlines(sql, waitingNewTopics);
    const addressees: SummaryAddressee[] =
      staffSummaryEmail === null
        ? (await readStaffPeople(sql)).map((staffMember) => ({
            kind: 'staff_member',
            personId: staffMember.personId,
          }))
        : [{ kind: 'settings_address', address: staffSummaryEmail }];
    return {
      content: {
        asOf: now,
        ...summariseBlockersForWeeklySummary(rows),
        lastDays,
        newTopics,
        subtopicsInPile,
        dashboardUrl: `${ctx.config.appBaseUrl}${STAFF_DASHBOARD_PATH}`,
      },
      addressees,
    };
  });
}

/** The "To" of one summary email. Null when the sender knows no address for a staff member. */
async function toLineOf(
  ctx: AppContext,
  addressee: SummaryAddressee,
): Promise<Pick<EmailMessage, 'toPersonId' | 'toName' | 'toAddress'> | null> {
  if (addressee.kind === 'settings_address') {
    // I7: the address may belong to nobody the OS knows, so the email names no person.
    return { toPersonId: null, toName: null, toAddress: addressee.address };
  }
  const recipient = await ctx.connections.email.findRecipient(addressee.personId);
  return recipient === null
    ? null
    : { toPersonId: recipient.personId, toName: recipient.name, toAddress: recipient.address };
}

/**
 * Why a summary email did not go to an addressee although nothing threw: the sender knows no
 * address for the staff member, or it answered with anything but `sent`. A closed set of words,
 * safe to log.
 */
type SummaryEmailNotSentReason = 'no_address' | Exclude<EmailSendResult['status'], 'sent'>;

/** Who a log line is about: a closed-set word and, for a staff member, their id. Never an address. */
function addresseeLogFields(addressee: SummaryAddressee): {
  readonly addressee: SummaryAddressee['kind'];
  readonly personId: string | null;
} {
  return {
    addressee: addressee.kind,
    personId: addressee.kind === 'staff_member' ? addressee.personId : null,
  };
}

/**
 * Logs that one addressee was not sent the summary, so a count of `emailsFailed` can be traced
 * to a person and a cause. Privacy rule 6: who it was for as a closed-set word and an id, and a
 * closed-set reason. Never a name, an address, or the sender's own free-text reason.
 *
 * @returns false, the answer of a hand-over that did not happen.
 */
function summaryEmailNotSent(
  ctx: AppContext,
  addressee: SummaryAddressee,
  reason: SummaryEmailNotSentReason,
): false {
  ctx.logger.warn('staff.summary_email_not_sent', { ...addresseeLogFields(addressee), reason });
  return false;
}

/**
 * Hands one summary email to the email connection. Never throws: a sender that cannot be reached
 * is a failed hand-over, so the run can give its claim back.
 *
 * @returns true when the email was handed over.
 */
async function sendSummaryEmailTo(
  ctx: AppContext,
  addressee: SummaryAddressee,
  parts: StaffEmailParts,
): Promise<boolean> {
  try {
    const toLine = await toLineOf(ctx, addressee);
    if (toLine === null) return summaryEmailNotSent(ctx, addressee, 'no_address');
    const message: EmailMessage = {
      kind: 'staff_weekly_summary',
      ...toLine,
      fromAddress: ctx.config.emailFrom,
      ...parts,
      // Spec 07 A3.12: not a founder's email, so no unsubscribe header.
      headers: {},
    };
    const result = await ctx.connections.email.send(message);
    return result.status === 'sent' || summaryEmailNotSent(ctx, addressee, result.status);
  } catch (error) {
    // Privacy rule 6: who it was for as a closed-set word and an id, and the kind of error. Never
    // a name, an address or a message.
    ctx.logger.error('staff.weekly_summary_email_failed', {
      ...addresseeLogFields(addressee),
      errorKind: errorKind(error),
    });
    return false;
  }
}

/** Step 5 of the weekly summary: the same email to each addressee, outside a transaction. */
async function sendSummaryEmails(
  ctx: AppContext,
  addressees: readonly SummaryAddressee[],
  parts: StaffEmailParts,
): Promise<Pick<StaffWeeklySummaryCounts, 'emailsSent' | 'emailsFailed'>> {
  let emailsSent = 0;
  for (const addressee of addressees) {
    if (await sendSummaryEmailTo(ctx, addressee, parts)) emailsSent += 1;
  }
  return { emailsSent, emailsFailed: addressees.length - emailsSent };
}

/**
 * THE WEEKLY SUMMARY: tells Volta, in one email a week, what needs attention and what is going on
 * (I7: Preksha, 11 Dec; spec 07 A3.12, A4.4, A4.8).
 *
 * WHO: the job runner only (`jobs.runJob('staff_weekly_summary')`), which records the run. On the
 * timetable it runs on Monday at 13:00 UTC, the day before the weekly digest
 * (`supabase/scheduled-jobs.example.sql`). Runs as the service.
 *
 * Steps, in this order:
 * 1. When the off switch is set do nothing and return zero counts (I3).
 * 2. ONCE A WEEK: the week is the ISO week, in UTC, of `ctx.clock.now()` (`matching.isoWeekOf`).
 *    When `flags_sent` already holds the row of kind `weekly_summary` for it, send nothing and
 *    write nothing: a second run in the same week is safe.
 * 3. Read the facts, as they are at `ctx.clock.now()`:
 *    - every blocker of the programme, as the dashboard reads them, turned into the dashboard's
 *      rows. From them: the blockers open 30 days or more, oldest first (ALL of them, flagged by
 *      the daily email or not: this is a round-up), and the numbers of the dashboard's tiles
 *      (`countByCategory`). The two therefore equal the dashboard read at the same moment.
 *    - what happened in the 7 days before the run (`STAFF_SUMMARY_PERIOD_DAYS`): after
 *      `now - 7 days` and at or before `now`. Blockers posted, blockers closed by how they
 *      ended, blockers taken down (`network.blocker_removals`, reason `taken_down`), replies
 *      sent, call offers sent. Counts only.
 *    - every NEW topic waiting off the main list, each with the headline of the blocker it came
 *      from, and how many subtopics wait in the pile: found exactly as the flag check finds them
 *      (`./waiting-topics.ts`), without leaving out the ones staff were told about already.
 *    - who it goes to (I7): the ONE address in the app's settings (`config.staffSummaryEmail`,
 *      `STAFF_SUMMARY_EMAIL`), which may belong to nobody the OS knows. When none is set: every
 *      person with the staff role (`readStaffPeople`), with the address from
 *      `ctx.connections.email.findRecipient`, as the flag email. Never coaches.
 * 4. CLAIM FIRST: insert the week's `flags_sent` row
 *    (`on conflict on constraint flags_sent_one_per_kind_and_subject do nothing`), with
 *    `sent_at` from `ctx.clock.now()`. A run that did not insert the row sends nothing, so two
 *    runs at once send one summary.
 * 5. Send the email (kind `staff_weekly_summary`) to each addressee, outside any transaction. An
 *    addressee it did not go to is logged (`staff.summary_email_not_sent`: the id and `no_address`
 *    or the sender's result kind; `staff.weekly_summary_email_failed` when the sender threw).
 * 6. If the email reached nobody (no staff, no address, every hand-over failed), DELETE the row
 *    claimed in step 4, so a later run in the week tries again. The run then reports no summary.
 *
 * What the email says is in `../weekly-summary-email.ts`. It carries a blocker's headline and
 * topic and a topic's name, and never who posted a blocker, a founder's or a company's name, a
 * blocker's description or original text, a reply's words or a call offer's details (CONTRACTS,
 * position 20). No footer, no stop link and no unsubscribe header (spec 07 A3.12).
 *
 * @returns counts only (privacy rule 6).
 *
 * Reads: `network.blockers`, `network.outcomes`, `network.replies`, `network.call_offers` (the
 * facts, never the words), `network.blocker_removals`, `network.topics` (through `topics`),
 * `network.flags_sent`, `network.staff_people` (through `os-data.ts`).
 * Writes: `network.flags_sent`.
 */
export async function runStaffWeeklySummary(ctx: AppContext): Promise<StaffWeeklySummaryCounts> {
  if (!ctx.config.isNetworkEnabled) return NOTHING_SENT;
  const now = ctx.clock.now();
  const claim: FlagSubject = { kind: 'weekly_summary', subjectId: isoWeekOf(now) };
  if (await isWeekClaimed(ctx, claim)) return NOTHING_SENT;

  const facts = await findSummaryFacts(ctx, now);
  const claimed = await asService(ctx, (sql) => insertFlags(sql, [claim], now));
  if (claimed.length === 0) return NOTHING_SENT;

  const delivery = await sendSummaryEmails(
    ctx,
    facts.addressees,
    buildWeeklySummaryEmail(facts.content),
  );
  if (delivery.emailsSent === 0) {
    await asService(ctx, (sql) => deleteFlags(sql, claimed));
    return { ...NOTHING_SENT, ...delivery };
  }
  return {
    summariesSent: 1,
    blockersOpenTooLong: facts.content.blockersOpenTooLong.length,
    newTopicsWaiting: facts.content.newTopics.length,
    ...delivery,
  };
}
