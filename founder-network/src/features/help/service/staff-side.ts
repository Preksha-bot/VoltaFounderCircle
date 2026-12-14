/**
 * Volta staff's side of help (F14; ASSUMPTIONS G15; Laura 20 Nov, L2: "If you're using this
 * portal, I would say Volta is gonna see it"): the replies and call offers on one blocker, with
 * their words, for the blocker's page of the staff dashboard.
 *
 * This is the one place where a reply's words leave the two founders, and the only function of
 * this feature another feature may call to get them (privacy rule 4).
 *
 * Two locks, both of which must hold (spec 08 P12):
 * - the role is checked here first, so anyone who is not staff is refused before anything is read;
 * - everything is then read as the person (`asPerson`), never as the service, so the row rules on
 *   `network.reply_texts` and `network.call_offer_details` decide again in the database. They
 *   give the words to the staff role and to nobody else who could reach this function.
 *
 * When the two locks disagree (the caller arrived marked staff and the database says otherwise:
 * a fault in the app, or a role taken away while the page loads), the second lock's answer is
 * the same refusal as the first, `staff_only`. So the transaction that reads the words first
 * asks the database who it runs as. Without that, the row rules would hand back the facts with
 * the words hidden, which reads as a broken record and not as a refusal.
 */

import 'server-only';

import { asPerson } from '@/app-context/database';
import type { PersonContext } from '@/app-context/types';
import { readCurrentPerson } from '@/connections/os/os-data';
import type { SqlExecutor } from '@/db/types';
import { err, ok, type Result } from '@/lib/result';

import { helpError } from '../errors';
import {
  selectBlockerExists,
  selectCallOffersInFull,
  selectRepliesInFull,
  type StoredCallOfferInFull,
  type StoredReplyInFull,
} from '../repository';
import { getHelpInFullInputSchema } from '../schemas';
import type {
  CallOfferInFull,
  FounderIdentity,
  GetHelpInFullInput,
  HelpInFull,
  ReplyInFull,
} from '../types';

import {
  helpTextRetention,
  readFounderIdentities,
  readHelpText,
  toCallOfferContent,
  withKnownHelper,
} from './shared';

/** Everything read for a member of staff about one blocker, still as stored. */
interface StaffSideRows {
  readonly replies: readonly StoredReplyInFull[];
  readonly callOffers: readonly StoredCallOfferInFull[];
  readonly helpers: ReadonlyMap<string, FounderIdentity>;
}

/** What one transaction as the caller came back with: the rows, or which refusal applies. */
type StaffSideRead =
  | { readonly kind: 'read'; readonly rows: StaffSideRows }
  | { readonly kind: 'refused'; readonly reason: 'staff_only' | 'blocker_not_found' };

/**
 * Reads the help on one blocker in one transaction, as the caller.
 *
 * The database is asked first who the transaction runs as (`network.current_person`, the view
 * `network.my_role()` reads, which is what the row rules on the two words tables test). Anyone it
 * does not know as staff is refused here, before a fact is read: the row rules would give them
 * the facts without the words, or the words of their own conversation only.
 */
async function readStaffSide(sql: SqlExecutor, blockerId: string): Promise<StaffSideRead> {
  const caller = await readCurrentPerson(sql);
  if (caller?.role !== 'staff') return { kind: 'refused', reason: 'staff_only' };
  if (!(await selectBlockerExists(sql, blockerId))) {
    return { kind: 'refused', reason: 'blocker_not_found' };
  }
  const replies = await selectRepliesInFull(sql, blockerId);
  const callOffers = await selectCallOffersInFull(sql, blockerId);
  const helperIds = [...replies, ...callOffers].map((help) => help.helperId);
  const helpers = await readFounderIdentities(sql, helperIds);
  return { kind: 'read', rows: { replies, callOffers, helpers } };
}

function toReplyInFull(
  ctx: PersonContext,
  reply: StoredReplyInFull,
  helper: FounderIdentity,
): ReplyInFull {
  return {
    replyId: reply.replyId,
    helper,
    sentAt: reply.sentAt,
    text: readHelpText(ctx, reply.text, reply.replyId, reply.textDeletedAt),
    helpedAt: reply.helpedAt,
    talkMoreAt: reply.talkMoreAt,
  };
}

