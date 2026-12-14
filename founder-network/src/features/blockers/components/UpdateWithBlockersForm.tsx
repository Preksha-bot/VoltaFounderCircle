'use client';

/**
 * The monthly form with the blocker section in it: the one `<form>`, the state its parts read,
 * the cards and the last Submit (connection C3; spec 02 A1, A5, A6, B1, B3, D2; spec 01 B-8, S-7;
 * spec 08 A3 (X6): S4 to S10, S12; ASSUMPTIONS B1, B2, B10, J3; Laura 20 Nov, L1; Preksha 27
 * Nov).
 *
 * `BlockersFormSection` (the public component, whose header has the whole hand-over with the
 * host) renders this and nothing else. The four steps, as that header numbers them:
 * 1. The form: the host's own layout, `children`, with our `BlockerQuestion` where its blocker
 *    field was and our `BlockersNextButton` where its Submit was. Both read this component's
 *    state through `BlockersFormContext`.
 * 2. "Next" saves nothing: it checks the required status taps, reads the host's answers from the
 *    form and opens the cards (no request at all when no new blocker was typed).
 * 3. The cards, on the same page, with "Back". The host's form stays mounted, out of sight, so
 *    its boxes keep what was typed.
 * 4. "Submit" under the cards, the LAST button: ONE save of the update, the status taps and the
 *    cards, all or nothing. On success the action redirects to the network page.
 *
 * Step 3 is drawn by `PreviewStep`; what the buttons of steps 2 and 4 do is in
 * `use-update-submit.ts`. This component holds what the founder picked and puts the parts
 * together.
 *
 * Everything unfinished is React state of the open page (privacy rule 5): no address, no
 * browser storage, no log. Ids of new blockers and of status taps are made here once, so a
 * second press makes no copy (spec 08 S9). A failed save keeps everything and shows the message
 * (spec 08 S8, S10).
 *
 * `view` can change while the form is open: a save refused because a co-founder closed or took
 * down a blocker listed here makes the page render again without it. The state above survives
 * that, and a status picked on the blocker that left is dropped (`draftsOfOpenBlockers`).
 */

import { useState, type ReactElement, type ReactNode } from 'react';

import { LinkButton, Notice, Stack } from '@/ui';

import { HELP_TAB_ADDRESS } from '../addresses';
import { formExtraCopy } from '../copy';
import {
  closingBlockerIds,
  draftsOfOpenBlockers,
  filledBoxes,
  hasEveryRequiredTap,
  newStatusDraft,
  type StatusDraft,
} from '../form-state';
import { slotsForNewBlockers } from '../slots';
import type { BlockersFormView } from '../types';

import { BlockersFormContext, type BlockersFormState } from './blockers-form-context';
import { makePageId } from './page-ids';
import { PreviewStep } from './PreviewStep';
import { useBlockerCards } from './use-blocker-cards';
import { useUpdateSubmit } from './use-update-submit';

/** Props of `UpdateWithBlockersForm`. */
export interface UpdateWithBlockersFormProps {
  /** From `getBlockersFormSection(ctx, { updateMonth })`. */
  readonly view: BlockersFormView;
  /** The host's own form layout, with `BlockerQuestion` and `BlockersNextButton` placed in it. */
  readonly children: ReactNode;
}

/** Renders the one `<form>` around the host's layout, gives its parts their state, runs Submit. */
export function UpdateWithBlockersForm({
  view,
  children,
}: UpdateWithBlockersFormProps): ReactElement {
  const cards = useBlockerCards();
  const [everyDraft, setDrafts] = useState<readonly StatusDraft[]>(() =>
    view.openBlockers.map((blocker) => newStatusDraft(blocker.blockerId, makePageId)),
  );
  // The drafts are made once; `view` is not. A blocker a co-founder closed or took down while
  // this form was open leaves `view` when the page is rendered again, and its draft then counts
  // for nothing: no status tap, no freed slot.
  const drafts = draftsOfOpenBlockers(everyDraft, view.openBlockers);

  // B10: a final status given on this form frees a slot for a new blocker in the same update.
  const freeSlots = slotsForNewBlockers(view.slots.openCount, closingBlockerIds(drafts).length);
  const boxesOnForm = cards.boxes.slice(0, freeSlots);
  const hasEveryTap = hasEveryRequiredTap(view.openBlockers, drafts);
  const submit = useUpdateSubmit({
    updateMonth: view.updateMonth,
    drafts,
    hasEveryTap,
    filled: filledBoxes(boxesOnForm),
    cards,
  });

  if (submit.isCoFounderUpdateKept) {
    return (
      <Notice
        tone="success"
        action={<LinkButton href={HELP_TAB_ADDRESS}>{formExtraCopy.goToNetwork}</LinkButton>}
      >
        {formExtraCopy.coFounderUpdateKept}
      </Notice>
    );
  }

  const isCardsOpen = cards.openCards !== null;
  const formState: BlockersFormState = {
    openBlockers: view.openBlockers,
    drafts,
    boxes: boxesOnForm,
    freeSlots,
    wasButtonPressed: submit.wasButtonPressed,
    hasEveryTap,
    // While the cards are open the form's parts are out of sight; "Working…" belongs to the cards.
    isWorking: submit.isWorking && !isCardsOpen,
    onChangeDraft: (changed) =>
      setDrafts((current) =>
        current.map((one) => (one.blockerId === changed.blockerId ? changed : one)),
      ),
    onChangeBoxText: cards.changeBoxText,
    onAddBox: cards.addBox,
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        // Enter in a card's box must not press the form's button from under the cards.
        if (!isCardsOpen && !submit.isWorking) submit.pressFormButton(event.currentTarget);
      }}
    >
      <BlockersFormContext value={formState}>
        <div hidden={isCardsOpen}>
          <Stack gap="4">
            {children}
            {submit.failure !== null && !isCardsOpen && (
              <Notice tone="error">{submit.failure}</Notice>
            )}
          </Stack>
        </div>
      </BlockersFormContext>
      {cards.openCards !== null && (
        <PreviewStep
          cards={cards.openCards}
          needsACard={false}
          isSaving={submit.isWorking}
          failure={submit.failure}
          onChangeCard={cards.changeCard}
          onKeepAsOne={cards.keepAsOne}
          onBack={submit.pressBack}
          onSubmit={submit.pressLastSubmit}
        />
      )}
    </form>
  );
}
