/**
 * One detail of the hand-off as plain text, under its small label, with its own "Copy" (spec 07
 * A2.2: the name, the address and the message are always shown as text, whatever buttons are
 * also shown).
 *
 * The button's three wordings (its label, and what it answers with once pressed) all come from
 * this feature's `copy.ts`: nothing is left to the UI kit's defaults (standards section 5).
 *
 * No directive: it is rendered inside the hand-off panel, on whichever side that is.
 */

import type { ReactElement } from 'react';

import { CopyableText, Stack, Text } from '@/ui';

import { helpCopy } from '../copy';

/** Props of `CopyableDetail`. */
export interface CopyableDetailProps {
  /** What the detail is: "Name", "Email address", "Message". */
  readonly label: string;
  /** The detail itself, shown and copied exactly as given. */
  readonly text: string;
}

/** Renders the label, the text in a quiet box, and the "Copy" button that announces its result. */
export function CopyableDetail({ label, text }: CopyableDetailProps): ReactElement {
  return (
    <Stack gap="1">
      <Text size="xs" tone="faint">
        {label}
      </Text>
      <CopyableText
        text={text}
        copyLabel={helpCopy.copy}
        copiedLabel={helpCopy.copied}
        failedLabel={helpCopy.copyFailed}
      />
    </Stack>
  );
}
