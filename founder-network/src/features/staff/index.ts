/**
 * The staff feature's public surface (F14; connection C7; ARCHITECTURE, section 4).
 *
 * Other features and pages import from here and from nowhere else in this folder. The module is
 * server-only; a Client Component imports the TYPES from here and is handed the data as props.
 *
 * It has no component another owner's page shows: the pages under `/staff` (the dashboard, and
 * a blocker's page for the staff role: Laura 20 Nov, L2) are the staff-jobs builder's own, and
 * the two components at the end are those pages' own parts (CONTRACTS section 0, rule 10). No
 * other owner's page or feature imports them.
 */

import 'server-only';

export type {
  AddedTopicForReview,
  AddedTopicListed,
  AddedTopicMerged,
  AddedTopicRenamed,
  AddedTopicsReview,
  FlagCheckCounts,
  FlagKind,
  GetStaffBlockerInput,
  ListAddedTopicInput,
  MergeAddedTopicInput,
  PilotMember,
  PilotMembershipChange,
  RenameAddedTopicInput,
  SetPilotMembershipInput,
  StaffAddedTopic,
  StaffBlockerRow,
  StaffBlockerView,
  StaffDashboardView,
  StaffHelpFact,
  StaffTotals,
  SubtopicPileGroup,
  TopicChange,
  TopicNames,
  TopicSourceBlocker,
} from './types';
export {
  getAddedTopicsReview,
  getStaffBlocker,
  getStaffDashboard,
  listAddedTopic,
  listPilotMembers,
  mergeAddedTopic,
  renameAddedTopic,
  runFlagCheck,
  setPilotMembership,
} from './service';
// I7 (Preksha, 11 Dec): the weekly summary for Volta, run by the jobs feature.
export type { StaffWeeklySummaryCounts } from './types';
export { runStaffWeeklySummary } from './service';
// I5, E14 (Preksha, 11 Dec): what Volta staff can do from a blocker's own page. Close it, take
// it down, name a founder to ask about it, clear that name.
export type { StaffAskNextView, StaffNamedFounder } from './types';
export {
  clearNamedFounderForBlocker,
  closeStaffBlocker,
  nameFounderForBlocker,
  takeDownStaffBlocker,
} from './service';
// I3 (Preksha, 12 Dec): the launch companies, known by name only, and the one-time step that
// puts their founders on the pilot list. Run from the command line (`npm run launch-companies`).
export type { LaunchCompany, LaunchCompanyOutcome, LaunchCompanyStatus } from './types';
export { LAUNCH_COMPANIES } from './launch-companies';
export { switchOnLaunchCompanies } from './service';

// The dashboard page's own part (CONTRACTS section 0, rule 10): for `/staff/dashboard` only.
export { StaffDashboard } from './components/StaffDashboard';
export type { StaffDashboardProps, StaffOnlyParts } from './components/StaffDashboard';
// The blocker page's own part (rule 10; L2): for `/staff/blockers/[blockerId]` only.
export { StaffBlockerDetail } from './components/StaffBlockerDetail';
export type { StaffBlockerDetailProps } from './components/StaffBlockerDetail';
export { staffPageMetadata } from './page-metadata';
