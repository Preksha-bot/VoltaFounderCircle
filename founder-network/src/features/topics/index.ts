/**
 * The topics feature's public surface (ARCHITECTURE, section 4).
 *
 * Other features and pages import from here and from nowhere else in this folder. The module is
 * server-only, because the service is. A Client Component that needs a topic imports its TYPE
 * from here (`import type { Topic } from '@/features/topics'`) and is handed the data as props.
 *
 * What is here: reading the one shared topic list, the order it is shown in, the shape of a
 * proposed new topic, and the one-time load of the starting list before launch. What is not: adding a topic, which happens inside the blocker's save, in
 * the database (`docs/database.md`, section 7); and renaming or merging one, which is Volta
 * staff's (`@/features/staff`; D5, D6).
 */

import 'server-only';

export type {
  NewTopicProposal,
  StartingTopic,
  StartingTopicsLoaded,
  Topic,
  TopicGroup,
  TopicOrigin,
} from './types';
export { newTopicProposalSchema, topicIdSchema, topicNameSchema } from './schemas';
export {
  findTopicById,
  findTopicsByIds,
  listActiveTopics,
  listAllTopicsForJob,
  listTopicsGroupedByBroad,
  loadStartingTopics,
} from './service';
// The starting list as a file, read into topics for `loadStartingTopics` (`npm run launch-topics`).
export { planStartingTopics } from './starting-list';
export { groupTopicsByBroad, isSomethingElse } from './topic-groups';
export { isNewTopicName, isWaitingTopic, mainListTopicNames } from './main-list';
export type { MainListTopicFacts } from './main-list';
export { collapseSpaces, normaliseTopicName } from './topic-names';
