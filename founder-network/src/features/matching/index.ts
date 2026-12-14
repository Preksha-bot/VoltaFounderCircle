/**
 * The matching feature's public surface (F7; ARCHITECTURE, section 4).
 *
 * Other features import from here and from nowhere else in this folder. The module is
 * server-only. It has no screen of its own: an ask is shown in the weekly email (the digest
 * feature) and answered there or by sending help (the help feature).
 */

import 'server-only';

export type {
  AnswerAskInput,
  AskAnswer,
  AskAnswerOutcome,
  AskForDigest,
  AskLinkInput,
  AskLinkState,
  AskPickedBy,
  AskPlan,
  AskReason,
  AsksForDigestInput,
  AsksRecorded,
  FounderNamed,
  MatchKind,
  MatchingBeenThere,
  MatchingBlocker,
  MatchingHelper,
  MatchingInput,
  MatchingTopic,
  NamedFounderCleared,
  NameFounderToAskInput,
  PastAsk,
  PlannedAsk,
  StaffAskBlockerInput,
  StaffAskCandidate,
  StaffAskNotSent,
  StaffAskRequest,
  StaffPick,
  StaffPickNotSentReason,
  StaffPickOutcome,
} from './types';
export {
  answerAsk,
  answerAskFromLink,
  atlanticMonthOf,
  findAskForLink,
  isoWeekOf,
  listAsksForDigest,
  planAsksForWeek,
  recordAsksForWeek,
} from './service';
// E14 (Preksha, 11 Dec): Volta staff name whom to ask about a blocker. Called by the staff
// feature, from a blocker's own page.
export {
  clearNamedFounder,
  getStaffAskRequest,
  listStaffAskCandidates,
  nameFounderToAsk,
} from './staff-picks';
