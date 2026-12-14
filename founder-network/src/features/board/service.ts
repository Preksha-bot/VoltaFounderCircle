/**
 * The board's use cases (F5, F6, F12, F13; spec 01 a.4; spec 03 A1, A3, A5).
 *
 * Rules that hold for every function in this file:
 * - Everything runs as the person (`asPerson`), so the row rules decide what comes back. A
 *   founder without the network gets empty lists. The one exception is
 *   `findSharedBlockersForJob`, which the digest feature calls as the service (the weekly job
 *   and the no-login Confirm page).
 * - Privacy rules 1 and 2: other founders' blockers are read from `network.shared_blockers`,
 *   never from `network.blockers` (`./repository.ts` says how the founder's own company is left
 *   out without reading it).
 * - Reads return plain values: nothing a person does can make them fail. What a read is given
 *   is tidied first (`./schemas.ts`), so an id that cannot be an id is left out, not refused.
 *   Writes return a `Result`.
 * - This feature writes TWO tables: `network.been_there` (a `tapped` row, and deleting the
 *   founder's own rows) and `network.answer_helpful_marks` ("This helped" on an answer, F7).
 * - No function here logs anything: a headline, a name and a search are all text (privacy
 *   rule 6).
 */

import 'server-only';

import { accessError, checkAccess } from '@/app-context/access';
import { asPerson, asService } from '@/app-context/database';
import type { AppContext, PersonContext } from '@/app-context/types';
import { findTopicById, type Topic } from '@/features/topics';
import { appError, databaseRuleBroken, type AppError } from '@/lib/errors';
import { err, ok, type Result } from '@/lib/result';

import { groupBeenThereByTopic } from './been-there-list';
import { boardCopy } from './copy';
import { NETWORK_PATH } from './network-addresses';
import {
  countBeenThereCards,
  deleteBeenThereForTopic,
  deleteHelpfulMark,
  insertBeenThereTap,
  insertHelpfulMark,
  selectAnswersForFindHelp,
  selectBeenThereRecords,
  selectBestAnswers,
  selectBoardCards,
  selectDirectoryEntries,
  selectHelpfulCount,
  selectSharedAnswers,
  selectSharedBlockersByIds,
  selectTopicIdAfterMerge,
  type HelpfulMarkTarget,
  type TappedCard,
} from './repository';
import {
  bestAnswersInputSchema,
  markAnswerHelpfulInputSchema,
  searchSharedAnswersInputSchema,
  sharedBlockersForJobInputSchema,
  tapBeenThereInputSchema,
} from './schemas';
import type {
  AnswerHelpfulMarkSaved,
  BeenThereRemoval,
  BeenThereTapResult,
  BeenThereTopic,
  BestAnswersForTopic,
  BestAnswersInput,
  DirectoryEntry,
  FindHelpList,
  HelpBoard,
  MarkAnswerHelpfulInput,
  NetworkMenuItemView,
  RemoveBeenThereInput,
  SearchSharedAnswersInput,
  SharedAnswer,
  SharedAnswerSearch,
  SharedBlockerCard,
  SharedBlockersForJobInput,
  TapBeenThereInput,
} from './types';

/** One token for "closed", "Only Volta", "our own" and "unknown": none can be told apart. */
const BLOCKER_NOT_FOUND = appError(
  'not_found',
  'blocker_not_found',
  boardCopy.errors.blockerNotFound,
);

/** The database's token for a been-there row under a topic that was merged away (L5). */
const TOPIC_WAS_MERGED = 'topic_was_merged';

/**
 * A tap that landed in the same moment as a merge of the card's topic (Laura 20 Nov, L5). The
 * card is still on the board, under the topic it was merged into, so a second tap works.
 */
const TOPIC_JUST_CHANGED = appError(
  'conflict',
  TOPIC_WAS_MERGED,
  boardCopy.errors.topicJustChanged,
);

/** "This helped" on an answer Find help does not hold (an unknown id). */
const ANSWER_NOT_FOUND = appError('not_found', 'answer_not_found', boardCopy.errors.answerNotFound);

/** F7: "This helped" on an answer from the founder's own company. The page shows no button. */
const OWN_COMPANYS_ANSWER = appError(
  'not_allowed',
  'own_company_answer',
  boardCopy.errors.ownCompanyAnswer,
);

/** The refusal for each answer a "This helped" write could not use. */
const HELPFUL_MARK_REFUSALS: Readonly<
  Record<Exclude<HelpfulMarkTarget, 'other_company'>, AppError>
> = {
  not_found: ANSWER_NOT_FOUND,
  own_company: OWN_COMPANYS_ANSWER,
};

