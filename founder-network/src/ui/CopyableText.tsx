/**
 * A piece of text shown in a box with a Copy button under it.
 *
 * Used for the ready-made message a founder pastes into their own tool after picking a call
 * time (spec 04, "Copied message"). The text is selectable as a whole, so it can still be
 * copied by hand where the browser will not allow the button to do it.
 */

import type { ReactElement } from 'react';

import styles from './CopyableText.module.css';
import { CopyButton } from './CopyButton';

/** Props for {@link CopyableText}. */
export interface CopyableTextProps {
  /** The text shown, and copied when the button is pressed. Line breaks are kept. */
  readonly text: string;
  /** The Copy button's words, from the feature's `copy.ts`. */
  readonly copyLabel: string;
  /** What is shown and announced once copied. */
  readonly copiedLabel: string;
  /** What is shown and announced when the browser refuses. */
  readonly failedLabel: string;
  /**
   * Called after the text has been copied. A function cannot cross from a Server Component to
   * the browser, so pass this only from a Client Component.
   */
  readonly onCopied?: () => void;
}

/** Renders the text in a quiet box, with a `CopyButton` that announces the result. */
export function CopyableText({
  text,
  copyLabel,
  copiedLabel,
  failedLabel,
  onCopied,
}: CopyableTextProps): ReactElement {
  return (
    <div className={styles.copyable}>
      <p className={styles.text}>{text}</p>
      <CopyButton
        text={text}
        label={copyLabel}
        copiedLabel={copiedLabel}
        failedLabel={failedLabel}
        onCopied={onCopied}
      />
    </div>
  );
}
