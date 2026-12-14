/**
 * The "Help you've given" page, `/network/help-given` (Preksha, 30 Nov; ASSUMPTIONS G19).
 *
 * WHERE IT GOES: the help feature's own page only (CONTRACTS section 0, rule 10). The page loads
 * `listHelpGiven(ctx)` and renders this. The network page reaches it through the "Help you've
 * given" button beside "Past blockers".
 *
 * WHAT IT RENDERS: the page title with a link back to the network page and one line saying what
 * the list is, then one entry per reply or call offer the founder sent, newest first
 * (`./HelpGivenItem.tsx`), or a line saying there is none yet.
 *
 * A Server Component.
 */

import type { ReactElement } from 'react';

import { BackLink, EmptyState, PageHeader, Stack } from '@/ui';

import { NETWORK_PATH } from '../addresses';
import { helpCopy } from '../copy';
import type { HelpGivenView } from '../types';

import { HelpGivenItem } from './HelpGivenItem';

/** Props of `HelpGivenPanel`. */
export interface HelpGivenPanelProps {
  /** From `listHelpGiven(ctx)`. */
  readonly view: HelpGivenView;
}

/** Renders the "Help you've given" page's title and list. */
export function HelpGivenPanel({ view }: HelpGivenPanelProps): ReactElement {
  return (
    <>
      <PageHeader
        title={helpCopy.helpGivenTitle}
        lead={helpCopy.helpGivenLead}
        back={<BackLink href={NETWORK_PATH}>{helpCopy.backToNetwork}</BackLink>}
      />
      {view.entries.length === 0 ? (
        <EmptyState title={helpCopy.helpGivenEmpty}>{helpCopy.helpGivenEmptyDetail}</EmptyState>
      ) : (
        <Stack as="ul" gap="2h">
          {view.entries.map((entry) => (
            <HelpGivenItem key={`${entry.kind}:${entry.id}`} entry={entry} now={view.now} />
          ))}
        </Stack>
      )}
    </>
  );
}