/**
 * Loads the "How can I help?" tab: other founders' shared, open blockers, in two groups.
 *
 * WHO: a founder who has the network. For staff and coaches it is empty by the row rules (they
 * can read every blocker, so the "not ours" test hides them all: `docs/database.md`, section 8).
 *
 * Rules:
 * - F1, spec 03 R19 to R21: `beenThere` holds blockers whose specific topic is on the viewer's
 *   been-there list (any source); `rest` holds the others. Both newest `shared_on` first, then
 *   by `blocker_id`. Nothing else orders a day (G16).
 * - Spec 03 R22, R27, R28: no group for blockers without a reply, no filter, no sort control.
 * - Spec 06 M3 applied to the board: the founder's own company's blockers are left out.
 * - Privacy rule 2: `author` is `named` only when the shared row carries a name and a company.
 *
 * Uses: `network.shared_blockers`, `network.been_there`, `network.topics` (reads).
 */
export async function getHelpBoard(ctx: PersonContext): Promise<HelpBoard> {
  const cards = await asPerson(ctx, (sql) => selectBoardCards(sql, ctx.person.personId));
  // The statement orders the cards; splitting them keeps that order inside each group.
  return {
    beenThere: cards.filter((entry) => entry.isBeenThere).map((entry) => entry.card),
    rest: cards.filter((entry) => !entry.isBeenThere).map((entry) => entry.card),
  };
}

/**
 * Counts the "You've been there" group without loading the cards: the number on the tab, on the
 * menu item and on the dashboard card (F2; spec 03 R23, R29).
 *
 * WHO: any signed-in person. 0 for anyone who is not a founder with the network.
 *
 * It always equals `(await getHelpBoard(ctx)).beenThere.length`: both statements are built from
 * the same three conditions in `./repository.ts`.
 *
 * Uses: `network.shared_blockers`, `network.been_there` (reads).
 */
export function countBeenThereBlockers(ctx: PersonContext): Promise<number> {
  return asPerson(ctx, (sql) => countBeenThereCards(sql, ctx.person.personId));
}

/**
 * "I've been through this" on a board card: records that the founder has been through that
 * card's topic (spec 03 R2 iv, R26; F3). The card then belongs to the top group.
 *
 * WHO: a founder who has the network.
 *
 * Rules:
 * - One statement: a `tapped` row with the card's topic and `source_blocker_id` (E7 rule 5),
 *   `happened_at` from `ctx.clock.now()`, `on conflict … do nothing`. Safe to press twice: a
 *   repeat returns `wasNew: false`.
 * - The topic is read from the shared row, never taken from the page.
 * - The card must be one the board shows this founder: open, shared, and not their own
 *   company's.
 * - Laura 20 Nov, L5: the row is saved under the topic the card has NOW, so after Volta staff
 *   merged its topic into another the tap counts for the topic it was merged into. Nothing is
 *   ever saved under a topic that was merged away: the database refuses it.
 *
 * Reasons:
 * - `blocker_not_found` (code `not_found`): the board shows this founder no such card (closed,
 *   Only Volta, their own company's, or unknown: one token for all four).
 * - `topic_was_merged` (code `conflict`): the card's topic was merged into another in the very
 *   moment of the tap. Nothing was saved; a second tap works.
 *
 * Writes: `network.been_there`.
 */
export async function tapBeenThere(
  ctx: PersonContext,
  input: TapBeenThereInput,
): Promise<Result<BeenThereTapResult>> {
  const parsed = tapBeenThereInputSchema.safeParse(input);
  // Something that is not a uuid cannot be a card's id; the database would raise on it.
  if (!parsed.success) return err(BLOCKER_NOT_FOUND);

  const tap = {
    personId: ctx.person.personId,
    blockerId: parsed.data.blockerId,
    happenedAt: ctx.clock.now(),
  };
  let tapped: TappedCard | null;
  try {
    tapped = await asPerson(ctx, (sql) => insertBeenThereTap(sql, tap));
  } catch (error) {
    if (databaseRuleBroken(error) === TOPIC_WAS_MERGED) return err(TOPIC_JUST_CHANGED);
    throw error;
  }
  return tapped === null ? err(BLOCKER_NOT_FOUND) : ok(tapped);
}

/**
 * Lists the topics the founder has been through, for their list in Settings (spec 03 R4).
 *
 * WHO: a founder who has the network (their own rows only, by the row rule).
 *
 * One entry per topic, with every source they have for it (strongest first: E5). A topic that
 * was later hidden from the pick list is still shown.
 *
 * Not in the drafts: the order of the list. It follows the topic list's own fixed order, so a
 * topic keeps its place however the founder came to it.
 *
 * Uses: `network.been_there`, `network.topics` (reads).
 */
