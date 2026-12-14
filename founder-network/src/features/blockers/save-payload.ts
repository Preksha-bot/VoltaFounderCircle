/**
 * Turns a finished preview card and a status tap into the payloads the database's save functions
 * take (`docs/database.md`, section 7; spec 02 A6.10: what is posted is what is on the card).
 *
 * Pure. The card's text and the tidy step's marks are copied as sent ("what the final save
 * trusts", at the top of `./service/saves.ts`). The topic is NOT copied from the card: it arrives
 * already checked, as a `ResolvedTopic`.
 */

import type { NewTopicProposal } from '@/features/topics';
import type { TopicSetBy } from '@/features/tidy';

import type { NewBlockerPayload, StatusTapPayload } from './repository';
import type { NewBlockerInput, StatusTapInput } from './types';

/** A card's topic after the server has checked it. */
export type ResolvedTopic =
  /** A topic that is on the list and active. */
  | { readonly kind: 'listed'; readonly topicId: string; readonly setBy: TopicSetBy }
  /** The new topic the tidy step offered to this founder, read from its signed offer (D2). */
  | { readonly kind: 'offered_new'; readonly proposal: NewTopicProposal }
  /** 30 Nov: a topic or subtopic the founder typed, checked, as the names to save. */
  | { readonly kind: 'typed'; readonly proposal: NewTopicProposal };

/**
 * Builds the database payload of one new blocker.
 *
 * An offered new topic is sent as `new_topic` and saved as set by the tidy step (`ai`): the
 * founder accepted it as it was (spec 02 A4.5). A typed one is sent the same way, set by the
 * `founder` (30 Nov). Whether it is added or the blocker joins a topic of the same name is the
 * database's decision (D3); a topic a founder adds waits off the main list (migration 0015).
 */
export function toNewBlockerPayload(
  blocker: NewBlockerInput,
  topic: ResolvedTopic,
): NewBlockerPayload {
  const card = {
    id: blocker.id,
    original_text: blocker.originalText,
    headline: blocker.headline,
    wording: blocker.wording,
    removed_items: blocker.tookOut,
    would_help: blocker.wouldHelp,
    topic_certainty: blocker.topicCertainty,
    anonymity: blocker.anonymity,
    is_personal: blocker.isPersonal,
    sharing_choice: blocker.sharingChoice,
  };
  if (topic.kind === 'listed') {
    return { ...card, topic_id: topic.topicId, topic_set_by: topic.setBy };
  }
  return {
    ...card,
    new_topic: {
      broad_name: topic.proposal.broadName,
      specific_name: topic.proposal.specificName,
      example: topic.proposal.example,
    },
    // A typed one is the founder's own; an offered one was the tidy step's, kept as it was.
    topic_set_by: topic.kind === 'typed' ? 'founder' : 'ai',
  };
}

/** Builds the database payload of one status tap, with what the feedback card collected. */
export function toStatusTapPayload(tap: StatusTapInput): StatusTapPayload {
  return {
    blocker_id: tap.blockerId,
    status: tap.status,
    tap_id: tap.tapId,
    outcome:
      tap.outcome === null
        ? null
        : {
            helped_by_person_id: tap.outcome.helpedByPersonId,
            what_helped: tap.outcome.whatHelped,
            share_what_helped: tap.outcome.shareWhatHelped,
          },
  };
}
