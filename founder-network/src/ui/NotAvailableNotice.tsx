/**
 * The whole of a page for a person who may not use it: one notice in the page's column, and
 * nothing of the feature (CONTRACTS section 0, rule 7; ASSUMPTIONS I3).
 *
 * Every page under `/network` and `/staff` shows it when the guard answers "not available": the
 * off switch is set, the founder is not on the pilot list, or the person's role does not open
 * that page. The words are the guard's own; this component holds none.
 */

import type { ReactElement } from 'react';

import { Notice } from './Notice';
import { PageContainer, type PageContainerProps } from './PageContainer';

/** Props for {@link NotAvailableNotice}. */
export interface NotAvailableNoticeProps {
  /** Why the page is not available, in words that are safe to show (`accessError(reason).message`). */
  readonly message: string;
  /** The column's width: the same as the page would have had, so the layout does not jump. */
  readonly width?: PageContainerProps['width'];
}

/** Renders the notice in the page's column. */
export function NotAvailableNotice({ message, width }: NotAvailableNoticeProps): ReactElement {
  return (
    <PageContainer width={width}>
      <Notice>{message}</Notice>
    </PageContainer>
  );
}
