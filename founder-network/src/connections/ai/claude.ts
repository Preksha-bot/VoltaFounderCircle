/**
 * The AI service behind the tidy step: Claude Sonnet 5.5, on Claude's own API (ASSUMPTIONS C1).
 *
 * Chosen by Preksha on 27 Nov 2026 from the AI service test of 26 Nov (its runner and results
 * stay with the prototype): 19 of the 24 marks a script can count, no
 * fallback card, the slowest card 3.6 s, about US$0.013 a blocker. It was the best trade-off
 * between speed, correct answers and cost. This adapter sends exactly what that test sent
 * Sonnet 5.5: the same model, effort, answer format and request text, so the test's figures
 * describe what the app does.
 *
 * Implements `TidyProvider` (`../types.ts`): ONE request per blocker, with the tidy step's
 * instructions as the system prompt and the topic list and marked-off blocker as the user message
 * (`./request-text.ts`). The answer's shape is enforced by structured outputs
 * (`output_config.format`). The adapter does not check, repair or interpret the answer: every
 * check stays in `src/features/tidy`.
 *
 * - **No retry.** The SDK's own retries are off (`maxRetries: 0`), as the port asks.
 * - **The wait is the tidy step's.** The request's signal is passed to the SDK, so the call is
 *   dropped when the tidy step stops waiting (C8: `AI_TIMEOUT_MS`).
 * - **Server-side fallbacks are on** (`fallbacks: "default"`), as the claude-api skill asks: if
 *   Sonnet 5.5 declines a request in a category Anthropic reroutes, another Claude model answers
 *   it in the same call. A decline that is not rerouted is a rejection, and so a fallback card.
 * - **Nothing is logged here** (privacy rules 5 and 6), and no error this file throws carries
 *   text from the request or the answer: the SDK's own error messages can quote the API's
 *   answer, so they are replaced by errors naming the kind of failure only.
 *
 * Data terms: Anthropic keeps API requests for up to 30 days unless a zero-retention agreement is
 * signed, and processes them in the United States or worldwide (checked 20 Nov 2026). Only text
 * that layer 1 has already scrubbed of known names and contact details is sent (privacy rule 7).
 */

import 'server-only';

import Anthropic from '@anthropic-ai/sdk';
import { transformJSONSchema } from '@anthropic-ai/sdk/lib/transform-json-schema';

import type { TidyProvider } from '../types';

import { userMessageOf } from './request-text';

/** C1: the model. An exact id from Anthropic's model list, with no date suffix. */
export const CLAUDE_MODEL = 'claude-sonnet-5-5';

/**
 * How hard the model thinks before it answers. `low`, the level the 26 Nov test was run at:
 * Sonnet 5.5's own default is `high`, which is slower and was not tested.
 */
export const CLAUDE_EFFORT = 'low';

/**
 * The most tokens one answer may use, thinking included. Far above a card's few hundred words,
 * and the figure the test ran with.
 */
export const CLAUDE_MAX_TOKENS = 16_000;

/**
 * A last limit on one call, in milliseconds, should the tidy step's signal never fire. The tidy
 * step stops waiting much sooner (`AI_TIMEOUT_MS`, at most 60 seconds).
 */
const CLAUDE_CLIENT_TIMEOUT_MS = 60_000;

/** The beta that turns on server-side fallbacks with `fallbacks: "default"`. */
const SERVER_SIDE_FALLBACK_BETA = 'server-side-fallback-2026-07-01';

/** The model declined to answer (a `refusal` stop reason that no fallback model took over). */
export class ClaudeRefusedError extends Error {
  constructor() {
    super('The AI service declined to answer.');
    this.name = 'ClaudeRefusedError';
  }
}

/** Why an answer could not be read. */
export type UnreadableAnswerReason = 'no_text' | 'not_json' | 'truncated';

/** The AI service answered, but not with one complete JSON object. */
export class ClaudeAnswerUnreadableError extends Error {
  readonly reason: UnreadableAnswerReason;

  constructor(reason: UnreadableAnswerReason) {
    super(`The AI service's answer could not be read (${reason}).`);
    this.name = 'ClaudeAnswerUnreadableError';
    this.reason = reason;
  }
}

