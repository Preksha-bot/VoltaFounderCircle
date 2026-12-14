/**
 * The daily flag check: one email to each member of Volta staff about what needs them (F14;
 * connections C5, C7; spec 01 L-2; spec 02 A4.11; spec 07 A3.12, A4.7, A4.8, D7; ASSUMPTIONS I2,
 * I3, E10; Laura 20 Nov, L5; Laura's main list, 30 Nov).
 *
 * This feature is the ONLY writer of `network.flags_sent`. The check runs as the service, for
 * the job runner alone.
 *
 * Privacy rule 6: a name, an address and a headline never go into a log line or into
 * `flags_sent`. A headline goes into the email to staff and nowhere else.
 */

import 'server-only';

import { asService } from '@/app-context/database';
import type { AppContext } from '@/app-context/types';
import { readStaffPeople, type StaffPerson } from '@/connections/os/os-data';
import type { EmailMessage, EmailSendResult } from '@/connections/types';
import { lastDigestDueAt } from '@/features/digest';
import { isoWeekOf } from '@/features/matching';
import { listAllTopicsForJob } from '@/features/topics';
import { addDays } from '@/lib/clock';
import { BLOCKER_FLAG_AFTER_DAYS } from '@/lib/limits';
import { errorKind } from '@/lib/logger';

import { wholeDaysBetween } from '../days';
import {
  buildFlagEmail,
  type FlagEmailContent,
  type FlagEmailParts,
  type FlaggedNewTopic,
  type MissedDigest,
} from '../flag-email';
import {
  deleteFlags,
  hasSucceededDigestRunSince,
  insertFlags,
  selectFlaggedSubjectIds,
  selectUnflaggedBlockersOpenSince,
  type FlagSubject,
  type UnflaggedOpenBlocker,
} from '../repository';
import { STAFF_DASHBOARD_PATH } from '../staff-addresses';
import type { FlagCheckCounts } from '../types';

import { splitWaitingTopics, withSourceHeadlines } from './waiting-topics';

/** What a run of the flag check that had nothing to do reports. */
const NOTHING_FLAGGED: FlagCheckCounts = {
  blockersFlagged: 0,
  newTopicsFlagged: 0,
  digestsMissedFlagged: 0,
  emailsSent: 0,
  emailsFailed: 0,
};

/** Everything the flag check could tell staff about, before any of it is claimed. */
interface FlagCandidates {
  readonly blockers: readonly UnflaggedOpenBlocker[];
  /** New topics waiting off the main list, each with the headline of the blocker it came from. */
  readonly newTopics: readonly FlaggedNewTopic[];
  /** How many subtopics wait in the pile: counted in the email, never flagged one by one. */
  readonly subtopicsInPile: number;
  readonly missedDigest: MissedDigest | null;
  /** Who the email goes to: the people with the staff role (I2). Not coaches. */
  readonly staff: readonly StaffPerson[];
}

/** One `flags_sent` row to claim for each candidate. */
function subjectsOf(candidates: FlagCandidates): FlagSubject[] {
  const missedDigest: FlagSubject[] =
    candidates.missedDigest === null
      ? []
      : [{ kind: 'digest_missed', subjectId: candidates.missedDigest.week }];
  return [
    ...candidates.blockers.map((blocker): FlagSubject => ({
      kind: 'blocker_open_too_long',
      subjectId: blocker.blockerId,
    })),
    ...candidates.newTopics.map((newTopic): FlagSubject => ({
      kind: 'new_topic',
      subjectId: newTopic.topic.id,
    })),
    ...missedDigest,
  ];
}

/**
 * Step 2 of the flag check: finds what is new, leaving out everything staff were already told
 * about, counts the pile, and reads who the email goes to. One transaction, as the service.
 */
async function findFlagCandidates(ctx: AppContext, now: Date): Promise<FlagCandidates> {
  const { newTopics: waitingNewTopics, subtopicsInPile } = splitWaitingTopics(
    await listAllTopicsForJob(ctx),
  );
  const digestDueAt = lastDigestDueAt(now);
  const digestWeek = isoWeekOf(digestDueAt);

  return asService(ctx, async (sql) => {
    const blockers = await selectUnflaggedBlockersOpenSince(
      sql,
      addDays(now, -BLOCKER_FLAG_AFTER_DAYS),
    );
    const flaggedTopicIds = new Set(
      await selectFlaggedSubjectIds(
        sql,
        'new_topic',
        waitingNewTopics.map((topic) => topic.id),
      ),
    );
    const newTopics = await withSourceHeadlines(
      sql,
      waitingNewTopics.filter((topic) => !flaggedTopicIds.has(topic.id)),
    );
    const hasDigestRun = await hasSucceededDigestRunSince(sql, digestDueAt);
    const flaggedWeeks = await selectFlaggedSubjectIds(sql, 'digest_missed', [digestWeek]);
    const isDigestMissed = !hasDigestRun && flaggedWeeks.length === 0;
    return {
      blockers,
      newTopics,
      subtopicsInPile,
      missedDigest: isDigestMissed ? { week: digestWeek, dueAt: digestDueAt } : null,
      staff: await readStaffPeople(sql),
    };
  });
}

