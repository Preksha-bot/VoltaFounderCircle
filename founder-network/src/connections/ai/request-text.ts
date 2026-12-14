/**
 * The words the AI service is sent for one blocker, besides the instructions (ASSUMPTIONS C1,
 * C2; spec 05 A3.4 to A3.6; spec 06 C8, C17).
 *
 * The tidy step builds the request (`src/features/tidy/request.ts`): the instructions, the
 * blocker already marked off as data, the topic list and the answer's JSON Schema. The topic list
 * is data, not yet words, so this file writes it out. The instructions go as the system prompt;
 * the user message is the topic list, then the blocker exactly as the tidy step built it.
 *
 * The same text the AI service test sent every service on 26 Nov 2026 (its runner stays with
 * the prototype). Change this text, and that test's figures no longer describe what the app
 * sends.
 */

import 'server-only';

import type { TidyProviderRequest, TidyTopicOption } from '../types';

/** The line above the topic list. It names the parts of each line, as the instructions do. */
export const TOPIC_LIST_HEADING =
  'The topic list. Each line: the short id, then the broad topic, then the topic and its one-line example.';

/** One topic as one line: `- id | broad topic > topic: example`. */
export function topicLine(option: TidyTopicOption): string {
  const example = option.example === null || option.example === '' ? '' : `: ${option.example}`;
  return `- ${option.id} | ${option.broadName} > ${option.specificName}${example}`;
}

/**
 * The user message for one request: the topic list in its fixed order, then the marked-off
 * blocker exactly as the tidy step built it.
 */
export function userMessageOf(
  request: Pick<TidyProviderRequest, 'topicOptions' | 'blockerText'>,
): string {
  const lines = request.topicOptions.map(topicLine);
  return [TOPIC_LIST_HEADING, ...lines, '', request.blockerText].join('\n');
}