/** Claude's API turned the request down with an HTTP error (a bad key, a limit, an outage). */
export class ClaudeRequestFailedError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`The AI service turned the request down (HTTP ${status}).`);
    this.name = 'ClaudeRequestFailedError';
    this.status = status;
  }
}

/** What the adapter needs. */
export interface ClaudeTidyProviderOptions {
  /** `ANTHROPIC_API_KEY`. Never logged. */
  readonly apiKey: string;
  /** Another client, for a test. By default one is made from `apiKey`. */
  readonly client?: Pick<Anthropic, 'beta'>;
}

/** The structured-output format for the tidy step's answer schema, in the form Claude accepts. */
export function claudeOutputFormat(answerJsonSchema: Readonly<Record<string, unknown>>): {
  readonly type: 'json_schema';
  readonly schema: Record<string, unknown>;
} {
  // Claude accepts a subset of JSON Schema. The SDK's transform moves what it does not accept
  // (lengths, item counts) into the descriptions; the tidy step's answer check still checks
  // every limit (`src/features/tidy/answer-check.ts`).
  return { type: 'json_schema', schema: transformJSONSchema({ ...answerJsonSchema }) };
}

/** The parts of a Claude message the adapter reads. */
type ClaudeMessage = Pick<Anthropic.Beta.BetaMessage, 'stop_reason' | 'content'>;

/**
 * Reads the one JSON object of an answer.
 *
 * @returns the answer, parsed and unchecked.
 * @throws ClaudeRefusedError for a `refusal`; ClaudeAnswerUnreadableError when the answer was cut
 *   off, holds no text, or is not JSON.
 */
export function readClaudeAnswer(message: ClaudeMessage): unknown {
  if (message.stop_reason === 'refusal') throw new ClaudeRefusedError();
  if (message.stop_reason === 'max_tokens') throw new ClaudeAnswerUnreadableError('truncated');
  // A thinking block can come first: the answer is the text blocks, read by type.
  const text = message.content
    .flatMap((block) => (block.type === 'text' ? [block.text] : []))
    .join('');
  if (text.trim() === '') throw new ClaudeAnswerUnreadableError('no_text');
  try {
    const answer: unknown = JSON.parse(text);
    return answer;
  } catch {
    throw new ClaudeAnswerUnreadableError('not_json');
  }
}

/**
 * Replaces an error of the SDK with one that names the kind of failure only.
 *
 * @returns the error to reject with: an HTTP status as `ClaudeRequestFailedError`, or the error
 *   itself when it is not an answer from the API (the tidy step's abort, a network failure). The
 *   tidy step logs the error's name only, whatever it is.
 */
export function toClaudeError(error: unknown): unknown {
  if (error instanceof Anthropic.APIUserAbortError) return error;
  if (error instanceof Anthropic.APIError && typeof error.status === 'number') {
    return new ClaudeRequestFailedError(error.status);
  }
  return error;
}

/**
 * Builds the adapter. It makes no call until `complete` is.
 *
 * @returns a `TidyProvider` named `claude-sonnet-5-5`, the name the tidy step's log lines carry.
 */
export function createClaudeTidyProvider(options: ClaudeTidyProviderOptions): TidyProvider {
  const client =
    options.client ??
    new Anthropic({
      apiKey: options.apiKey,
      maxRetries: 0,
      timeout: CLAUDE_CLIENT_TIMEOUT_MS,
      // Pinned: left unset, the SDK takes its level from ANTHROPIC_LOG, and at `debug` it prints
      // each request with its body, which is an unfinished blocker (privacy rules 5 and 6).
      logLevel: 'warn',
    });

  return {
    name: CLAUDE_MODEL,
    async complete(request) {
      let message: ClaudeMessage;
      try {
        message = await client.beta.messages.create(
          {
            model: CLAUDE_MODEL,
            max_tokens: CLAUDE_MAX_TOKENS,
            betas: [SERVER_SIDE_FALLBACK_BETA],
            fallbacks: 'default',
            system: request.instructions,
            messages: [{ role: 'user', content: userMessageOf(request) }],
            output_config: {
              effort: CLAUDE_EFFORT,
              format: claudeOutputFormat(request.answerJsonSchema),
            },
          },
          { signal: request.signal },
        );
      } catch (error) {
        throw toClaudeError(error);
      }
      return readClaudeAnswer(message);
    },
  };
}
