/**
 * The help feature's use cases (F9, F10), one exported function per use case.
 *
 * The service is a folder (CONTRACTS section 0, rule 2). Its files follow who is asking:
 * - `helper-side.ts`: the helper's page, the one reply and the one call offer;
 * - `help-given.ts`: the helper's own list of what they sent, "Help you've given" (G19);
 * - `asker-side.ts`: what the asker's company sees, the asker's taps, "Did you and … talk?";
 * - `staff-side.ts`: a blocker's replies and call offers in full, for Volta staff (L2);
 * - `facts.ts`: facts and counts for the blockers feature, the weekly email and the jobs.
 *
 * `shared.ts` is private to the folder. Every signature here is the frozen contract.
 */

import 'server-only';

export {
  answerDidYouTalk,
  getRepliesAndOffers,
  listMyDidYouTalkQuestions,
  markReplyHelped,
  recordBookingTap,
  tapTalkMore,
} from './asker-side';
export {
  answerDidYouTalkFromLink,
  collectHelpDigestFacts,
  deleteExpiredHelpTexts,
  findDidYouTalkForLink,
  recordDidYouTalkAsked,
  summariseHelpOnBlockers,
} from './facts';
export { listHelpGiven } from './help-given';
export { getHelpPage, offerCall, sendReply } from './helper-side';
export { getHelpInFullForStaff } from './staff-side';
