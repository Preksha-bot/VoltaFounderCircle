/**
 * PROTOTYPE ONLY. The frame both prototype pages are drawn in (`/prototype/emails`,
 * `/prototype/controls`): a label saying these are prototype tools, a link back to the stand-in
 * Founder OS, the page's title, and links between the two pages.
 *
 * The pages sit outside the `(os)` route group (CONTRACTS, section 4: "Those four render their
 * own `<main>`"), so the frame renders `<main>`. A Server Component.
 */

import type { ReactElement, ReactNode } from 'react';

import { DEFAULT_RETURN_TO } from '@/app-context/return-to';
import { BackLink, PageContainer, PageHeader, Stack, Tabs, Text } from '@/ui';

import { PROTOTYPE_CONTROLS_PATH, PROTOTYPE_EMAILS_PATH } from './addresses';
import { prototypeFrameCopy } from './copy';
import styles from './PrototypeFrame.module.css';

/** Which of the two prototype pages is open. */
export type PrototypePageId = 'emails' | 'controls';

/** Props of `PrototypeFrame`. */
export interface PrototypeFrameProps {
  /** The open page: its link in the strip is marked as the current one. */
  readonly currentPage: PrototypePageId;
  /** The page's title: its one `<h1>`. */
  readonly title: string;
  /** The line under the title saying what the page is for. */
  readonly lead: string;
  /** Optional controls at the right of the title. */
  readonly actions?: ReactNode;
  /** The page's own content. */
  readonly children: ReactNode;
}

/** Renders `<main>` with the frame around the page's content. */
export function PrototypeFrame({
  currentPage,
  title,
  lead,
  actions,
  children,
}: PrototypeFrameProps): ReactElement {
  return (
    <main className={styles.page}>
      <PageContainer>
        <Stack gap="5">
          <Stack gap="2">
            <p className={styles.label}>{prototypeFrameCopy.label}</p>
            <PageHeader
              title={title}
              lead={lead}
              actions={actions}
              back={<BackLink href={DEFAULT_RETURN_TO}>{prototypeFrameCopy.backToTheOs}</BackLink>}
            />
            <Text size="sm" tone="muted">
              {prototypeFrameCopy.notPartOfTheOs}
            </Text>
          </Stack>
          <Tabs
            label={prototypeFrameCopy.navigationLabel}
            currentId={currentPage}
            items={[
              { id: 'emails', href: PROTOTYPE_EMAILS_PATH, label: prototypeFrameCopy.emails },
              { id: 'controls', href: PROTOTYPE_CONTROLS_PATH, label: prototypeFrameCopy.controls },
            ]}
          />
          {children}
        </Stack>
      </PageContainer>
    </main>
  );
}
