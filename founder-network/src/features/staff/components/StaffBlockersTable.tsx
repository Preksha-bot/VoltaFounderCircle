/**
 * The table of blockers on the staff dashboard (F14; spec 01 L-1, L-5; ASSUMPTIONS I1, I6).
 *
 * One row per blocker it is given, in the order given (the view lists open ones first, then
 * newest first; the search above the table may hand over fewer rows): who asked, the topic, who
 * sees it, the status, how long it has been open, how many founders were asked, who helped and
 * how it ended. A row's label is the blocker's headline and nothing else of its text (CONTRACTS,
 * position 19).
 *
 * Laura 20 Nov, L2: for the staff role the headline links to the blocker's own page, where the
 * reply and the call offer are shown in full. A coach's table has no link, and that page refuses
 * a coach who types its address.
 *
 * It carries no directive of its own. The shared `Table` takes functions for its cells, and a
 * function cannot be handed from the server to the browser, so the columns are written here and
 * the table is rendered where its rows are: on the server by `StaffBlockersSection` while no
 * blocker has been posted, and otherwise inside `StaffBlockersSearch`, a Client Component (I6).
 * Everything it imports is therefore free of anything server-only. Read-only (spec 01 L-3).
 */

import Link from 'next/link';
import type { ReactElement } from 'react';

import { formatDate } from '@/lib/format';
import { Badge, Inline, Stack, Table, Text, TopicLabel, type TableColumn } from '@/ui';

import { staffCopy } from '../copy';
import { staffBlockerPath } from '../staff-addresses';
import type { StaffBlockerRow } from '../types';

import { StaffHelpList } from './StaffHelpList';
import { StaffOutcomeCell } from './StaffOutcomeCell';

/** Props of `StaffBlockersTable`. */
export interface StaffBlockersTableProps {
  /** The rows to show, already in the order to show them in. */
  readonly blockers: readonly StaffBlockerRow[];
  /** True for the staff role: each headline links to the blocker's own page (L2). */
  readonly linksToBlockerPages: boolean;
  /**
   * What the table shows, for a screen reader: by default "Every blocker in the programme, open
   * ones first, then newest first". The search passes its own while it narrows the rows.
   */
  readonly caption?: string;
}

const copy = staffCopy.table;

/** The first column: the headline, as a link for the staff role, and who asked under it. */
function blockerColumn(linksToBlockerPages: boolean): TableColumn<StaffBlockerRow> {
  return {
    id: 'blocker',
    header: copy.blocker,
    isRowHeader: true,
    cell: (row) => (
      <Stack gap="1">
        <Text as="span" weight="medium">
          {linksToBlockerPages ? (
            <Link href={staffBlockerPath(row.blockerId)}>{row.headline}</Link>
          ) : (
            row.headline
          )}
        </Text>
        <Text as="span" size="xs" tone="muted" weight="regular">
          {copy.postedBy(row.asker.fullName, row.asker.companyName)}
        </Text>
      </Stack>
    ),
  };
}

/** The columns after the first, the same for staff and coaches. */
const FACT_COLUMNS: readonly TableColumn<StaffBlockerRow>[] = [
  {
    id: 'topic',
    header: copy.topic,
    cell: (row) => <TopicLabel broad={row.topic.broadName} specific={row.topic.specificName} />,
  },
  {
    id: 'sharing-choice',
    header: copy.sharingChoice,
    cell: (row) => staffCopy.sharingChoiceLabels[row.sharingChoice],
  },
  {
    id: 'status',
    header: copy.status,
    cell: (row) => (
      <Inline gap="1">
        <Badge tone={row.status === 'open' ? 'outline' : 'success'}>
          {staffCopy.statusLabels[row.status]}
        </Badge>
        {row.isOpenTooLong && <Badge tone="warning">{copy.openTooLong}</Badge>}
      </Inline>
    ),
  },
  { id: 'posted', header: copy.posted, cell: (row) => formatDate(row.postedAt) },
  { id: 'days-open', header: copy.daysOpen, align: 'end', cell: (row) => row.daysOpen },
  { id: 'asks-sent', header: copy.asksSent, align: 'end', cell: (row) => row.asksSentCount },
  { id: 'help', header: copy.help, cell: (row) => <StaffHelpList row={row} /> },
  { id: 'outcome', header: copy.outcome, cell: (row) => <StaffOutcomeCell row={row} /> },
];

/** Renders the read-only table of blockers, or its one line when no blocker has been posted. */
export function StaffBlockersTable({
  blockers,
  linksToBlockerPages,
  caption = copy.caption,
}: StaffBlockersTableProps): ReactElement {
  return (
    <Table
      caption={caption}
      captionHidden
      columns={[blockerColumn(linksToBlockerPages), ...FACT_COLUMNS]}
      rows={blockers}
      rowKey={(row) => row.blockerId}
      emptyMessage={copy.empty}
    />
  );
}
