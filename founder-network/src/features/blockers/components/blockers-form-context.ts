'use client';

/**
 * What the monthly form's wrapper (`UpdateWithBlockersForm`) hands the two parts the host places
 * inside its own layout: the blocker question (`BlockerQuestion`) and the form's one button
 * (`BlockersNextButton`) (connection C3; CONTRACTS, section 4).
 *
 * The host lays its form out as it likes and puts our two parts where its own blocker field and
 * its own Submit were. They read the form's state from here, so the host passes nothing to them.
 * Everything here is React state of the open page (privacy rule 5).
 *
 * Client-only: a React context.
 */

import { createContext, useContext } from 'react';

import type { BlockerBox, StatusDraft } from '../form-state';
import type { OpenBlockerOnForm } from '../types';

/** The monthly form's state as the blocker question and the "Next" button need it. */
export interface BlockersFormState {
  /** The company's open blockers, oldest first: never retyped (spec 02 A1.6). */
  readonly openBlockers: readonly OpenBlockerOnForm[];
  /** What the founder has picked on each open blocker so far. */
  readonly drafts: readonly StatusDraft[];
  /** The "Anything new?" boxes on the form, in order: never more than `freeSlots`. */
  readonly boxes: readonly BlockerBox[];
  /** How many new blockers the company can post, counting the final statuses picked here (B10). */
  readonly freeSlots: number;
  /** True once "Next" was pressed: a missing status is marked from then on. */
  readonly wasButtonPressed: boolean;
  /** True when every blocker that needs a status for this update has one (spec 01 B-8). */
  readonly hasEveryTap: boolean;
  /** True while a preview or a save is running. */
  readonly isWorking: boolean;
  readonly onChangeDraft: (draft: StatusDraft) => void;
  readonly onChangeBoxText: (boxId: string, text: string) => void;
  readonly onAddBox: () => void;
}

/** Null outside `BlockersFormSection`: the parts are only ever placed inside it. */
export const BlockersFormContext = createContext<BlockersFormState | null>(null);

/**
 * Reads the monthly form's state.
 *
 * @throws when a part is placed outside `BlockersFormSection`: a mistake in the host's layout,
 *   not something a founder can cause.
 */
export function useBlockersForm(): BlockersFormState {
  const state = useContext(BlockersFormContext);
  if (state === null) {
    throw new Error(
      'BlockerQuestion and BlockersNextButton must be placed inside BlockersFormSection.',
    );
  }
  return state;
}
