/**
 * The words each "Copy" button of the hand-off panel answers with (spec 07 A2.2; standards
 * section 5: every on-screen string comes from a `copy.ts`).
 *
 * The answer shows only after a press, which a server render cannot make. So the UI kit's
 * `CopyableText` is replaced by one that writes out the wording it was handed: the test is that
 * the help feature hands over its own, and leaves nothing to the kit's defaults.
 */

import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { helpCopy } from '@/features/help/copy';

import { CopyableDetail } from '@/features/help/components/CopyableDetail';

vi.mock('@/ui', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  CopyableText: (props: {
    readonly copyLabel?: string;
    readonly copiedLabel?: string;
    readonly failedLabel?: string;
  }): ReactElement =>
    createElement(
      'ul',
      null,
      createElement('li', null, `label: ${props.copyLabel ?? 'left to the kit'}`),
      createElement('li', null, `copied: ${props.copiedLabel ?? 'left to the kit'}`),
      createElement('li', null, `failed: ${props.failedLabel ?? 'left to the kit'}`),
    ),
}));

describe('CopyableDetail', () => {
  it('gives the "Copy" button its three wordings from the help feature\'s own copy', () => {
    const detail = renderToStaticMarkup(
      createElement(CopyableDetail, { label: 'Email address', text: 'mei@lumen.example' }),
    );

    expect(detail).toContain(`label: ${helpCopy.copy}`);
    expect(detail).toContain(`copied: ${helpCopy.copied}`);
    expect(detail).toContain(`failed: ${helpCopy.copyFailed}`);
    expect(detail).not.toContain('left to the kit');
  });
});
