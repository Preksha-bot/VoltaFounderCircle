'use client';

/**
 * What the feedback card asks once a blocker has a final status (F11; spec 01 B-9, K-1, b.2;
 * ASSUMPTIONS B11).
 *
 * - "Who helped?", only with "Solved with a founder's help" and only when someone replied or
 *   offered a call on the blocker: the choices are those founders and nobody else. Naming one is
 *   optional.
 * - "What helped?", only with the two solved statuses. Optional: leaving it empty is one tap
 *   saved, not a fault.
 * - Whether to share that line with other founders, asked only once a line is written. Sharing
 *   is the founder's own choice at that moment (K-1): with no answer the line is kept, not
 *   shared.
 *
 * "No longer a priority" asks for nothing. Used by the monthly form's open blockers and by the
 * blocker's own page, so both collect the same thing.
 */

import type { ReactElement } from 'react';

import type { FounderIdentity } from '@/features/help';
import { MAX_WHAT_HELPED_LENGTH } from '@/lib/limits';
import { ChoiceGroup, Select, Stack, TextArea } from '@/ui';

import { formCopy, formExtraCopy } from '../copy';
import type { ShareAnswer, StatusDraft } from '../form-state';
import type { StatusTap } from '../types';
import { offersWhatHelped, offersWhoHelped } from '../words';

/** The rows of the "What helped?" box: a line or two. */
const WHAT_HELPED_ROWS = 3;

/** The share choice: two equal buttons, none pre-selected. */
const SHARE_OPTIONS = [
  { value: 'share', label: formExtraCopy.shareYes },
  { value: 'keep', label: formExtraCopy.shareNo },
] as const;

/** The parts of a status draft the feedback card fills in. */
export type OutcomeChange = Partial<Pick<StatusDraft, 'whatHelped' | 'share' | 'helpedByPersonId'>>;

/** Props of `OutcomeFields`. */
export interface OutcomeFieldsProps {
  readonly draft: StatusDraft;
  /** The status picked: it decides which questions are asked. */
  readonly status: StatusTap;
  /** Every founder who replied or offered a call on the blocker (F11). May be empty. */
  readonly helpers: readonly FounderIdentity[];
  /** True while a save is running. */
  readonly isDisabled: boolean;
  readonly onChange: (change: OutcomeChange) => void;
}

/** Renders the optional questions of the feedback card, or nothing when the status asks none. */
export function OutcomeFields({
  draft,
  status,
  helpers,
  isDisabled,
  onChange,
}: OutcomeFieldsProps): ReactElement | null {
  if (!offersWhatHelped(status)) return null;

  return (
    <Stack gap="3">
      {offersWhoHelped(status) && helpers.length > 0 && (
        <Select
          label={formExtraCopy.whoHelped}
          emptyOptionLabel={formExtraCopy.whoHelpedNobody}
          options={helpers.map((helper) => ({
            value: helper.personId,
            label: formExtraCopy.helperName(helper.fullName, helper.companyName),
          }))}
          value={draft.helpedByPersonId ?? ''}
          disabled={isDisabled}
          onChange={(event) => {
            const personId = event.currentTarget.value;
            onChange({ helpedByPersonId: personId === '' ? null : personId });
          }}
        />
      )}
      <TextArea
        label={formCopy.whatHelped}
        optionalMark={formExtraCopy.optional}
        rows={WHAT_HELPED_ROWS}
        maxLength={MAX_WHAT_HELPED_LENGTH}
        value={draft.whatHelped}
        disabled={isDisabled}
        onChange={(event) => onChange({ whatHelped: event.currentTarget.value })}
      />
      {draft.whatHelped.trim() !== '' && (
        <ChoiceGroup<ShareAnswer>
          legend={formExtraCopy.shareLegend}
          hint={formExtraCopy.shareHint}
          options={SHARE_OPTIONS}
          value={draft.share}
          disabled={isDisabled}
          onChange={(share) => onChange({ share })}
        />
      )}
    </Stack>
  );
}
