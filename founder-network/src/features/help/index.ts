/**
 * The help feature's public surface (F9, F10; ARCHITECTURE, section 4).
 *
 * Other features and pages import from here and from nowhere else in this folder. The module is
 * server-only; a Client Component imports the TYPES from here and is handed the data as props.
 *
 * What other features may use: the two public components (`RepliesAndOffersPanel`,
 * `DidYouTalkPrompt`; `HelpPage` and `HelpGivenPanel` are for this feature's own pages only,
 * with `listHelpGiven`, the helper's own list: G19), the facts-only functions
 * (`summariseHelpOnBlockers`, `listMyDidYouTalkQuestions`, `collectHelpDigestFacts`,
 * `recordDidYouTalkAsked`, `deleteExpiredHelpTexts`) and the two token-verified functions the
 * email Confirm page calls. ONE function hands another feature a reply's words:
 * `getHelpInFullForStaff`, for the staff feature's blocker page and a person with the staff
 * role (privacy rule 4; Laura 20 Nov, L2). Nothing else exported here does.
 */

import 'server-only';

export type {
  AnswerDidYouTalkFromLinkInput,
  AnswerDidYouTalkInput,
  AskerRevealedFact,
  BlockerHelpSummary,
  CallBooking,
  CallBookingForAsker,
  CallOfferContent,
  CallOfferInFull,
  CallOfferTapInput,
  ContactShare,
  DidTalkAnswer,
  DidYouTalkAskedInput,
  DidYouTalkDueFact,
  DidYouTalkLinkInput,
  DidYouTalkLinkState,
  DidYouTalkQuestion,
  FounderIdentity,
  GetHelpInFullInput,
  GetHelpPageInput,
  GetRepliesAndOffersInput,
  HandOff,
  HelpDigestFacts,
  HelpDigestFactsInput,
  HelpFact,
  HelpGivenBlocker,
  HelpGivenEntry,
  HelpGivenOutcome,
  HelpGivenView,
  HelpInFull,
  HelpOnBlockersInput,
  HelpPageView,
  HelpReceivedFact,
  HelpSent,
  HelpText,
  HelpTextCleanupCounts,
  HelpTextRetention,
  HelpThanksFact,
  OfferCallInput,
  OfferedTime,
  OfferedTimesForAsker,
  ReceivedCallOffer,
  ReceivedCallOfferContent,
  ReceivedReply,
  RepliesAndOffersView,
  ReplyInFull,
  ReplyTapInput,
  RevealedAsker,
  SendReplyInput,
  SentCallOffer,
  SentReply,
  SharedBlockerDetail,
  TalkMore,
  TapRecorded,
  TypedTimeOption,
  Weekday,
} from './types';
export {
  answerDidYouTalk,
  answerDidYouTalkFromLink,
  collectHelpDigestFacts,
  deleteExpiredHelpTexts,
  findDidYouTalkForLink,
  getHelpInFullForStaff,
  getHelpPage,
  getRepliesAndOffers,
  listHelpGiven,
  listMyDidYouTalkQuestions,
  markReplyHelped,
  offerCall,
  recordBookingTap,
  recordDidYouTalkAsked,
  sendReply,
  summariseHelpOnBlockers,
  tapTalkMore,
} from './service';
// Added for the help feature's own page, `/network/board/[blockerId]` (CONTRACTS section 0, rule
// 10). No other owner's page or feature imports these two.
export { HelpPage } from './components/HelpPage';
export type { HelpPageProps } from './components/HelpPage';
export { helpGivenPageMetadata, helpPageMetadata } from './page-metadata';
// Added for the help feature's second page, `/network/help-given` (Preksha, 30 Nov; G19). No
// other owner's page or feature imports it.
export { HelpGivenPanel } from './components/HelpGivenPanel';
export type { HelpGivenPanelProps } from './components/HelpGivenPanel';
export { DidYouTalkPrompt } from './components/DidYouTalkPrompt';
export type { DidYouTalkPromptProps } from './components/DidYouTalkPrompt';
export { RepliesAndOffersPanel } from './components/RepliesAndOffersPanel';
export type { RepliesAndOffersPanelProps } from './components/RepliesAndOffersPanel';
