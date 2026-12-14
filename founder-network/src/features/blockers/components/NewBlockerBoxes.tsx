'use client';

/**
 * "Anything new?": the box a founder types a new blocker in (F1; spec 02 A1, B1, D1; ASSUMPTIONS
 * B8, B10).
 *
 * - One empty box by default: a founder with one blocker sees the form as it is today (A1.1).
 *   Never four blank boxes (A1.2).
 * - The hint sits above the first box and stays visible while typing; it is not a placeholder
 *   (A1.5).
 * - "+ Add blocker (N)" opens one more box. N counts the blockers already
 *   open and the boxes already shown, and the link goes when N is 0 (A1.3, A1.4).
 * - At the cap of 4 open blockers the box is replaced by the cap message (A1.7).
 *
 * Nothing is sent anywhere while the founder types (spec 02 A5.1). The boxes carry no `name`, so
 * they are never part of the host form's own data: not of its Submit and not of its Save
 * (privacy rule 5).
 */

import type { ReactElement } from 'react';

import { MAX_BLOCKER_TEXT_LENGTH } from '@/lib/limits';
import { Button, Notice, Stack, TextArea } from '@/ui';

import { formCopy, formExtraCopy } from '../copy';
import type { BlockerBox } from '../form-state';
import { morePossible } from '../slots';

/** Props of `NewBlockerBoxes`. */
export interface NewBlockerBoxesProps {
  /** The boxes on the form, in order: never more than `freeSlots`. */
  readonly boxes: readonly BlockerBox[];
  /** How many new blockers the company can post now (B10). At 0 the cap message shows. */
  readonly freeSlots: number;
  /** True while a request is running. */
  readonly isDisabled: boolean;
  readonly onChangeText: (boxId: string, text: string) => void;
  readonly onAddBox: () => void;
}

/** Renders the boxes with the add link, or the cap message in their place. */
export function NewBlockerBoxes({
  boxes,
  freeSlots,
  isDisabled,
  onChangeText,
  onAddBox,
}: NewBlockerBoxesProps): ReactElement {
  if (freeSlots === 0) return <Notice>{formCopy.capMessage}</Notice>;

  const more = morePossible(freeSlots, boxes.length);
  return (
    <Stack gap="3">
      {boxes.map((box, index) => (
        <TextArea
          key={box.boxId}
          label={index === 0 ? formCopy.anythingNew : formExtraCopy.anotherBlocker}
          hint={index === 0 ? formCopy.hint : undefined}
          maxLength={MAX_BLOCKER_TEXT_LENGTH}
          value={box.text}
          disabled={isDisabled}
          onChange={(event) => onChangeText(box.boxId, event.currentTarget.value)}
        />
      ))}
      {more > 0 && (
        <div>
          <Button variant="link" disabled={isDisabled} onClick={onAddBox}>
            {formCopy.addAnother(more)}
          </Button>
        </div>
      )}
    </Stack>
  );
}
