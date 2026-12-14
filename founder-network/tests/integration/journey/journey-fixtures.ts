/**
 * Helpers for the journey tests: the whole Founders Circle driven end to end, with EVERY feature
 * real (`phase2-build-kit/CONTRACTS.md`, section 3, read as a list of calls that must agree).
 *
 * Every other integration folder replaces the features around its own with `vi.mock`, so each
 * rule can be tried on plain facts. The files beside this one replace nothing: a founder posts
 * through the real preview and the real save, the real weekly job asks and emails, the helper
 * answers through the real help feature, and each person then looks through the real read of
 * their own screen.
 *
 * Three things are done here the way the open page does them, with the page's own pure code:
 * - the boxes of the form (`form-state.ts`) and the preview cards (`card-state.ts`) are the
 *   blockers feature's, so a card is finished and sent exactly as `BlockersFormSection` sends it;
 * - the AI seam is the rule-based stand-in the running prototype uses (ASSUMPTIONS C9), not the
 *   scripted provider of `tests/support`;
 * - an email's links are read out of the email that was handed over.
 *
 * Made-up data only (privacy rule 8).
 */

import { randomUUID } from 'node:crypto';

import type { AppContext, PersonContext } from '@/app-context/types';
import { createStandinTidyProvider } from '@/connections/ai';
import type { EmailMessage, TidyProvider } from '@/connections/types';
import {
  getBlockersFormSection,
  previewBlockers,
  submitUpdateWithBlockers,
  type BlockersPreview,
  type NewBlockerInput,
  type SavedBlocker,
  type SharingChoice,
  type StatusTapInput,
} from '@/features/blockers';
import {
  shownCards,
  toBoxPreviews,
  toNewBlockerInputs,
  withCard,
  withSharingChoice,
  type BoxPreview,
} from '@/features/blockers/card-state';
import {
  filledBoxes,
  newBlockerBox,
  withBoxText,
  type BlockerBox,
} from '@/features/blockers/form-state';
import { offerCall, sendReply, type OfferedTime } from '@/features/help';
import { runJob, type JobCounts, type JobName } from '@/features/jobs';
import { atlanticMonthOf } from '@/features/matching';

import {
  createTestContext,
  personContext,
  type RecordingEmail,
  type TestClock,
  type TestContextOptions,
  type TestSession,
} from '../../support/context';
import { asServiceInTest } from '../../support/database';
import {
  insertBeenThereHistory,
  insertCoach,
  insertCompanyWithFounder,
  insertFounder,
  insertStaff,
  TEST_TOPICS,
  type TestCompany,
  type TestPerson,
} from '../../support/factories';

/** A test context whose AI seam is the prototype's own rule-based stand-in. */
export interface JourneyContext extends AppContext {
  readonly clock: TestClock;
  readonly connections: {
    readonly session: TestSession;
    readonly email: RecordingEmail;
    readonly ai: TidyProvider;
  };
}

/** Tuesday 3 November 2026, an hour before the weekly email is due (H8: Tuesday 13:00 UTC). */
export const JOURNEY_START = '2026-11-03T12:00:00.000Z';

/** Builds a fresh database and a context with the rule-based stand-in filling the AI seam. */
export async function createJourneyContext(
  options: TestContextOptions = {},
): Promise<JourneyContext> {
  const base = await createTestContext({ now: JOURNEY_START, ...options });
  return {
    ...base,
    connections: { ...base.connections, ai: createStandinTidyProvider({ aiStandin: 'rules' }) },
  };
}

/**
 * The same context with the AI seam down (`AI_STANDIN=unavailable`), on the same database and
 * the same clock: what the tidy step's fallback card is made for (C8).
 */
export function withAiUnavailable(ctx: JourneyContext): JourneyContext {
  return {
    ...ctx,
    connections: {
      ...ctx.connections,
      ai: createStandinTidyProvider({ aiStandin: 'unavailable' }),
    },
  };
}

/** The context of a signed-in person, read from the database as a request reads it. */
export function signedInAs(ctx: JourneyContext, person: TestPerson): Promise<PersonContext> {
  return personContext(ctx, person.id);
}

