/**
 * The board feature's public surface (F5, F6, F12, F13; ARCHITECTURE, section 4).
 *
 * Other features and pages import from here and from nowhere else in this folder. The module is
 * server-only; a Client Component imports the TYPES from here and is handed the data as props.
 *
 * `TopicRef` and `BlockerAuthor` are defined in this feature and used by every feature above it:
 * one label for a topic, one way to say whether a shared blocker carries a name.
 *
 * Two kinds of component are exported:
 * - `MyBeenThereList` and `NetworkMenuItem` are public: the settings feature and the shell place
 *   them (CONTRACTS section 4).
 * - The five at the end are the parts of the board's OWN page, `src/app/(os)/network/page.tsx`
 *   (CONTRACTS section 0, rule 10). No other owner's page or feature imports them.
 */

import 'server-only';

export type {
  AnswerHelpfulMarks,
  AnswerHelpfulMarkSaved,
  BeenThereRemoval,
  BeenThereSource,
  BeenThereTapResult,
  BeenThereTopic,
  BestAnswersForTopic,
  BestAnswersInput,
  BlockerAuthor,
  DirectoryEntry,
  DirectoryFounder,
  FindHelpAnswer,
  FindHelpList,
  HelpBoard,
  HelpBoardCard,
  MarkAnswerHelpfulInput,
  NetworkMenuItemView,
  NetworkTab,
  RemoveBeenThereInput,
  SearchSharedAnswersInput,
  SharedAnswer,
  SharedAnswerSearch,
  SharedBlockerCard,
  SharedBlockersForJobInput,
  TapBeenThereInput,
  TopicRef,
} from './types';
export {
  countBeenThereBlockers,
  findSharedBlockersForJob,
  getFounderDirectory,
  getHelpBoard,
  getNetworkMenuItem,
  listAnswersForFindHelp,
  listBestAnswersForTopics,
  listMyBeenThere,
  markAnswerHelpful,
  removeBeenThere,
  searchSharedAnswers,
  tapBeenThere,
} from './service';
export { MyBeenThereList } from './components/MyBeenThereList';
export type { MyBeenThereListProps } from './components/MyBeenThereList';
export { NetworkMenuItem } from './components/NetworkMenuItem';
export type { NetworkMenuItemProps } from './components/NetworkMenuItem';

// The network page's own parts (CONTRACTS section 0, rule 10): for `/network` only.
export { FindHelpPanel } from './components/FindHelpPanel';
export type { FindHelpPanelProps } from './components/FindHelpPanel';
export { FounderDirectoryPanel } from './components/FounderDirectoryPanel';
export type { FounderDirectoryPanelProps } from './components/FounderDirectoryPanel';
export { HelpBoardPanel } from './components/HelpBoardPanel';
export type { HelpBoardPanelProps } from './components/HelpBoardPanel';
export { NetworkPageHeader } from './components/NetworkPageHeader';
export { networkPageMetadata } from './page-metadata';
export { NetworkTabs } from './components/NetworkTabs';
export type { NetworkTabsProps } from './components/NetworkTabs';
