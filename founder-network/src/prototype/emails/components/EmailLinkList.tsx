/**
 * PROTOTYPE ONLY. The links of an opened email, as real links, so the no-login Confirm pages
 * ("Stop these emails", "Not this time", "Did you and … talk?") and the pages behind sign-in can
 * be opened from the outbox as a founder would open them from their inbox.
 *
 * Each is a plain `<a>` that opens a new tab: the address is whatever the email carries (this
 * site's, with the token in it), and only web addresses reach this list
 * (`../email-links.ts`). A Server Component.
 */

import type { ReactElement } from 'react';

import { SectionHeading, Stack, Text } from '@/ui';

import { outboxCopy } from '../copy';

import styles from './EmailLinkList.module.css';

/** Props of `EmailLinkList`. */
export interface EmailLinkListProps {
  /** The email's web links, in the order a reader meets them. */
  readonly links: readonly string[];
}

/** Renders the links under their heading, or one line when the email has none. */
export function EmailLinkList({ links }: EmailLinkListProps): ReactElement {
  return (
    <Stack gap="2">
      <SectionHeading level={3} variant="label">
        {outboxCopy.linksHeading}
      </SectionHeading>
      {links.length === 0 ? (
        <Text size="sm" tone="muted">
          {outboxCopy.noLinks}
        </Text>
      ) : (
        <>
          <Text size="sm" tone="muted">
            {outboxCopy.linksHint}
          </Text>
          <Stack as="ul" gap="1">
            {links.map((link) => (
              <li key={link}>
                <a className={styles.link} href={link} target="_blank" rel="noopener noreferrer">
                  {link}
                </a>
              </li>
            ))}
          </Stack>
        </>
      )}
    </Stack>
  );
}