// ---------------------------------------------------------------------------------------------
// The monthly form, as the open page drives it
// ---------------------------------------------------------------------------------------------

/** What the open page holds after "Next": the boxes and the cards made from them. */
export interface OpenForm {
  readonly boxes: readonly BlockerBox[];
  readonly preview: BlockersPreview;
  readonly cards: readonly BoxPreview[];
}

/** Types one text per "Anything new?" box, as the page's own state does. */
export function typeIntoBoxes(texts: readonly string[]): BlockerBox[] {
  let boxes: BlockerBox[] = texts.map(() => newBlockerBox(randomUUID));
  texts.forEach((text, index) => {
    const box = boxes[index];
    if (box !== undefined) boxes = withBoxText(boxes, box.boxId, text);
  });
  return boxes;
}

/**
 * "Next": sends the filled boxes to the real preview and builds the page's cards from what
 * comes back.
 *
 * @throws Error when the preview is refused: the caller wanted cards.
 */
export async function pressNext(
  asFounder: PersonContext,
  texts: readonly string[],
  closingBlockerIds: readonly string[] = [],
): Promise<OpenForm> {
  const boxes = typeIntoBoxes(texts);
  const preview = await previewBlockers(asFounder, {
    boxes: filledBoxes(boxes).map(({ boxId, text }) => ({ boxId, text })),
    closingBlockerIds,
  });
  if (!preview.ok) throw new Error(`"Next" was refused: ${preview.error.reason}`);
  return { boxes, preview: preview.value, cards: toBoxPreviews(preview.value.cards, boxes) };
}

/**
 * Taps one who-sees-it button on every card on screen and returns what the last "Submit" sends.
 *
 * @throws Error when a card is still unfinished (its topic reads "pick one").
 */
export function finishCards(form: OpenForm, sharingChoice: SharingChoice): NewBlockerInput[] {
  let cards = [...form.cards];
  for (const shown of shownCards(cards)) {
    cards = withCard(cards, shown.card.id, (card) => withSharingChoice(card, sharingChoice));
  }
  const inputs = toNewBlockerInputs(cards);
  if (inputs === null) throw new Error('A card on screen is not finished.');
  return inputs;
}

/**
 * The whole of step 1 for one founder: opens the monthly form, types the texts, "Next", one
 * who-sees-it choice on every card, "Submit".
 *
 * @throws Error when the form is not shown to this person or the save is refused.
 */
export async function postThroughMonthlyForm(
  ctx: JourneyContext,
  founder: TestPerson,
  texts: readonly string[],
  sharingChoice: SharingChoice,
  statusTaps: readonly StatusTapInput[] = [],
): Promise<SavedBlocker[]> {
  const asFounder = await signedInAs(ctx, founder);
  const updateMonth = atlanticMonthOf(ctx.clock.now());
  const section = await getBlockersFormSection(asFounder, { updateMonth });
  if (section === null) throw new Error('The monthly form has no blocker section for them.');
  const form = await pressNext(asFounder, texts);
  const saved = await submitUpdateWithBlockers(asFounder, {
    updateMonth,
    updateAnswers: { traction: 'Two pilots signed.' },
    statusTaps,
    newBlockers: finishCards(form, sharingChoice),
  });
  if (!saved.ok) throw new Error(`"Submit" was refused: ${saved.error.reason}`);
  return [...saved.value.savedBlockers];
}

// ---------------------------------------------------------------------------------------------
// The jobs and the emails they hand over
// ---------------------------------------------------------------------------------------------

/**
 * Runs one job through the job runner, as the scheduler does, and returns what it counted.
 *
 * @throws Error when the run was skipped or failed: the caller expected a run that succeeded.
 */
export async function runJobNow(ctx: JourneyContext, jobName: JobName): Promise<JobCounts> {
  const report = await runJob(ctx, { jobName });
  if (report.kind !== 'ran' || report.run.status !== 'succeeded') {
    throw new Error(`The job ${jobName} did not succeed.`);
  }
  return report.run.counts;
}

