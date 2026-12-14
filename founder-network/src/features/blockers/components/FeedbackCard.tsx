'use client';

/**
 * The feedback card on the blocker's own page: how it ended, and "What helped?" (F11; spec 01
 * B-9, b.2).
 *
 * A final status button opens it, with that status already picked:
 * - the three final statuses, and never "Still stuck"; the picked one can still be changed;
 * - for the two solved statuses the optional "What helped?" line, whether to share it, and for
 *   "Solved with a founder's help" who helped (`OutcomeFields`, the same as on the monthly form);
 * - "Save", and "Cancel", which closes the card and saves nothing.
 *
 * "Take down" does not open this card: it removes the blocker, after a warning of its own
 * (`./TakeDownWarning.tsx`; ASSUMPTIONS B18, which replaces B11).
 *
 * Nothing is saved until "Save": the card's contents are the page's own state.
 */

import type { ReactElement } from 'react';

import type { FounderIdentity } from '@/features/help';
import { Button, Card, ChoiceGroup, Inline, Notice, Stack } from '@/ui';

import { formExtraCopy, pagesCopy, STATUS_LABELS } from '../copy';
import type { StatusDraft } from '../form-state';
import type { FinalStatus } from '../types';
import { FINAL_STATUSES } from '../words';

import { OutcomeFields } from './OutcomeFields';

/** The three final statuses, in the order of their buttons (no "Still stuck"). */
const FINAL_STATUS_OPTIONS = FINAL_STATUSES.map((status) => ({
  value: status,
  label: STATUS_LABELS[status],
}));

/** Props of `FeedbackCard`. */
export interface FeedbackCardProps {
  /** What the founder has picked and written so far. */
  readonly draft: StatusDraft;
  /** The final status picked: the draft's own status, which opened the card. */
  readonly status: FinalStatus;
  /** Every founder who replied or offered a call on the blocker (F11). May be empty. */
  readonly helpers: readonly FounderIdentity[];
  /** True while the save is running. */
  readonly isSaving: boolean;
  /** The message of a save that failed, or null. */
  readonly failure: string | null;
  readonly onChange: (draft: StatusDraft) => void;
  /** Called by "Save". */
  readonly onSave: () => void;
  readonly onCancel: () => void;
}

/** Renders the feedback card with its "Save" and "Cancel". */
export function FeedbackCard({
  draft,
  status,
  helpers,
  isSaving,
  failure,
  onChange,
  onSave,
  onCancel,
}: FeedbackCardProps): ReactElement {
  return (
    <Card as="section" heading={pagesCopy.feedbackHeading}>
      <Stack gap="4">
        <ChoiceGroup<FinalStatus>
          legend={pagesCopy.feedbackHeading}
          legendHidden
          options={FINAL_STATUS_OPTIONS}
          value={status}
          disabled={isSaving}
          onChange={(picked) => onChange({ ...draft, status: picked })}
        />
        <OutcomeFields
          draft={draft}
          status={status}
          helpers={helpers}
          isDisabled={isSaving}
          onChange={(change) => onChange({ ...draft, ...change })}
        />
        {failure !== null && <Notice tone="error">{failure}</Notice>}
        <Inline gap="2">
          <Button
            variant="primary"
            pending={isSaving}
            pendingLabel={formExtraCopy.working}
            onClick={onSave}
          >
            {pagesCopy.saveStatus}
          </Button>
          <Button disabled={isSaving} onClick={onCancel}>
            {pagesCopy.cancel}
          </Button>
        </Inline>
      </Stack>
    </Card>
  );
}