export async function listMyBeenThere(ctx: PersonContext): Promise<BeenThereTopic[]> {
  const records = await asPerson(ctx, (sql) => selectBeenThereRecords(sql, ctx.person.personId));
  return groupBeenThereByTopic(records);
}

/**
 * Takes one topic off the founder's been-there list (spec 03 R4; F3: this is how an "I've been
 * through this" tap is undone).
 *
 * WHO: a founder who has the network, for their own list.
 *
 * Rules:
 * - Deletes every record the founder has for the topic, whatever its source: the list shows a
 *   topic once, so removing it removes all of it. They are then no longer asked about it.
 * - Safe to press twice: a repeat returns `removedCount: 0`, as does a topic that was never on
 *   the list. No refusal is possible here; the `Result` is the contract's shape for a write.
 * - Not in the drafts: a later solved blocker, reply or tap on the topic puts it back
 *   (CONTRACTS section 7, position 26).
 *
 * Writes: `network.been_there` (delete).
 */
export async function removeBeenThere(
  ctx: PersonContext,
  input: RemoveBeenThereInput,
): Promise<Result<BeenThereRemoval>> {
  const removedCount = await asPerson(ctx, (sql) =>
    deleteBeenThereForTopic(sql, ctx.person.personId, input.topicId),
  );
  return ok({ removedCount });
}

/**
 * Searches the shared "What helped?" lines: the "Find help" tab (spec 01 P-9, K-1).
 *
 * WHO: a founder who has the network.
 *
 * Rules:
 * - With words: `search @@ websearch_to_tsquery('english', $1)`. With a topic: that specific
 *   topic only. With neither: every shared answer. Blank words count as none.
 * - `topicId` comes from the page's address (`?topic=`), so it is checked against the topic
 *   list before it is used: an id that is not on the list is ignored, and `topic` is then null.
 *   A topic that was later hidden from the pick list still counts: its answers stay (P-9).
 * - Laura 20 Nov, L5: an id of a topic that Volta staff merged into another is read as the
 *   topic it was merged into, where its answers now are. `topic` is then that topic. Not in the
 *   drafts: the simpler reading, "no topic chosen", would show every answer to a founder who
 *   followed "See all answers on this topic" from a page left open across the merge.
 * - F4: newest `shared_on` first, then `outcome_id`. At most 50. "Most helpful first" is not
 *   built (CONTRACTS section 6): since 30 Nov "This helped" is recorded (F7), and Preksha kept
 *   the order newest first all the same.
 * - The founder's own company's answers ARE included here; only the two on their own blocker
 *   card leave them out (F4; CONTRACTS section 7, position 25).
 * - Spec 03 R45: the page pre-fills the topic only when it was opened with `?topic=`.
 *
 * Uses: `network.shared_answers`, `network.topics` (reads). Never `network.outcomes`: an answer
 * has no author to show.
 */
export async function searchSharedAnswers(
  ctx: PersonContext,
  input: SearchSharedAnswersInput,
): Promise<SharedAnswerSearch> {
  const { query, topicId } = searchSharedAnswersInputSchema.parse(input);
  const topic = topicId === null ? null : await findTopicForFilter(ctx, topicId);
  const answers = await asPerson(ctx, (sql) =>
    selectSharedAnswers(sql, { words: query, topicId: topic?.id ?? null }),
  );
  return { answers, topic };
}

/**
 * Loads Find help as the browser searches it (Preksha, 30 Nov): every shared answer, newest
 * first, up to `MAX_ANSWERS_FOR_FIND_HELP`, and the subtopic the address's `?topic=` stands for.
 * The founder's words are matched in the browser as they type (`FindHelpSearch`), so no search
 * is sent and nothing of it is logged.
 *
 * WHO: a founder who has the network.
 *
 * Rules:
 * - Those of `searchSharedAnswers` for the topic (checked against the topic list, a merged topic
 *   read as the one it was merged into) and for which answers are included and their order.
 * - F7 ("This helped", Preksha 30 Nov): each answer carries how many founders marked it, read
 *   in the same statement as the answers (no query per answer). An answer from the founder's
 *   own company is `own_company` (the count, no button); any other is `can_mark`, with whether
 *   the founder's own mark is on it. Who marked an answer is never read. The count does not
 *   change the order.
 *
 * Uses: `network.shared_answers`, `network.topics`, the founder's own rows of
 * `network.answer_helpful_marks`, `network.answer_helpful_counts()`, and `network.outcomes` for
 * the "ours" test only (reads).
 */
