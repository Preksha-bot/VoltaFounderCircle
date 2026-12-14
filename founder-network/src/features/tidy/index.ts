/**
 * The tidy feature's public surface (F2; ARCHITECTURE, section 4).
 *
 * Other features import from here and from nowhere else in this folder. The module is
 * server-only. A Client Component that shows a preview card imports the TYPES from here
 * (`import type { TidiedBlocker } from '@/features/tidy'`) and is handed the data as props.
 *
 * The three words the database keeps about a blocker's topic and anonymity (`Anonymity`,
 * `TopicCertainty`, `TopicSetBy`) are defined here, because the tidy step is what produces them;
 * the blockers feature saves them.
 */

import 'server-only';

export type {
  Anonymity,
  CheckTypedTopicNamesInput,
  ReadNewTopicOfferInput,
  TidiedBlocker,
  TidyBlockerInput,
  TidyBlockersInput,
  TidyOutcome,
  TidySource,
  TidyTopicResult,
  TopicCertainty,
  TopicNotSureReason,
  TopicSetBy,
} from './types';
export { checkTypedTopicNames, readNewTopicOffer, tidyBlocker, tidyBlockers } from './service';
