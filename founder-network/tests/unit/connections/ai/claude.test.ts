/**
 * Tests of the Claude Sonnet 5.5 adapter (`src/connections/ai/claude.ts`, ASSUMPTIONS C1) and the request text it
 * sends (`src/connections/ai/request-text.ts`), with a fake client: no test reaches Anthropic (standards,
 * section 9). That the real API accepts this request was shown by the AI service test of
 * 26 Nov 2026, which sent the same request.
 */

import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi, type Mock } from 'vitest';

import type { TidyProviderRequest, TidyTopicOption } from '@/connections/types';

import {
  CLAUDE_EFFORT,
  CLAUDE_MAX_TOKENS,
  CLAUDE_MODEL,
  ClaudeAnswerUnreadableError,
  ClaudeRefusedError,
  ClaudeRequestFailedError,
  claudeOutputFormat,
  createClaudeTidyProvider,
} from '@/connections/ai/claude';
import { TOPIC_LIST_HEADING, topicLine, userMessageOf } from '@/connections/ai/request-text';

const ANSWER = { is_blocker: false, blocker: null, split: null };

/**
 * A small answer schema. The tidy step's own (`src/features/tidy/schemas.ts`) is above this layer;
 * the adapter carries whatever schema it is handed.
 */
const ANSWER_JSON_SCHEMA: Readonly<Record<string, unknown>> = {
  type: 'object',
  properties: { is_blocker: { type: 'boolean' }, summary: { type: 'string', maxLength: 140 } },
  required: ['is_blocker', 'summary'],
  additionalProperties: false,
};

const TOPIC_OPTIONS: readonly TidyTopicOption[] = [
  {
    id: 'pilot-to-paid',
    broadName: 'Sales',
    specificName: 'Turning a pilot into paid',
    example: 'A free pilot or trial that needs to become a contract',
  },
  { id: 'hiring-first', broadName: 'People', specificName: 'First hires', example: null },
];

/** A made-up blocker, already marked off as the tidy step marks it. */
const BLOCKER_TEXT =
  '<founder_text>Our pilot customer will not commit to a paid plan.</founder_text>';

function requestFor(signal: AbortSignal = new AbortController().signal): TidyProviderRequest {
  return {
    instructions: 'Tidy one blocker.',
    blockerText: BLOCKER_TEXT,
    topicOptions: TOPIC_OPTIONS,
    answerJsonSchema: ANSWER_JSON_SCHEMA,
    signal,
  };
}

/** A Claude message as the API returns it: a thinking block first, then the text blocks. */
function message(stopReason: string, texts: readonly string[]): Record<string, unknown> {
  return {
    model: CLAUDE_MODEL,
    stop_reason: stopReason,
    content: [
      { type: 'thinking', thinking: '', signature: 'made-up' },
      ...texts.map((text) => ({ type: 'text', text })),
    ],
    usage: { input_tokens: 5600, output_tokens: 180 },
  };
}

/** The shape of a fake `beta.messages.create`: the request's parameters, then its options. */
type FakeCreate = (
  params: Record<string, unknown>,
  options?: { readonly signal?: AbortSignal },
) => Promise<unknown>;

function fakeClient(answer: () => Promise<unknown>): {
  client: Pick<Anthropic, 'beta'>;
  create: Mock<FakeCreate>;
} {
  const create = vi.fn<FakeCreate>(answer);
  // A test double: the adapter calls `beta.messages.create` and nothing else.
  const client = { beta: { messages: { create } } } as unknown as Pick<Anthropic, 'beta'>;
  return { client, create };
}

function providerAnswering(answer: () => Promise<unknown>): {
  provider: ReturnType<typeof createClaudeTidyProvider>;
  create: Mock<FakeCreate>;
} {
  const { client, create } = fakeClient(answer);
  return {
    provider: createClaudeTidyProvider({ apiKey: 'made-up-test-key', client }),
    create,
  };
}

