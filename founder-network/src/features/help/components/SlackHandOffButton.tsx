'use client';

/**
 * "Message on Slack" in the hand-off panel (spec 07 A2.3 to A2.5, D4.3; CONTRACTS position 29).
 *
 * A Slack link cannot carry the message, so one tap does two things, in this order: it copies
 * the ready-written message, then opens the direct message with the helper. The founder pastes
 * and presses send. If the browser refuses the copy, the button says so; the message is on the
 * page with its own "Copy" either way.
 *
 * A Client Component because it reaches the clipboard. It is rendered only when the hand-off
 * holds a Slack link, which the server builds only when both IDs are held.
 */

import { useState, type ReactElement } from 'react';

import { Button, InlineMessage } from '@/ui';

import { helpCopy } from '../copy';

import { copyText, openOwnTool } from './browser-helpers';

/** Props of `SlackHandOffButton`. */
export interface SlackHandOffButtonProps {
  /** The ready-written message to put on the clipboard. */
  readonly message: string;
  /** `slack://user?team=…&id=…`, built on the server from IDs only (spec 07 A2.4). */
  readonly slackUrl: string;
}

/** Whether the last tap's copy worked. */
type CopyOutcome = 'none' | 'copied' | 'failed';

/** Renders the button and, after a tap, what to do next in Slack. */
export function SlackHandOffButton({ message, slackUrl }: SlackHandOffButtonProps): ReactElement {
  const [outcome, setOutcome] = useState<CopyOutcome>('none');

  function copyAndOpen(): void {
    // Both start inside the tap itself: a browser allows a copy and an app link only then.
    void copyText(message).then((wasCopied) => setOutcome(wasCopied ? 'copied' : 'failed'));
    openOwnTool(slackUrl);
  }

  return (
    <>
      <Button size="sm" onClick={copyAndOpen}>
        {helpCopy.messageOnSlack}
      </Button>
      {outcome === 'copied' && <InlineMessage tone="success">{helpCopy.slackCopied}</InlineMessage>}
      {outcome === 'failed' && (
        <InlineMessage tone="warning">{helpCopy.slackCopyFailed}</InlineMessage>
      )}
    </>
  );
}
