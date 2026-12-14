/**
 * The "Founder directory" tab of the network page: the companies whose founders are listed with
 * their consent, each with a card that opens in place (F5, F6; spec 01 P-10; Preksha, 30 Nov:
 * the company card and the search, which depart from Laura 20 Nov, L4, "name and company ...
 * nothing more detailed"). The list starts from Volta's consent list: a founder on it is shown
 * until they switch themselves off in Settings, and one not on it is shown once they switch
 * themselves on. Who is listed, and which details each company and founder gave, is the
 * database's to say; this part only renders what `getFounderDirectory(ctx)` returned.
 *
 * WHERE IT GOES: `src/app/(os)/network/page.tsx`, under the tabs, when `?tab=directory` is open.
 * The page passes what `getFounderDirectory(ctx)` returned, in the order given (companies by
 * name, founders by name).
 *
 * WHAT IT RENDERS: one line saying who is on the list and where a founder adds or removes
 * themselves (our section of Settings, F6); then the search box and one row per company
 * (`DirectoryList`), or one plain line when nobody is listed.
 *
 * A Server Component; the search and the cards are the Client Component `DirectoryList`.
 */

import Link from 'next/link';
import type { ReactElement } from 'react';

import { EmptyState, Stack, Text } from '@/ui';

import { boardCopy } from '../copy';
import { NETWORK_SETTINGS_ADDRESS } from '../network-addresses';
import type { DirectoryEntry } from '../types';

import { DirectoryList } from './DirectoryList';

/** Props of `FounderDirectoryPanel`. */
export interface FounderDirectoryPanelProps {
  /** From `getFounderDirectory(ctx)`. May be empty: nobody on the consent list, nobody on. */
  readonly entries: readonly DirectoryEntry[];
}

/** Renders the directory. The viewer's own company is in it when they are listed. */
export function FounderDirectoryPanel({ entries }: FounderDirectoryPanelProps): ReactElement {
  return (
    <section aria-label={boardCopy.tabDirectory}>
      <Stack gap="4">
        <Text size="sm" tone="muted">
          {boardCopy.directoryIntro}{' '}
          <Link href={NETWORK_SETTINGS_ADDRESS}>{boardCopy.directorySettingsLink}</Link>
        </Text>
        {entries.length === 0 ? (
          <EmptyState title={boardCopy.directoryEmptyTitle} />
        ) : (
          <DirectoryList entries={entries} />
        )}
      </Stack>
    </section>
  );
}
