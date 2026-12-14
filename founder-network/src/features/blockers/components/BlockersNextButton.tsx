'use client';

/**
 * The monthly form's one button, "Next", in place of the host's own Submit (connection C3; spec
 * 02 B3 row 16; ASSUMPTIONS B2; Laura 20 Nov, L1; Preksha 27 Nov).
 *
 * It is the form's submit button, so the browser's own checks on the host's controls run when it
 * is pressed. It saves nothing: it opens the cards (or, with no new blocker, the step with none),
 * and the update is submitted with "Submit" under them. The host places it beside its own
 * buttons, inside `BlockersFormSection`; it reads the form's state from there.
 */

import type { ReactElement } from 'react';

import { Button } from '@/ui';

import { formCopy, formExtraCopy } from '../copy';

import { useBlockersForm } from './blockers-form-context';

/** Renders "Next". */
export function BlockersNextButton(): ReactElement {
  const { isWorking } = useBlockersForm();
  return (
    <Button
      variant="primary"
      type="submit"
      pending={isWorking}
      pendingLabel={formExtraCopy.working}
    >
      {formCopy.next}
    </Button>
  );
}
