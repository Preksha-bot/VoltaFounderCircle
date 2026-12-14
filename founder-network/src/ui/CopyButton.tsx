'use client';

/**
 * A button that copies a piece of text to the clipboard and says so.
 *
 * Used where the OS hands over to the founders' own tools (spec 04: the message to paste into
 * Slack or an email after picking a call time). Nothing is sent anywhere: the text only goes
 * to the clipboard of the person who pressed the button.
 *
 * The result (that the text was copied, or that copying failed) appears beside the button in a
 * polite live region, so it is seen and also read by a screen reader. It clears after a few
 * seconds. The kit holds no wording: all three strings come from the feature that uses it.
 */

import { useEffect, useState, type ReactElement } from 'react';

import { Button } from './Button';
import type { ButtonSize, ButtonVariant } from './button-style';
import styles from './CopyButton.module.css';

/** Props for {@link CopyButton}. */
export interface CopyButtonProps {
  /** The text put on the clipboard. */
  readonly text: string;
  /** The button's words, from the feature's `copy.ts`. */
  readonly label: string;
  /** What is shown and announced once the text is on the clipboard. */
  readonly copiedLabel: string;
  /** What is shown and announced when the browser refuses. */
  readonly failedLabel: string;
  /** The button's look. Defaults to `secondary`. */
  readonly variant?: ButtonVariant;
  /** The button's size. Defaults to `sm`. */
  readonly size?: ButtonSize;
  /** Called after the text has been copied, for a feature that needs to act on the tap. */
  readonly onCopied?: () => void;
}

/** How long the result stays on screen, in milliseconds. */
const RESULT_VISIBLE_MS = 4000;

type CopyResult = 'none' | 'copied' | 'failed';

/** Renders a button that copies `text`, with a live result message beside it. */
export function CopyButton({
  text,
  label,
  copiedLabel,
  failedLabel,
  variant = 'secondary',
  size = 'sm',
  onCopied,
}: CopyButtonProps): ReactElement {
  const [result, setResult] = useState<CopyResult>('none');

  useEffect(() => {
    if (result === 'none') {
      return undefined;
    }
    const timer = window.setTimeout(() => setResult('none'), RESULT_VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [result]);

  async function copy(): Promise<void> {
    try {
      // Throws when the page is not served securely or the browser denies clipboard access.
      await navigator.clipboard.writeText(text);
    } catch {
      setResult('failed');
      return;
    }
    setResult('copied');
    onCopied?.();
  }

  const messages: Readonly<Record<CopyResult, string>> = {
    none: '',
    copied: copiedLabel,
    failed: failedLabel,
  };
  return (
    <span className={styles.copy}>
      <Button variant={variant} size={size} onClick={() => void copy()}>
        {label}
      </Button>
      <span role="status" className={styles.result}>
        {messages[result]}
      </span>
    </span>
  );
}