export async function listAnswersForFindHelp(
  ctx: PersonContext,
  input: { readonly topicId: string | null },
): Promise<FindHelpList> {
  const { topicId } = searchSharedAnswersInputSchema.parse({ query: null, topicId: input.topicId });
  const topic = topicId === null ? null : await findTopicForFilter(ctx, topicId);
  const answers = await asPerson(ctx, (sql) => selectAnswersForFindHelp(sql, ctx.person.personId));
  return { answers, topic };
}

/**
 * "This helped" on one answer in Find help: puts the founder's mark on it or takes it off
 * (Preksha, 30 Nov; ASSUMPTIONS F7).
 *
 * WHO: a founder who has the network. Staff, coaches and a founder off the pilot list are
 * refused here and by the row rules.
 *
 * Rules:
 * - One mark per founder per answer (the database's primary key). `isHelpful` is the state the
 *   founder wants, never "toggle": `true` twice leaves one mark, `false` twice none. A request
 *   sent twice therefore ends where the founder left it.
 * - Never on an answer from the founder's own company (the row rule refuses it too).
 * - `marked_at` comes from `ctx.clock.now()`.
 * - Gives back the answer's count as it stands after the write (the same transaction), so the
 *   button can show the true number. Who marked it is never read or returned.
 * - Find help's order does not change (F4). Nothing is logged.
 *
 * Reasons:
 * - `founders_only`, `network_not_enabled`, `network_off` (code `not_allowed`): who is asking.
 * - `answer_not_found` (code `not_found`): no shared answer has this id (or it is not a uuid).
 * - `own_company_answer` (code `not_allowed`): the answer came from the founder's own company.
 *
 * Writes: `network.answer_helpful_marks` (insert or delete the founder's own row).
 */
export async function markAnswerHelpful(
  ctx: PersonContext,
  input: MarkAnswerHelpfulInput,
): Promise<Result<AnswerHelpfulMarkSaved>> {
  const refusal = checkAccess('founder_with_network', ctx.config.isNetworkEnabled, ctx.person);
  if (refusal !== null) return err(accessError(refusal));
  const parsed = markAnswerHelpfulInputSchema.safeParse(input);
  // Something that is not a uuid cannot be an answer's id; the database would raise on it.
  if (!parsed.success) return err(ANSWER_NOT_FOUND);

  const { answerId, isHelpful } = parsed.data;
  const mark = { personId: ctx.person.personId, answerId, markedAt: ctx.clock.now() };
  return asPerson(ctx, async (sql): Promise<Result<AnswerHelpfulMarkSaved>> => {
    const target = isHelpful
      ? await insertHelpfulMark(sql, mark)
      : await deleteHelpfulMark(sql, mark);
    if (target !== 'other_company') return err(HELPFUL_MARK_REFUSALS[target]);
    return ok({
      answerId,
      isMarkedByMe: isHelpful,
      count: await selectHelpfulCount(sql, answerId),
    });
  });
}

/** Finds the topic a `?topic=` id stands for today: itself, or the topic it was merged into. */
async function findTopicForFilter(ctx: PersonContext, topicId: string): Promise<Topic | null> {
  const currentTopicId = await asPerson(ctx, (sql) => selectTopicIdAfterMerge(sql, topicId));
  return currentTopicId === null ? null : findTopicById(ctx, currentTopicId);
}

/**
 * Finds the best two shared answers on each of several specific topics, for the founder's own
 * blocker cards (F4; spec 03 R35 to R43). Called by `blockers.getMyOpenBlockersSection`.
 *
 * WHO: a founder who has the network.
 *
 * Rules:
 * - F4: same SPECIFIC topic only (spec 03 R43: never the broad topic), newest first, the
 *   founder's own company's answers left out. At most two per topic.
 * - Spec 03 R38: a topic with no answer is left out of the result.
 * - One statement for all topics: no query per topic. The result follows the order of
 *   `topicIds`, each topic once.
 *
 * Uses: `network.shared_answers`, `network.outcomes` (the "not ours" test), `network.topics`.
 */
export async function listBestAnswersForTopics(
  ctx: PersonContext,
  input: BestAnswersInput,
): Promise<BestAnswersForTopic[]> {
  const { topicIds } = bestAnswersInputSchema.parse(input);
  const answers = await asPerson(ctx, (sql) => selectBestAnswers(sql, topicIds));

  const answersByTopicId = new Map<string, SharedAnswer[]>();
  for (const answer of answers) {
    const sameTopic = answersByTopicId.get(answer.topic.id);
    if (sameTopic === undefined) answersByTopicId.set(answer.topic.id, [answer]);
    else sameTopic.push(answer);
  }
  return topicIds.flatMap((topicId) => {
    const topicAnswers = answersByTopicId.get(topicId);
    return topicAnswers === undefined ? [] : [{ topicId, answers: topicAnswers }];
  });
}