/**
 * The one string a flag is known by in a set. The kind comes first and is a closed-set word with
 * no colon in it, so two different flags never share a key, whatever the subject's id holds.
 */
function flagKey(kind: FlagSubject['kind'], subjectId: string): string {
  return `${kind}:${subjectId}`;
}

/**
 * Keeps only what THIS run claimed: a flag another run claimed first is not sent again.
 *
 * Cost: O(n + m) for n candidates and m claimed flags. The claimed flags go into a set once and
 * each candidate is one look-up. (Scanning the claimed list for every candidate was O(n · m).)
 */
function keepClaimed(
  candidates: FlagCandidates,
  claimed: readonly FlagSubject[],
  now: Date,
  dashboardUrl: string,
): FlagEmailContent {
  const claimedKeys = new Set(claimed.map((flag) => flagKey(flag.kind, flag.subjectId)));
  const isClaimed = (kind: FlagSubject['kind'], subjectId: string): boolean =>
    claimedKeys.has(flagKey(kind, subjectId));
  const { missedDigest } = candidates;
  return {
    blockers: candidates.blockers
      .filter((blocker) => isClaimed('blocker_open_too_long', blocker.blockerId))
      .map((blocker) => ({
        headline: blocker.headline,
        topic: blocker.topic,
        daysOpen: wholeDaysBetween(blocker.postedAt, now),
      })),
    newTopics: candidates.newTopics.filter((newTopic) => isClaimed('new_topic', newTopic.topic.id)),
    subtopicsInPile: candidates.subtopicsInPile,
    missedDigest:
      missedDigest !== null && isClaimed('digest_missed', missedDigest.week) ? missedDigest : null,
    dashboardUrl,
  };
}

/** How the hand-over of the flag email went, across every staff member. */
interface FlagEmailDelivery {
  readonly emailsSent: number;
  readonly emailsFailed: number;
}

/**
 * Why a flag email did not go to a staff member although nothing threw: the sender knows no
 * address for them, or it answered with anything but `sent`. A closed set of words, safe to log.
 */
type FlagEmailNotSentReason = 'no_address' | Exclude<EmailSendResult['status'], 'sent'>;

/**
 * Logs that one staff member was not sent the flag email, so a count of `emailsFailed` can be
 * traced to a person and a cause. Privacy rule 6: the id and a closed-set word. Never a name, an
 * address, or the sender's own free-text reason, which is not ours to vouch for.
 *
 * @returns false, the answer of a hand-over that did not happen.
 */
function flagEmailNotSent(
  ctx: AppContext,
  staffMember: StaffPerson,
  reason: FlagEmailNotSentReason,
): false {
  ctx.logger.warn('staff.flag_email_not_sent', { personId: staffMember.personId, reason });
  return false;
}

/**
 * Hands one flag email to the email connection for one staff member. Never throws: a sender
 * that cannot be reached is a failed hand-over, so the run can give its claim back.
 *
 * Only the hand-over is inside the catch-all. The email itself is built by the caller, once, so
 * a bug in building it rises as a bug and is not mistaken for a sender that failed.
 *
 * @param parts the email, the same for every staff member.
 * @returns true when the email was handed over.
 */
async function sendFlagEmailTo(
  ctx: AppContext,
  staffMember: StaffPerson,
  parts: FlagEmailParts,
): Promise<boolean> {
  try {
    const recipient = await ctx.connections.email.findRecipient(staffMember.personId);
    if (recipient === null) return flagEmailNotSent(ctx, staffMember, 'no_address');
    const message: EmailMessage = {
      kind: 'staff_flag',
      toPersonId: recipient.personId,
      toName: recipient.name,
      toAddress: recipient.address,
      fromAddress: ctx.config.emailFrom,
      ...parts,
      // Spec 07 A3.12: not a founder's email, so no unsubscribe header.
      headers: {},
    };
    const result = await ctx.connections.email.send(message);
    return result.status === 'sent' || flagEmailNotSent(ctx, staffMember, result.status);
  } catch (error) {
    // Privacy rule 6: the id and the kind of error, never a name, an address or a message.
    ctx.logger.error('staff.flag_email_failed', {
      personId: staffMember.personId,
      errorKind: errorKind(error),
    });
    return false;
  }
}

/** Step 5 of the flag check: ONE email to each person with the staff role, outside a transaction. */
async function sendFlagEmails(
  ctx: AppContext,
  staff: readonly StaffPerson[],
  parts: FlagEmailParts,
): Promise<FlagEmailDelivery> {
  let emailsSent = 0;
  for (const staffMember of staff) {
    if (await sendFlagEmailTo(ctx, staffMember, parts)) emailsSent += 1;
  }
  return { emailsSent, emailsFailed: staff.length - emailsSent };
}