describe('the Claude Sonnet 5.5 adapter (C1)', () => {
  it('is named by its model, the name the tidy step logs', () => {
    expect(providerAnswering(() => Promise.resolve(null)).provider.name).toBe('claude-sonnet-5-5');
  });

  it('sends one request: the model, low effort, the fallbacks, the instructions, the topic list and blocker, the answer shape and the signal', async () => {
    const { provider, create } = providerAnswering(() =>
      Promise.resolve(message('end_turn', [JSON.stringify(ANSWER)])),
    );
    const signal = new AbortController().signal;

    await provider.complete(requestFor(signal));

    expect(create).toHaveBeenCalledTimes(1);
    const [params, options] = create.mock.calls[0] ?? [];
    expect(params).toEqual({
      model: 'claude-sonnet-5-5',
      max_tokens: CLAUDE_MAX_TOKENS,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: 'Tidy one blocker.',
      messages: [{ role: 'user', content: userMessageOf(requestFor()) }],
      output_config: {
        effort: CLAUDE_EFFORT,
        format: { type: 'json_schema', schema: claudeOutputFormat(ANSWER_JSON_SCHEMA).schema },
      },
    });
    expect(CLAUDE_EFFORT).toBe('low');
    expect(options?.signal).toBe(signal);
  });

  it('returns the JSON of the text blocks, read by type, and does not check it', async () => {
    const notOurShape = { anything: 'at all' };
    const { provider } = providerAnswering(() =>
      Promise.resolve(message('end_turn', [JSON.stringify(notOurShape)])),
    );

    // Checking the answer is the tidy step's job (src/features/tidy/answer-check.ts).
    await expect(provider.complete(requestFor())).resolves.toEqual(notOurShape);
  });

  it('rejects a refusal, so the tidy step shows the fallback card (C8)', async () => {
    const { provider } = providerAnswering(() => Promise.resolve(message('refusal', [])));

    await expect(provider.complete(requestFor())).rejects.toBeInstanceOf(ClaudeRefusedError);
  });

  it.each([
    ['truncated', message('max_tokens', ['{"is_blocker": tr'])],
    ['no_text', message('end_turn', [])],
    ['not_json', message('end_turn', ['Here is the card you asked for.'])],
  ])('rejects an answer it cannot read: %s', async (reason, answer) => {
    const { provider } = providerAnswering(() => Promise.resolve(answer));

    const rejection = provider.complete(requestFor());

    await expect(rejection).rejects.toBeInstanceOf(ClaudeAnswerUnreadableError);
    await expect(rejection).rejects.toMatchObject({ reason });
  });

  it('turns an API error into one naming the status only, never the API message', async () => {
    const apiMessage = 'messages.0.content: Our pilot customer will not commit';
    const { provider } = providerAnswering(() =>
      Promise.reject(
        Anthropic.APIError.generate(429, { type: 'error' }, apiMessage, new Headers()),
      ),
    );

    const rejection = provider.complete(requestFor());

    await expect(rejection).rejects.toBeInstanceOf(ClaudeRequestFailedError);
    await expect(rejection).rejects.toMatchObject({ status: 429 });
    await expect(rejection).rejects.not.toThrow(/pilot/);
  });

  it('passes the abort through when the tidy step stops waiting, and makes no second call', async () => {
    const { provider, create } = providerAnswering(() =>
      Promise.reject(new Anthropic.APIUserAbortError()),
    );

    await expect(provider.complete(requestFor())).rejects.toBeInstanceOf(
      Anthropic.APIUserAbortError,
    );
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('makes no call until it is asked to', () => {
    const { create } = providerAnswering(() => Promise.resolve(null));

    expect(create).not.toHaveBeenCalled();
  });
});

describe('the answer format', () => {
  it('keeps the schema Claude enforces, and moves the limits it does not accept into the description', () => {
    const { type, schema } = claudeOutputFormat(ANSWER_JSON_SCHEMA);

    expect(type).toBe('json_schema');
    expect(schema).toMatchObject({
      type: 'object',
      required: ['is_blocker', 'summary'],
      properties: { summary: { type: 'string', description: expect.stringContaining('140') } },
    });
    // The tidy step's answer check still holds the founder's card to every limit.
    expect(schema).not.toHaveProperty(['properties', 'summary', 'maxLength']);
  });
});

describe('the request text (C2)', () => {
  it('writes each topic as one line, with its example when it has one', () => {
    expect(TOPIC_OPTIONS.map(topicLine)).toEqual([
      '- pilot-to-paid | Sales > Turning a pilot into paid: A free pilot or trial that needs to become a contract',
      '- hiring-first | People > First hires',
    ]);
  });

  it('sends the topic list in its order, then the blocker exactly as the tidy step marked it', () => {
    expect(userMessageOf(requestFor()).split('\n')).toEqual([
      TOPIC_LIST_HEADING,
      ...TOPIC_OPTIONS.map(topicLine),
      '',
      BLOCKER_TEXT,
    ]);
  });
});