/** Every email handed over to a person so far, oldest first. */
export function emailsTo(ctx: JourneyContext, person: TestPerson): EmailMessage[] {
  return ctx.connections.email.sent.filter((message) => message.toPersonId === person.id);
}

/** The one email a person was sent since the outbox was last cleared, or a failed test. */
export function onlyEmailTo(ctx: JourneyContext, person: TestPerson): EmailMessage {
  const [email, ...more] = emailsTo(ctx, person);
  if (email === undefined || more.length > 0) {
    throw new Error(`Expected one email to the person, found ${emailsTo(ctx, person).length}.`);
  }
  return email;
}

/** Everything a mail app would hold of one email. */
export function everythingWrittenIn(email: EmailMessage): string {
  return [email.subject, email.textBody, email.htmlBody, ...Object.values(email.headers)].join(
    '\n',
  );
}

/**
 * Finds, in a plain-text body, the address written after a link's label and returns its path.
 *
 * @throws Error when the body has no such link.
 */
export function pathOfLink(textBody: string, label: string): string {
  const line = textBody.split('\n').find((candidate) => candidate.startsWith(`${label}: `));
  if (line === undefined) throw new Error(`The email has no "${label}" link.`);
  const url = new URL(line.slice(label.length + 2));
  return `${url.pathname}${url.hash}`;
}

/** The two segments of a no-login link's path, `/email/<action>/<token>`. */
export function segmentsOfEmailLink(path: string): { action: string; token: string } {
  const [, root, action, token] = path.split('/');
  if (root !== 'email' || action === undefined || token === undefined) {
    throw new Error('Not the path of a no-login link.');
  }
  return { action: decodeURIComponent(action), token: decodeURIComponent(token) };
}

// ---------------------------------------------------------------------------------------------
// Looking at what was stored (as the service, which sees everything)
// ---------------------------------------------------------------------------------------------

/** One ask as stored. */
export interface StoredAsk {
  readonly helperId: string;
  readonly week: string;
  readonly answer: string;
}

/** Every ask about one blocker, oldest first. */
export async function asksAbout(ctx: JourneyContext, blockerId: string): Promise<StoredAsk[]> {
  return asServiceInTest(ctx.db, (sql) =>
    sql.query<StoredAsk>(
      `select a.helper_id as "helperId", a.week, a.answer
       from network.asks a
       where a.blocker_id = $1
       order by a.asked_at, a.id`,
      [blockerId],
    ),
  );
}

/** Every ask sent to one helper, as the ids of the blockers asked about, in the order of the ids. */
export async function blockersAskedOf(ctx: JourneyContext, helper: TestPerson): Promise<string[]> {
  const rows = await asServiceInTest(ctx.db, (sql) =>
    sql.query<{ blocker_id: string }>(
      `select a.blocker_id from network.asks a where a.helper_id = $1 order by a.blocker_id`,
      [helper.id],
    ),
  );
  return rows.map((row) => row.blocker_id);
}

/** How many rows a table of the `network` schema holds. The name is ours, never a person's. */
export async function countRowsOf(
  ctx: JourneyContext,
  table: 'blockers' | 'shared_blockers' | 'replies' | 'reply_texts' | 'call_offers' | 'topics',
): Promise<number> {
  const rows = await asServiceInTest(ctx.db, (sql) =>
    sql.query<{ count: number }>(`select count(*)::integer as count from network.${table}`),
  );
  return rows[0]?.count ?? 0;
}

/** A value a test has just looked up and knows to be there. */
export function found<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`Expected to find ${what}.`);
  return value;
}

// ---------------------------------------------------------------------------------------------
// The journey as far as "help was given", for the steps that start from there
// ---------------------------------------------------------------------------------------------

/** What the asker typed. It names no one, so the headline the stand-in makes can be compared. */
export const BUYER_TEXT =
  'A hospital procurement team has had our enterprise contract for five months. How do we get procurement moving again?';
/** The headline the rule-based stand-in makes of `BUYER_TEXT`: its first sentence. */
export const BUYER_HEADLINE =
  'A hospital procurement team has had our enterprise contract for five months';