/**
 * THE DAILY FLAG CHECK: tells Volta staff, in one email each, about what needs them (I2; spec 01
 * L-2; spec 02 A4.11; spec 07 A3.12, A4.7, A4.8, D7).
 *
 * WHO: the job runner only (`jobs.runJob('flag_check')`), which records the run. Runs as the
 * service.
 *
 * Steps, in this order:
 * 1. When the off switch is set do nothing and return zero counts (I3).
 * 2. Find what is new, leaving out everything that already has a `flags_sent` row:
 *    - `blocker_open_too_long`: every open blocker posted 30 days or more before
 *      `ctx.clock.now()`, whatever its sharing choice. One flag per blocker, ever (I2).
 *      `subject_id` is the blocker's id. E10: this is also how Volta hears that nobody could be
 *      asked.
 *    - `new_topic`: every NEW topic waiting off the main list (30 Nov;
 *      `topics.listAllTopicsForJob`): a row of origin `added`, active, not listed, whose topic
 *      (broad name) is not a topic of the main list ("Something else" aside). `subject_id` is the row's id. It is in use on its
 *      blocker already; the email asks staff to add it to the main list, rename it or merge it
 *      (D5, D6; L5). A row is flagged once, ever, even if it later waits again.
 *    - The SUBTOPIC PILE (every other waiting row) is not flagged: it is counted, and the count
 *      rides in an email sent for something else. It is never the reason for an email, so staff
 *      are not written to every day while the pile is not empty.
 *    - `digest_missed`: the weekly digest that was last due (`digest.lastDigestDueAt(now)`) when
 *      no `job_runs` row of `weekly_digest` with status `succeeded` started at or after that
 *      moment (spec 07 A4.7). `subject_id` is that moment's ISO week (`matching.isoWeekOf`).
 * 3. Nothing new: send nothing and write nothing.
 * 4. CLAIM FIRST: insert one `flags_sent` row per new flag in one transaction
 *    (`on conflict on constraint flags_sent_one_per_kind_and_subject do nothing`), with
 *    `sent_at` from `ctx.clock.now()`. Only flags whose row this run inserted go in the email,
 *    so staff are never told twice (spec 07 A4.8).
 * 5. Send ONE email (kind `staff_flag`) to each person with the staff role (`readStaffPeople`),
 *    with the address from `ctx.connections.email.findRecipient`, outside any transaction. Not
 *    to coaches (I2). The email is built ONCE for all of them (O(n) for n flags, not O(staff · n)),
 *    before the first hand-over and outside its catch-all: a bug in building it fails the run,
 *    which the job runner records, and is never counted as a hand-over that failed. A staff
 *    member the email did not go to is logged (`staff.flag_email_not_sent`: the id and
 *    `no_address` or the sender's result kind; `staff.flag_email_failed` when the sender threw).
 * 6. If the email reached nobody (no staff, no address, every hand-over failed), DELETE the rows
 *    claimed in step 4, so tomorrow's run tries again. The run then reports nothing as flagged.
 *
 * What the email says:
 * - per blocker: its headline, its topic, how many days it has been open, and a link to
 *   `/staff/dashboard`. Not who posted it: the dashboard says, behind sign-in.
 * - per new topic: "Topic › Subtopic", and the blocker it came from: that blocker's headline as
 *   shared with Volta (the earliest blocker posted under the topic, read as the service with the
 *   statement of `docs/database.md`, section 8; staff may read every blocker). Not who posted
 *   it. Then the link to `/staff/dashboard`, where the "New topics" section adds it to the list,
 *   renames or merges it.
 * - the pile: one line, "{N} new subtopics are in the pile on the dashboard", when N is above 0.
 * - a missed digest: the week it was due.
 * - Spec 07 A3.12: no footer, no stop link and no unsubscribe header: it is not a founder's
 *   email.
 * - The "possible duplicate" mark beside a new topic (spec 06 D3.4) is not built.
 *
 * @returns counts only (privacy rule 6).
 *
 * Reads: `network.blockers` (the open ones, and the headline each new topic came from),
 * `network.topics` (through `topics`), `network.job_runs`, `network.flags_sent`,
 * `network.staff_people` (through `os-data.ts`).
 * Writes: `network.flags_sent`.
 */
export async function runFlagCheck(ctx: AppContext): Promise<FlagCheckCounts> {
  if (!ctx.config.isNetworkEnabled) return NOTHING_FLAGGED;
  const now = ctx.clock.now();

  const candidates = await findFlagCandidates(ctx, now);
  const subjects = subjectsOf(candidates);
  if (subjects.length === 0) return NOTHING_FLAGGED;

  const claimed = await asService(ctx, (sql) => insertFlags(sql, subjects, now));
  if (claimed.length === 0) return NOTHING_FLAGGED;

  const dashboardUrl = `${ctx.config.appBaseUrl}${STAFF_DASHBOARD_PATH}`;
  const content = keepClaimed(candidates, claimed, now, dashboardUrl);
  const delivery = await sendFlagEmails(ctx, candidates.staff, buildFlagEmail(content));
  if (delivery.emailsSent === 0) {
    await asService(ctx, (sql) => deleteFlags(sql, claimed));
    return { ...NOTHING_FLAGGED, ...delivery };
  }
  return {
    blockersFlagged: content.blockers.length,
    newTopicsFlagged: content.newTopics.length,
    digestsMissedFlagged: content.missedDigest === null ? 0 : 1,
    ...delivery,
  };
}