function toCallOfferInFull(
  ctx: PersonContext,
  offer: StoredCallOfferInFull,
  helper: FounderIdentity,
): CallOfferInFull {
  return {
    offerId: offer.offerId,
    helper,
    sentAt: offer.sentAt,
    content: toCallOfferContent(ctx, offer),
    bookingTappedAt: offer.bookingTappedAt,
    didTalkAnswer: offer.didTalkAnswer,
  };
}

/**
 * Loads every reply and call offer on one blocker, with the reply's words and the call offer's
 * details, for a person with the STAFF role (L2).
 *
 * WHO: Volta staff only. Called ONLY by `staff.getStaffBlocker`, for the page
 * `/staff/blockers/<blockerId>`. Not coaches (not decided: they are left out of the words), and
 * never a founder: a founder reads their own through `getHelpPage` and `getRepliesAndOffers`.
 *
 * Rules:
 * - Runs as the person (`asPerson`), never as the service: the row rules on
 *   `network.reply_texts` and `network.call_offer_details` let the staff role read every row and
 *   refuse a coach, so the database decides, whatever this function was told (spec 08 P12).
 * - The role is checked first, for a clear refusal. For anyone who is not staff nothing is read.
 * - The database is asked again, in the transaction that reads the words: a caller who arrives
 *   marked staff and is not staff to the database gets the same `staff_only`, never a throw and
 *   never the facts with the words left out (standards section 8: a refusal is a `Result`).
 * - Any blocker of the programme, open or closed, whatever its sharing choice (staff read every
 *   blocker: B14). A closed blocker's words are still shown until they are deleted: B13 hides
 *   conversations from a founder's past blockers, not from Volta.
 * - Read-only. Staff make no tap, send no reply and are shown no contact details: the hand-off
 *   to Slack or email is between the two founders, and the OS does not see it.
 * - The words are plain text (`HelpText` of kind `available`). After the 30-day clean-up the
 *   reply's `text`, and the offer's `content`, are of kind `deleted` with the date (spec 08 P2);
 *   `retention` holds the two numbers of the deletion wording (G5). A reply with no words, or an
 *   offer with no details, although none were deleted is of kind `missing`, logged by id: one
 *   broken record never keeps the page from loading.
 * - Names from the connection views (`readFounderNames`, `readCompanyProfiles`), one statement
 *   each. Oldest first, as on the dashboard row.
 * - Privacy rule 6: the words, a name and a link never go into a log line.
 *
 * Reasons: `staff_only` (code `not_allowed`): the caller is a coach or a founder, by the role
 * they arrived with or by the database's own answer.
 * `blocker_not_found` (code `not_found`): no such blocker, or `blockerId` is not an id.
 *
 * Uses (reads, as the person): `network.current_person`, `network.blockers`, `network.replies`,
 * `network.reply_texts`, `network.call_offers`, `network.call_offer_details`, the connection views. It does not call
 * `network.helper_contact()`, which answers the asker only.
 */
export async function getHelpInFullForStaff(
  ctx: PersonContext,
  input: GetHelpInFullInput,
): Promise<Result<HelpInFull>> {
  if (ctx.person.role !== 'staff') return err(helpError('staff_only'));
  const parsed = getHelpInFullInputSchema.safeParse(input);
  if (!parsed.success) return err(helpError('blocker_not_found'));

  const { blockerId } = parsed.data;
  const read = await asPerson(ctx, (sql) => readStaffSide(sql, blockerId));
  if (read.kind === 'refused') return err(helpError(read.reason));
  const { rows } = read;

  return ok({
    blockerId,
    replies: withKnownHelper(ctx, rows.replies, rows.helpers).map(({ help, helper }) =>
      toReplyInFull(ctx, help, helper),
    ),
    callOffers: withKnownHelper(ctx, rows.callOffers, rows.helpers).map(({ help, helper }) =>
      toCallOfferInFull(ctx, help, helper),
    ),
    retention: helpTextRetention(ctx),
  });
}
