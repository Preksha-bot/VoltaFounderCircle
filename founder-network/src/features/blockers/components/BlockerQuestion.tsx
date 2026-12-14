'use client';

/**
 * The blocker question of the monthly form: "What is the biggest thing standing in your way?",
 * with "Still open from before" and its status buttons, and "Anything new?" (connection C3;
 * spec 02 A1, B1; spec 01 B-8; ASSUMPTIONS B2, B10, B6).
 *
 * The host places it where its own blocker field was, inside `BlockersFormSection` (CONTRACTS,
 * section 4). It replaces that field: the host keeps every other question as it is. It reads the
 * form's state from `BlockersFormSection`; the host passes it nothing.
 *
 * Its controls carry no `name`, so nothing typed here is part of the host's answers or of its
 * Save (privacy rule 5). While the cards are open it stays mounted, out of sight, with the rest
 * of the host's form.
 */

import { useId, type ReactElement } from 'react';

import { Notice, SectionHeading, Stack } from '@/ui';

import { formCopy, formExtraCopy } from '../copy';

import { useBlockersForm } from './blockers-form-context';
import styles from './BlockerQuestion.module.css';
import { NewBlockerBoxes } from './NewBlockerBoxes';
import { OpenBlockerStatusItem } from './OpenBlockerStatusItem';

/** Renders the question, the open blockers with their status buttons, and the new-blocker boxes. */
export function BlockerQuestion(): ReactElement {
  const form = useBlockersForm();
  const questionId = useId();
  const draftsById = new Map(form.drafts.map((draft) => [draft.blockerId, draft]));
  return (
    <div role="group" aria-labelledby={questionId}>
      <Stack gap="3">
        <p id={questionId} className={styles.question}>
          {formCopy.question}
        </p>
        {form.openBlockers.length > 0 && (
          <Stack gap="3">
            <SectionHeading level={3} variant="label">
              {formCopy.stillOpen}
            </SectionHeading>
            <Stack as="ul" gap="2h">
              {form.openBlockers.map((blocker) => {
                const draft = draftsById.get(blocker.blockerId);
                if (draft === undefined) return null;
                return (
                  <OpenBlockerStatusItem
                    key={blocker.blockerId}
                    blocker={blocker}
                    draft={draft}
                    isStatusMissing={
                      form.wasButtonPressed && blocker.needsStatusTap && draft.status === null
                    }
                    isDisabled={form.isWorking}
                    onChange={form.onChangeDraft}
                  />
                );
              })}
            </Stack>
          </Stack>
        )}
        <NewBlockerBoxes
          boxes={form.boxes}
          freeSlots={form.freeSlots}
          isDisabled={form.isWorking}
          onChangeText={form.onChangeBoxText}
          onAddBox={form.onAddBox}
        />
        {form.wasButtonPressed && !form.hasEveryTap && (
          <Notice tone="error">{formExtraCopy.statusNeeded}</Notice>
        )}
      </Stack>
    </div>
  );
}
