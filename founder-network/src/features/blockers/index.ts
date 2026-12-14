/**
 * The blockers feature's public surface (F1, F3, F4, F11; connections C3, C4; ARCHITECTURE,
 * section 4).
 *
 * Other features and pages import from here and from nowhere else in this folder. The module is
 * server-only; a Client Component imports the TYPES from here and is handed the data as props.
 *
 * The words of a blocker's life are defined in this feature and used by every feature above it:
 * `SharingChoice`, `BlockerStatus`, `FinalStatus`, `StatusTap`.
 *
 * Three public components are placed by other owners' pages: `BlockersFormSection` in the
 * monthly form (C3), `NetworkDashboardCard` on the dashboard (C4), and `MyOpenBlockersSection`
 * at the top of the network page.
 */

import 'server-only';

export type {
  AddBlockerView,
  BlockerAwaitingStatus,
  BlockerBoxInput,
  BlockerCleanupCounts,
  BlockerClosedByStaff,
  BlockerOutcome,
  BlockerSlots,
  BlockerStanding,
  BlockerStatus,
  BlockersFormView,
  BlockersPreview,
  BlockerTakenDown,
  ChosenTopic,
  CloseBlockerAsStaffInput,
  ClosedBy,
  DashboardBlockerLine,
  FinalStatus,
  GetBlockersFormInput,
  GetMyBlockerInput,
  MyBlockerView,
  MyOpenBlockerCard,
  MyOpenBlockersSectionView,
  NetworkDashboardCardView,
  NewBlockerInput,
  OpenBlockerOnForm,
  OutcomeInput,
  OwnBlockerHeadline,
  OwnBlockerHeadlinesInput,
  PastBlocker,
  PostBlockerInput,
  PreviewBlockersInput,
  PreviewCard,
  SavedBlocker,
  SharingChoice,
  StatusTap,
  StatusTapInput,
  StatusTapResult,
  SubmitUpdateInput,
  TakeDownBlockerInput,
  UpdateSubmitted,
} from './types';
export {
  closeBlockerAsStaff,
  deleteExpiredBlockers,
  getAddBlockerPage,
  getBlockersFormSection,
  getMyBlocker,
  getMyOpenBlockersSection,
  getNetworkDashboardCard,
  listBlockersAwaitingStatusForJob,
  listOwnBlockerHeadlinesForJob,
  listPastBlockers,
  postBlocker,
  previewBlockers,
  setBlockerStatus,
  submitUpdateWithBlockers,
  takeDownBlocker,
} from './service';
export { BlockersFormSection } from './components/BlockersFormSection';
export type { BlockersFormSectionProps } from './components/BlockersFormSection';
// The two parts the host places inside its own form layout, within `BlockersFormSection`
// (27 Nov: the host keeps its layout; CONTRACTS, section 4).
export { BlockerQuestion } from './components/BlockerQuestion';
export { BlockersNextButton } from './components/BlockersNextButton';
export { MyOpenBlockersSection } from './components/MyOpenBlockersSection';
export type { MyOpenBlockersSectionProps } from './components/MyOpenBlockersSection';
export { NetworkDashboardCard } from './components/NetworkDashboardCard';
export type { NetworkDashboardCardProps } from './components/NetworkDashboardCard';

// The parts of this feature's OWN three pages, `/network/blockers/new`,
// `/network/blockers/[blockerId]` and `/network/past` (CONTRACTS section 0, rule 10). No other
// owner's page or feature imports these.
export { AddBlockerPanel } from './components/AddBlockerPanel';
export type { AddBlockerPanelProps } from './components/AddBlockerPanel';
export { MyBlockerPanel } from './components/MyBlockerPanel';
export type { MyBlockerPanelProps } from './components/MyBlockerPanel';
export { PastBlockersPanel } from './components/PastBlockersPanel';
export type { PastBlockersPanelProps } from './components/PastBlockersPanel';
export { blockersPageMetadata } from './page-metadata';
