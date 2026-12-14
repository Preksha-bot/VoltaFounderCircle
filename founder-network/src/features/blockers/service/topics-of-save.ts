/**
 * Checking the topic of every card of one save (F1, F3; spec 02 A3.9, A4.3; spec 06 C12 to C14;
 * 30 Nov: typed topics and subtopics; ASSUMPTIONS C8, D3).
 *
 * A topic is the one part of a card every other founder will see, so it is never taken from the
 * page as sent: a listed topic must be on the list and active, a new one must be the tidy step's
 * own signed offer, and a typed one must name nobody. Used by the two saves that carry new
 * blockers (`./saves.ts`, whose header says what a save trusts and what it checks again).
 *
 * Reads only: nothing here writes.
 */

import 'server-only';

import type { PersonContext } from '@/app-context/types';
import { checkTypedTopicNames, readNewTopicOffer } from '@/features/tidy';
import {
  findTopicsByIds,
  listActiveTopics,
  normaliseTopicName,
  type Topic,
} from '@/features/topics';
import { err, ok, type Result } from '@/lib/result';

import { topicNotFoundError, typedSubtopicMissingError, typedTopicMissingError } from '../errors';
import type { ResolvedTopic } from '../save-payload';
import type { ChosenTopic, NewBlockerInput } from '../types';

/**
 * Checks a topic and subtopic a founder typed, and gives the names to save (30 Nov).
 *
 * - The names name nobody (`tidy.checkTypedTopicNames`): reason `typed_topic_identifies`.
 * - A topic named like one of the main list's topics IS that topic, spelt as the list spells
 *   it, and then a subtopic is required: reason `typed_subtopic_missing`.
 * - "Something else" is not a topic: reason `typed_topic_missing`.
 * - A new topic with no subtopic is its own subtopic.
 *
 * @param mainList the main list (`topics.listActiveTopics`), read once for the whole save.
 */
async function resolveTypedTopic(
  ctx: PersonContext,
  typed: Extract<ChosenTopic, { kind: 'typed' }>,
  mainList: readonly Topic[],
): Promise<Result<ResolvedTopic>> {
  const checked = await checkTypedTopicNames(ctx, {
    names: typed.subtopicName === null ? [typed.topicName] : [typed.topicName, typed.subtopicName],
  });
  if (!checked.ok) return checked;
  const [topicName = typed.topicName, subtopicName = null] = checked.value;

  const wanted = normaliseTopicName(topicName);
  const sameName = mainList.find((topic) => normaliseTopicName(topic.broadName) === wanted);
  if (sameName?.isCatchAll === true) return err(typedTopicMissingError());
  if (sameName !== undefined && subtopicName === null) return err(typedSubtopicMissingError());

  return ok({
    kind: 'typed',
    proposal: {
      broadName: sameName?.broadName ?? topicName,
      specificName: subtopicName ?? topicName,
      example: null,
    },
  });
}

/**
 * Checks the topic of every card of one save (see the top of `./saves.ts`).
 *
 * A listed topic must be on the list and active. An offered new topic is read from its signed
 * offer, never from the page; a card of the fallback never carried one (C8). A typed topic is
 * checked by `resolveTypedTopic` (30 Nov).
 *
 * @returns one checked topic per card, in the order of `blockers`, or the first refusal:
 *   `topic_not_found`, one of the tidy feature's two offer reasons passed on, or a typed topic's
 *   reason.
 */
export async function resolveTopics(
  ctx: PersonContext,
  blockers: readonly NewBlockerInput[],
): Promise<Result<ResolvedTopic[]>> {
  const listedIds = blockers.flatMap((blocker) =>
    blocker.topic.kind === 'listed' ? [blocker.topic.topicId] : [],
  );
  const listed = listedIds.length === 0 ? [] : await findTopicsByIds(ctx, [...new Set(listedIds)]);
  const activeIds = new Set(listed.filter((topic) => topic.isActive).map((topic) => topic.id));
  const hasTyped = blockers.some((blocker) => blocker.topic.kind === 'typed');
  const mainList = hasTyped ? await listActiveTopics(ctx) : [];

  const resolved: ResolvedTopic[] = [];
  for (const blocker of blockers) {
    if (blocker.topic.kind === 'listed') {
      if (!activeIds.has(blocker.topic.topicId)) return err(topicNotFoundError());
      resolved.push(blocker.topic);
      continue;
    }
    if (blocker.topic.kind === 'typed') {
      // One read of the OS's names per typed card, at most 4 cards in a save.
      const typed = await resolveTypedTopic(ctx, blocker.topic, mainList);
      if (!typed.ok) return typed;
      resolved.push(typed.value);
      continue;
    }
    // Reading an offer checks a signature and touches no table, so this is not a query in a
    // loop. At most 4 cards.
    const offer = await readNewTopicOffer(ctx, { offerToken: blocker.topic.offerToken });
    if (!offer.ok) return offer;
    resolved.push({ kind: 'offered_new', proposal: offer.value });
  }
  return ok(resolved);
}

/** The checked topic of the card at `index`. `resolveTopics` gives one per card, in order. */
export function resolvedTopicAt(topics: readonly ResolvedTopic[], index: number): ResolvedTopic {
  const topic = topics[index];
  if (topic === undefined) throw new Error('A card has no checked topic.');
  return topic;
}
