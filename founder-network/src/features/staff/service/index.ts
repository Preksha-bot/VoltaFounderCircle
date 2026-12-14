/**
 * The staff feature's use cases (F14; connections C5, C7; spec 01 a.7; spec 07 A3.12, A4.7,
 * A4.8, D7; spec 08 P3, P6, H5 to H7; ASSUMPTIONS I1 to I3).
 *
 * Volta's side is seven things: one dashboard for staff and coaches, a list with no control on a
 * blocker; for the staff role alone, a blocker's page with its reply and call offer in full
 * (Laura 20 Nov, L2), from which staff can also name a founder to ask about the blocker (E14),
 * close it or take it down (I5; Preksha, 11 Dec), and the review of the topics and subtopics
 * waiting off Laura's main list: add to the list, rename or merge (D5, D6; L5; 30 Nov); the daily
 * flag check that emails staff about what needs them; the weekly summary, one email a week to
 * Volta with what needs attention and what happened (I7; Preksha, 11 Dec); the pilot list that
 * says which founders the network is switched on for; and the one-time launch-companies step, run
 * from the command line, that fills the pilot list at go-live with the founders of the launch
 * companies (I3; Preksha, 12 Dec).
 *
 * This feature is the ONLY writer of `network.flags_sent` and `network.pilot_list`, and the only
 * caller of `network.list_topic`, `network.rename_topic` and `network.merge_topic`.
 *
 * One file per part, in this folder. Rules that hold for every function in it:
 * - Privacy rule 4: reply and call-offer words are readable by the two founders and Volta staff
 *   only. This feature's own repository never names `network.reply_texts` or
 *   `network.call_offer_details`: the dashboard, which a coach opens too, is built from facts,
 *   and `getStaffBlocker` gets the words from `help.getHelpInFullForStaff`, which answers the
 *   staff role only and reads as the person, so the row rules refuse a coach.
 * - No query selects `blockers.original_text` or `blockers.wording`: the headline is a blocker's
 *   label here (spec 01 L-5).
 * - Spec 01 L-4: nothing here approves, reviews or holds back a share or a match. The dashboard
 *   is a view, not a gate. Adding a topic to the main list, renaming or merging it changes the
 *   topic list, never who sees a blocker or what it says.
 * - Privacy rule 6: a name, an address and a headline never go into a log line.
 */

import 'server-only';

export {
  getAddedTopicsReview,
  listAddedTopic,
  mergeAddedTopic,
  renameAddedTopic,
} from './added-topics';
// E14 (Preksha, 11 Dec): "Who to ask next" on a blocker's own page.
export { clearNamedFounderForBlocker, nameFounderForBlocker } from './ask-requests';
// I5 (Preksha, 11 Dec): "Mark as closed" and "Take down" on a blocker's own page.
export { closeStaffBlocker, takeDownStaffBlocker } from './blocker-controls';
export { getStaffDashboard } from './dashboard';
export { runFlagCheck } from './flag-check';
export { listPilotMembers, setPilotMembership, switchOnLaunchCompanies } from './pilot-list';
export { getStaffBlocker } from './staff-blocker';
// I7 (Preksha, 11 Dec): the weekly summary for Volta, one email a week. It also writes
// `network.flags_sent`: one row a week, of kind `weekly_summary`.
export { runStaffWeeklySummary } from './weekly-summary';