/**
 * Lists the companies in the directory, each with its listed founders: the "Founder directory"
 * tab (F5, F6; spec 01 P-10; Preksha, 30 Nov: the company card).
 *
 * WHO: a founder who has the network. Anyone else gets an empty list (the row rules).
 *
 * Rules:
 * - Read the view `network.directory_entries` and nothing else. Who is on it is the database's
 *   to say (F6): a founder on Volta's consent list (connection C11) unless they switched
 *   themselves off in Settings, and a founder who switched themselves on. This function never
 *   reads the consent list or anyone's settings.
 * - One entry per company with at least one listed founder; a founder who is not listed is not
 *   in it, photo or not.
 * - Each detail only when it was given (Preksha, 30 Nov; departs from Laura 20 Nov, L4): the
 *   logo and website when the company gave them, what it does when the company chose to show
 *   it (this replaces the app setting `DIRECTORY_SHOWS_COMPANY_DESCRIPTION`), a founder's photo
 *   when they gave one. Otherwise null, and an address that cannot be shown safely is null too.
 * - The viewer's own entry is included when they are listed (CONTRACTS section 7, position 25).
 *
 * Not in the drafts: the order of the list. It is by company name, then by the founder's name.
 */
export function getFounderDirectory(ctx: PersonContext): Promise<DirectoryEntry[]> {
  return asPerson(ctx, selectDirectoryEntries);
}

/**
 * Reads several shared blockers as ANOTHER founder may see them, for the weekly email (the ask a
 * helper is sent, a thank-you, and the line telling a helper that the asker wants to talk) and
 * for the Confirm page that one of the email's links opens (spec 03 R12; spec 07 A1.7, A1.10,
 * A3.7).
 *
 * WHO: the digest feature only, in two places: the weekly job (`digest.runWeeklyDigest`) and the
 * token-verified Confirm page (`digest.getEmailConfirmPage`, which shows the shared headline the
 * email already showed and changes nothing). Runs as the service. No page behind sign-in and no
 * signed-in Server Action calls it.
 *
 * Rules:
 * - Privacy rule 2, spec 07 A3.7: reads `network.shared_blockers` and nothing else, so a blocker
 *   shared without a name comes back with `author.kind === 'unnamed'` and there is no name to
 *   put in an email by mistake. It does not name `network.blockers`.
 * - Open and closed rows alike (a thank-you can arrive after the blocker closed). An id that has
 *   no shared row (an Only Volta blocker, an unknown id) is left out.
 * - One statement for all ids. In the order of the ids given, each blocker once.
 *
 * Uses: `network.shared_blockers`, `network.topics` (reads). The headline is for the email's body
 * only: never log it (privacy rule 6).
 */
export async function findSharedBlockersForJob(
  ctx: AppContext,
  input: SharedBlockersForJobInput,
): Promise<SharedBlockerCard[]> {
  const { blockerIds } = sharedBlockersForJobInputSchema.parse(input);
  const cards = await asService(ctx, (sql) => selectSharedBlockersByIds(sql, blockerIds));

  // The schema gave the ids in lower case, which is how Postgres writes a uuid back.
  const cardsById = new Map(cards.map((card) => [card.blockerId, card]));
  return blockerIds.flatMap((blockerId) => {
    const card = cardsById.get(blockerId);
    return card === undefined ? [] : [card];
  });
}

/**
 * Loads what the "Founders Circle" menu item shows (C4), or null when the item is not shown.
 *
 * WHO: any signed-in person; the shell calls it on every page with the context from
 * `requirePerson` or `getPersonContext`.
 *
 * Rules:
 * - Spec 08 H6, H7; I3: null when the off switch is set (`ctx.config.isNetworkEnabled` false),
 *   or the person is not a founder, or the founder is not on the pilot list. Hiding the item is
 *   a courtesy, not the access control.
 * - Otherwise `href` is `/network` and `beenThereCount` is `countBeenThereBlockers(ctx)` (F2).
 */
export async function getNetworkMenuItem(ctx: PersonContext): Promise<NetworkMenuItemView | null> {
  const refusal = checkAccess('founder_with_network', ctx.config.isNetworkEnabled, ctx.person);
  if (refusal !== null) return null;
  return { href: NETWORK_PATH, beenThereCount: await countBeenThereBlockers(ctx) };
}
