/**
 * The facts of one blocker at the top of its own page: who posted it, the topic, who sees it,
 * the status, how long it has been open, how many founders were asked and how it ended (F14;
 * spec 01 L-1; CONTRACTS, position 19).
 *
 * The same facts, from the same row, as the dashboard shows for this blocker. The headline is
 * the page's title; the blocker's original text and its wording are not shown on either page.
 */

import type { ReactElement } from 'react';

import { formatDate } from '@/lib/format';
import { Badge, Card, DefinitionList, Inline, TopicLabel } from '@/ui';

import { staffCopy } from '../copy';
import type { StaffBlockerRow } from '../types';

import { StaffOutcomeCell } from './StaffOutcomeCell';

/** Props of `StaffBlockerFacts`. */
export interface StaffBlockerFactsProps {
  /** The blocker's dashboard row. */
  readonly row: StaffBlockerRow;
}

const copy = staffCopy.table;

/** Renders the blocker's facts as a card of "name: value" rows. */
export function StaffBlockerFacts({ row }: StaffBlockerFactsProps): ReactElement {
  return (
    <Card heading={staffCopy.blockerPage.factsHeading}>
      <DefinitionList
        items={[
          {
            term: staffCopy.blockerPage.postedBy,
            description: copy.postedBy(row.asker.fullName, row.asker.companyName),
          },
          {
            term: copy.topic,
            description: (
              <TopicLabel broad={row.topic.broadName} specific={row.topic.specificName} />
            ),
          },
          {
            term: copy.sharingChoice,
            description: staffCopy.sharingChoiceLabels[row.sharingChoice],
          },
          {
            term: copy.status,
            description: (
              <Inline gap="1">
                <Badge tone={row.status === 'open' ? 'outline' : 'success'}>
                  {staffCopy.statusLabels[row.status]}
                </Badge>
                {row.isOpenTooLong && <Badge tone="warning">{copy.openTooLong}</Badge>}
              </Inline>
            ),
          },
          { term: copy.posted, description: formatDate(row.postedAt) },
          { term: copy.daysOpen, description: row.daysOpen },
          { term: copy.asksSent, description: row.asksSentCount },
          { term: copy.outcome, description: <StaffOutcomeCell row={row} /> },
        ]}
      />
    </Card>
  );
}
