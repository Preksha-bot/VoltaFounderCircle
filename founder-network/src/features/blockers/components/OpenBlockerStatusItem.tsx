'use client';

/**
 * One blocker "Still open from before" on the monthly form (F11; spec 02 A1.6, B1; spec 01 B-6
 * to B-9; ASSUMPTIONS B11).
 *
 * The blocker is not retyped: its headline and "(since Oct)", then the four status buttons, one
 * tap each. "Still stuck" keeps it open with no writing. The other three are final and free a
 * slot for a new blocker in the same update (B10); the two solved ones then offer the optional
 * "What helped?" (`OutcomeFields`).
 *
 * Nothing is saved by a tap here: the status goes with the update's one final save (spec 08 S6),
 * and can be changed until then. A blocker that needs a status for this month and has none is
 * marked once the founder has pressed the form's button (spec 01 B-8).
 */

import type { ReactElement } from 'react';

import { formatShortMonth } from '@/lib/format';
import { Card, ChoiceGroup, Inline, Stack, Text } from '@/ui';

import { formCopy, formExtraCopy } from '../copy';
import type { StatusDraft } from '../form-state';
import type { OpenBlockerOnForm, StatusTap } from '../types';

import { OutcomeFields } from './OutcomeFields';
import { STATUS_OPTIONS } from './status-options';

/** Props of `OpenBlockerStatusItem`. */
export interface OpenBlockerStatusItemProps {
  readonly blocker: OpenBlockerOnForm;
  /** What the founder has picked for this blocker so far. */
  readonly draft: StatusDraft;
  /** True when the form's button was pressed while this blocker still needed a status. */
  readonly isStatusMissing: boolean;
  /** True while a request is running. */
  readonly isDisabled: boolean;
  readonly onChange: (draft: StatusDraft) => void;
}

/** Renders one open blocker with its status buttons as a list item. */
export function OpenBlockerStatusItem({
  blocker,
  draft,
  isStatusMissing,
  isDisabled,
  onChange,
}: OpenBlockerStatusItemProps): ReactElement {
  return (
    <Card as="li" variant="item">
      <Stack gap="2h">
        <Inline gap="1h" align="baseline">
          <Text as="span" weight="medium">
            {blocker.headline}
          </Text>
          <Text as="span" size="sm" tone="muted">
            {formCopy.since(formatShortMonth(blocker.postedAt))}
          </Text>
        </Inline>
        <ChoiceGroup<StatusTap>
          legend={formExtraCopy.statusLegend(blocker.headline)}
          legendHidden
          options={STATUS_OPTIONS}
          value={draft.status}
          disabled={isDisabled}
          error={isStatusMissing ? formExtraCopy.statusNeededHere : undefined}
          onChange={(status) => onChange({ ...draft, status })}
        />
        {draft.status !== null && (
          <OutcomeFields
            draft={draft}
            status={draft.status}
            helpers={blocker.helpers}
            isDisabled={isDisabled}
            onChange={(change) => onChange({ ...draft, ...change })}
          />
        )}
      </Stack>
    </Card>
  );
}
