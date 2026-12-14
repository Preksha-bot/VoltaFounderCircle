/**
 * The Past blockers page, `/network/past` (spec 01 P-5; ASSUMPTIONS B13, B14, B19; CONTRACTS
 * section 4).
 *
 * WHERE IT GOES: this feature's own page only (CONTRACTS section 0, rule 10). The page loads
 * `listPastBlockers(ctx)` and renders this.
 *
 * WHAT IT RENDERS: the page title with a link back to the network page and a lead that says
 * blockers stay here for 6 months after they close (B19), then one entry per ended blocker of
 * the founder's company that closed in those 6 months, most recently closed first. Each shows
 * ONLY the headline and topic, the final status, when it closed, that Volta's team closed it
 * when they did (I5), who helped (if the founder said) and the "What helped?" line. No
 * conversation appears here, and an entry is not a link: a reply or a call offer on a closed
 * blocker is out of view (B13). A blocker that was taken down is never here: it is gone (B18).
 *
 * A Server Component.
 */

import type { ReactElement } from 'react';

import { BackLink, Card, EmptyState, PageHeader, Stack, Tag, Text, TopicLabel } from '@/ui';

import { NETWORK_PATH } from '../addresses';
import { pagesCopy, takeDownCopy } from '../copy';
import type { PastBlocker } from '../types';

import { OutcomeSummary } from './OutcomeSummary';

/** Props of `PastBlockersPanel`. */
export interface PastBlockersPanelProps {
  /** From `listPastBlockers(ctx)`: closed in the last 6 months, most recently closed first. */
  readonly blockers: readonly PastBlocker[];
}

/** Renders the Past blockers page's title and list. */
export function PastBlockersPanel({ blockers }: PastBlockersPanelProps): ReactElement {
  return (
    <>
      <PageHeader
        title={pagesCopy.pastTitle}
        lead={takeDownCopy.pastLead}
        back={<BackLink href={NETWORK_PATH}>{pagesCopy.backToNetwork}</BackLink>}
      />
      {blockers.length === 0 ? (
        <EmptyState title={pagesCopy.pastEmpty}>{pagesCopy.pastEmptyDetail}</EmptyState>
      ) : (
        <Stack as="ul" gap="2h">
          {blockers.map((blocker) => (
            <Card as="li" variant="item" key={blocker.blockerId}>
              <Stack gap="2">
                <Text size="lg" weight="medium">
                  {blocker.headline}
                </Text>
                <div>
                  <Tag>
                    <TopicLabel
                      broad={blocker.topic.broadName}
                      specific={blocker.topic.specificName}
                    />
                  </Tag>
                </div>
                <OutcomeSummary outcome={blocker.outcome} />
              </Stack>
            </Card>
          ))}
        </Stack>
      )}
    </>
  );
}
