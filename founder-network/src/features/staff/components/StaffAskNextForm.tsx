'use client';

/**
 * The controls of "Who to ask next" on a blocker's own page: the list of founders with "Ask in
 * the next weekly email", and "Clear" for the name that is waiting (F14; ASSUMPTIONS E14;
 * Preksha, 11 Dec). For Volta staff only: both Server Actions refuse a coach, and so does the
 * database.
 *
 * A Client Component because it holds the choice, shows that a save is running and, when it
 * fails, why. It is the smallest part of the section that needs state; its props are plain
 * strings.
 * The state and the two requests are in `./use-ask-next-form.ts`.
 *
 * One tap each, with no warning (standards, section 5): a name can be cleared or replaced until
 * the weekly email goes out, and clearing is undone by naming the founder again. Safe to press
 * twice: a repeat changes nothing and says so. After a save the page is rendered again, so the
 * lines above these controls show the name as it now stands.
 */

import type { ReactElement } from 'react';

import { Button, Inline, InlineMessage, Select, Stack, type SelectOption } from '@/ui';

import { staffCopy } from '../copy';

import { useAskNextForm } from './use-ask-next-form';

/** Props of `StaffAskNextForm`. */
export interface StaffAskNextFormProps {
  readonly blockerId: string;
  /** Every founder who can be named, in the order to list them: the value is their id. */
  readonly founderOptions: readonly SelectOption[];
  /** The founder whose name is waiting, for the "Clear" button, or null when none is. */
  readonly waitingFounderName: string | null;
}

const copy = staffCopy.askNext;

/** Renders the list of founders with its button and, when a name is waiting, "Clear". */
export function StaffAskNextForm({
  blockerId,
  founderOptions,
  waitingFounderName,
}: StaffAskNextFormProps): ReactElement {
  const form = useAskNextForm(blockerId);

  return (
    <Stack gap="2">
      {waitingFounderName !== null && (
        <div>
          <Button
            size="sm"
            pending={form.isClearing}
            pendingLabel={copy.clearing}
            disabled={form.isSaving}
            aria-label={copy.clearLabel(waitingFounderName)}
            onClick={form.clear}
          >
            {copy.clear}
          </Button>
        </div>
      )}
      {founderOptions.length === 0 ? (
        <InlineMessage>{copy.noCandidates}</InlineMessage>
      ) : (
        <form onSubmit={form.submit} aria-label={copy.heading}>
          <Inline gap="3" align="end">
            <Select
              label={copy.selectLabel}
              name="helperId"
              value={form.helperId}
              onChange={(event) => form.setHelperId(event.currentTarget.value)}
              options={founderOptions}
              emptyOptionLabel={copy.pickFounder}
              error={form.isMissingFounder ? copy.needsFounder : undefined}
            />
            <Button
              type="submit"
              pending={form.isSaving}
              pendingLabel={copy.submitting}
              disabled={form.isClearing}
            >
              {copy.submit}
            </Button>
          </Inline>
        </form>
      )}
      {form.message !== null && (
        <InlineMessage tone={form.message.tone}>{form.message.text}</InlineMessage>
      )}
    </Stack>
  );
}