export const REPLY_TEXT =
  'We sent their procurement lead a one-page summary and it moved in a week.';
/**
 * The second helper's call offer, as picked on the form (the owner's change of 27 Nov): two times
 * and a booking link. A video link and an optional line are not taken any more.
 */
export const OFFERED_TIMES: readonly OfferedTime[] = [
  { kind: 'date', date: '2026-11-12', from: '16:00', to: '16:30' },
  { kind: 'weekday', weekday: 'friday', from: '09:00', to: '10:00' },
];
/** The labels the two offered times are saved and shown as. */
export const TYPED_TIMES = ['Thu 12 Nov, 4:00–4:30 pm', 'Fridays, 9:00–10:00 am'] as const;
export const BOOKING_URL = 'https://book.example/a-private-calendar';

/** Everyone in the journey, and the ids of what they made. */
export interface HelpGiven {
  readonly askerCompany: TestCompany;
  readonly asker: TestPerson;
  readonly coFounder: TestPerson;
  /** Asked by the weekly email; sent the reply. */
  readonly firstHelper: TestPerson;
  /** Came from the board; offered the call. */
  readonly secondHelper: TestPerson;
  readonly secondHelperCompany: TestCompany;
  /** A founder of a fourth company who did nothing. */
  readonly outsider: TestPerson;
  readonly staff: TestPerson;
  readonly coach: TestPerson;
  readonly blockerId: string;
  readonly replyId: string;
  readonly offerId: string;
}

/**
 * Plays steps 1 to 3 through the real services: the asker posts on the monthly form (3 Nov), the
 * weekly job asks the first helper (3 Nov, 13:00 UTC), who replies the next day; a second helper
 * offers a call the day after. The clock is left at 5 Nov 2026, 10:00 UTC.
 *
 * Needs the starting topics. The first helper's "been through it" is seeded history (J4).
 */
export async function arriveAtHelpGiven(ctx: JourneyContext): Promise<HelpGiven> {
  const { company: askerCompany, founder: asker } = await insertCompanyWithFounder(ctx);
  const coFounder = await insertFounder(ctx, askerCompany);
  const { founder: firstHelper } = await insertCompanyWithFounder(ctx);
  const { company: secondHelperCompany, founder: secondHelper } =
    await insertCompanyWithFounder(ctx);
  const { founder: outsider } = await insertCompanyWithFounder(ctx);
  const staff = await insertStaff(ctx);
  const coach = await insertCoach(ctx);
  await insertBeenThereHistory(ctx, firstHelper, TEST_TOPICS.b2bEnterprise.id, {
    source: 'solved',
    at: new Date('2026-03-14T12:00:00.000Z'),
  });

  ctx.clock.set(JOURNEY_START);
  const [saved] = await postThroughMonthlyForm(ctx, asker, [BUYER_TEXT], 'without_name');
  const { blockerId } = found(saved, 'the saved blocker');
  ctx.clock.set('2026-11-03T13:00:00.000Z');
  await runJobNow(ctx, 'weekly_digest');

  ctx.clock.set('2026-11-04T10:00:00.000Z');
  const replyId = randomUUID();
  const reply = await sendReply(await signedInAs(ctx, firstHelper), {
    replyId,
    blockerId,
    text: REPLY_TEXT,
    contact: null,
    share: { email: true, slackMemberId: true },
  });
  if (!reply.ok) throw new Error(`The reply was refused: ${reply.error.reason}`);

  ctx.clock.set('2026-11-05T10:00:00.000Z');
  const offerId = randomUUID();
  const offer = await offerCall(await signedInAs(ctx, secondHelper), {
    offerId,
    blockerId,
    bookingUrl: BOOKING_URL,
    times: [...OFFERED_TIMES],
    contact: null,
    share: { email: true, slackMemberId: true },
  });
  if (!offer.ok) throw new Error(`The call offer was refused: ${offer.error.reason}`);

  return {
    askerCompany,
    asker,
    coFounder,
    firstHelper,
    secondHelper,
    secondHelperCompany,
    outsider,
    staff,
    coach,
    blockerId,
    replyId,
    offerId,
  };
}
