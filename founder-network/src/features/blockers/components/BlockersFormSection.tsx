/**
 * The blocker section of the monthly update, and the whole of its Submit (connection C3; spec 02
 * A1, A5, A6, B1, B3; spec 08 A3 (X6): S1 to S13; ASSUMPTIONS B1, B2, B9, J3).
 *
 * B1, B2 (confirmed by Laura on 20 Nov, L1): SUBMIT IS THE LAST BUTTON, AND THERE IS NO POP-UP.
 * The form's button reads "Next". It opens the preview cards on the same page (no modal, no new
 * window, no new address), with "Back" to return to the form. "Submit" sits under the cards and
 * is the last thing the founder presses. Since 27 Nov (Preksha) the button reads "Next" even
 * when no new blocker was typed: "Next" then opens the same step with no cards, which says so,
 * and Submit is pressed there. Founders treat Submit as "I'm done", so nothing is ever asked
 * after it.
 *
 * WHERE IT GOES: the monthly form, `src/app/(os)/monthly-update/page.tsx` (the shell's stand-in
 * for the OS's own form). The page loads `getBlockersFormSection(ctx, { updateMonth })` and, when
 * the result is not null, renders its OWN form layout inside this component, with our two parts
 * where its own blocker field and its own Submit were (27 Nov: the host keeps its layout):
 *
 * ```tsx
 * <BlockersFormSection view={view}>
 *   <TheHostsOwnLayout
 *     blockerQuestion={<BlockerQuestion />}
 *     submitButton={<BlockersNextButton />}
 *   />
 * </BlockersFormSection>
 * ```
 *
 * WHAT THE HOST HANDS OVER (this is the whole of the seam):
 * - `children` are the host form's own layout. This component renders the ONE `<form>` element
 *   around it. The host renders no `<form>` of its own and no submit button of its own; a button
 *   the host does put there (the stand-in's "Save": J3) must be `type="button"`. The stand-in's
 *   Save is the shell's own: it keeps the host's answers in the stand-in OS's draft store and
 *   nothing of this section, whose fields are the ones named `network-…` (CONTRACTS, section 4;
 *   the database refuses a draft that carries one).
 * - `BlockerQuestion` and `BlockersNextButton` are placed by the host, once each, anywhere inside
 *   `children`. They read this section's state through a React context; the host passes them
 *   nothing, and they work nowhere else.
 * - Every form control inside `children` that has a `name` is the host's answer to one of its
 *   questions. When "Next" is pressed they are read from the form (`FormData`), text values only,
 *   and kept by name. They are passed through untouched as `updateAnswers` of the ONE final save,
 *   so the OS's "this update is submitted" and our rows are saved together or not at all (spec 08
 *   S6, S7). Names that start with `network-` are this section's own and are not passed through;
 *   the host must not use that prefix.
 * - The browser's own checks on the host's controls (`required`, `pattern`, `maxLength`) run when
 *   "Next" is pressed, because they sit in the same form.
 *
 * WHAT IT RENDERS AND DOES:
 * 1. The form (spec 02 B1), drawn by the host with our `BlockerQuestion` in it: "Still open from
 *    before" with the four status buttons on each open blocker (and the feedback card for a final
 *    status: "What helped?", who helped, whether to share it); "Anything new?" with the
 *    always-visible hint, one box, and "+ Add blocker (N)"; the cap message in place of the box
 *    at 4 open (a final status given on this same form frees a slot).
 * 2. "Next" saves NOTHING (spec 08 S4). It checks that every blocker marked `needsStatusTap` has
 *    a tap (spec 01 B-8), then calls the `previewBlockers` action with the non-empty boxes and
 *    opens the cards (step 3). With no non-empty box it asks nothing and opens step 3 with no
 *    cards.
 * 3. The cards (spec 02 B3), on the same page and never in a pop-up: one per new blocker, "New
 *    blocker n of total", each part editable in place, "Use my own words", "Change" for the
 *    topic, "Keep as one blocker" on the first card of a split (B9), and the three equal
 *    who-sees-it buttons with none pre-selected (B1). They live in this component's state only:
 *    no address of their own (spec 08 S5), no browser storage (privacy rule 5). "Back" returns
 *    to step 1 with everything the founder typed still there. The host's form stays mounted, out
 *    of sight, so its values are kept too.
 * 4. "Submit", under the cards, is the LAST button. It is enabled once every card has a choice
 *    (B1, B2), at once when there are no cards. It calls the `submitUpdateWithBlockers` action
 *    ONCE with the month, the host's answers, the status taps and the cards as they stand; the
 *    ids of new blockers were made here with `crypto.randomUUID()`, so a second press makes no
 *    copy (spec 08 S9). On success the action redirects to `/network?tab=help` (spec 03 R30,
 *    R31). On failure nothing was saved, the message is shown, and the cards and choices are
 *    still there to press again (spec 08 S8, S10).
 *
 * This file is a Server Component. Everything above needs state, so it is done by the one
 * Client Component it renders, `./UpdateWithBlockersForm.tsx`, which is handed the view as plain
 * data and the host's layout as its slot. This section's own controls carry no `name` at all,
 * so they are never in the form's data: the `network-` prefix stays reserved for it, and is
 * still left out of the host's answers.
 */

import type { ReactNode } from 'react';

import type { BlockersFormView } from '../types';

import { UpdateWithBlockersForm } from './UpdateWithBlockersForm';

/** Props of `BlockersFormSection`. */
export interface BlockersFormSectionProps {
  /** From `getBlockersFormSection(ctx, { updateMonth })`. Never null here. */
  readonly view: BlockersFormView;
  /**
   * The host form's own layout, with `BlockerQuestion` and `BlockersNextButton` placed in it
   * once each. Its named controls are read when "Next" is pressed and saved with the update by
   * the one final save (see the file header).
   */
  readonly children: ReactNode;
}

/** Renders the one `<form>` around the host's layout, with the blocker section's state and cards. */
export function BlockersFormSection({ view, children }: BlockersFormSectionProps): ReactNode {
  return <UpdateWithBlockersForm view={view}>{children}</UpdateWithBlockersForm>;
}
