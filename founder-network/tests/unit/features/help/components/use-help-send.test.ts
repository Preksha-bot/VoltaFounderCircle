/**
 * Tests for how the reply form and the call-offer form send (`useHelpSend`; spec 08 S9;
 * phase2-code-standards, section 5): one id for every press, a refused send kept to be shown, a
 * saved one reported once, and a request that never arrived turned into a refusal.
 *
 * The tests run in Node, with no browser to render into, so React's three state hooks are
 * replaced with plain cells that last for one test: calling the hook again stands for the form
 * rendering again, and a transition's work is kept so the test can wait for it.
 */

import type * as ReactModule from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useHelpSend, type HelpSend } from '@/features/help/components/use-help-send';
import type { ActionError, ActionResult } from '@/lib/action-result';

/** What the stand-in hooks remember between two "renders" of one test. */
const memory = vi.hoisted(() => ({
  ref: null as { current: unknown } | null,
  state: { isSet: false, value: undefined as unknown },
  transitions: [] as Promise<void>[],
}));

vi.mock('react', async (importOriginal) => {
  const original = await importOriginal<typeof ReactModule>();
  return {
    ...original,
    useRef: (initial: unknown) => (memory.ref ??= { current: initial }),
    useState: (initial: unknown) => {
      if (!memory.state.isSet) memory.state = { isSet: true, value: initial };
      const set = (next: unknown): void => {
        memory.state.value = next;
      };
      return [memory.state.value, set];
    },
    useTransition: () => [
      false,
      (work: () => Promise<void>): void => {
        memory.transitions.push(work());
      },
    ],
  };
});

const REFUSED: ActionError = {
  code: 'invalid_input',
  reason: 'reply_empty',
  message: 'Write a few lines before you send.',
};

/** A Server Action that answers the same thing every time, and remembers the ids it was sent. */
function actionAnswering(
  answer: ActionResult<unknown>,
): ReturnType<typeof vi.fn<(id: string) => Promise<ActionResult<unknown>>>> {
  return vi.fn<(id: string) => Promise<ActionResult<unknown>>>().mockResolvedValue(answer);
}

/**
 * "Renders" the form: with the stand-in hooks, calling the hook is all a render is. Under this
 * name because a test is not a component, which is where a function named `use…` belongs.
 */
const renderForm = useHelpSend;

/** Waits for every send started so far, then renders the form again. */
async function afterSending(onSent: () => void): Promise<HelpSend> {
  await Promise.all(memory.transitions);
  return renderForm(onSent);
}

beforeEach(() => {
  memory.ref = null;
  memory.state = { isSet: false, value: undefined };
  memory.transitions = [];
});

describe('useHelpSend', () => {
  it('starts with nothing refused and nothing on its way', () => {
    const form = renderForm(() => undefined);

    expect(form.failure).toBeNull();
    expect(form.isSending).toBe(false);
  });

  it('sends the same id at every press, so a second press can never make a second copy (S9)', async () => {
    const onSent = vi.fn();
    const refusing = actionAnswering({ ok: false, error: REFUSED });
    const saving = actionAnswering({ ok: true, value: { wasNew: true } });

    renderForm(onSent).send(refusing);
    (await afterSending(onSent)).send(saving);
    await afterSending(onSent);

    const [firstId] = refusing.mock.calls[0] ?? [];
    expect(firstId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(saving).toHaveBeenCalledWith(firstId);
  });

  it('keeps a refusal for the form to show, and does not report the help as sent', async () => {
    const onSent = vi.fn();

    renderForm(onSent).send(actionAnswering({ ok: false, error: REFUSED }));
    const form = await afterSending(onSent);

    expect(form.failure).toEqual(REFUSED);
    expect(onSent).not.toHaveBeenCalled();
  });

  it('clears the last refusal when the next send starts, and reports a saved send once', async () => {
    const onSent = vi.fn();
    renderForm(onSent).send(actionAnswering({ ok: false, error: REFUSED }));

    (await afterSending(onSent)).send(actionAnswering({ ok: true, value: { wasNew: true } }));
    const form = await afterSending(onSent);

    expect(form.failure).toBeNull();
    expect(onSent).toHaveBeenCalledTimes(1);
  });

  it('turns a request that never reached the server into a refusal, not a throw', async () => {
    const onSent = vi.fn();
    const unreachable = vi
      .fn<(id: string) => Promise<ActionResult<unknown>>>()
      .mockRejectedValue(new Error('Failed to fetch'));

    renderForm(onSent).send(unreachable);
    const form = await afterSending(onSent);

    expect(form.failure).toMatchObject({ code: 'unavailable', reason: 'request_failed' });
    expect(onSent).not.toHaveBeenCalled();
  });
});
