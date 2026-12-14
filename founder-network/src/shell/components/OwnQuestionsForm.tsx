'use client';

/**
 * STAND-IN. The `<form>` around the stand-in monthly form's own questions when the Founder
 * network is not on for the person (the off switch, or a founder off the pilot list: I3).
 *
 * With the network on, the blocker section renders the one `<form>` with its "Next" and
 * "Submit" (connection C3; Laura 20 Nov, L1). Without it the form's own "Save" and "Submit"
 * (`UpdateFormActions`) read the questions from this form and call the shell's Server Actions
 * themselves. The form must never send itself anywhere: a plain form with no action would put
 * the answers into the page's address (Enter in a box would do that).
 *
 * A Client Component for that one reason: it stops the form's own submit.
 */

import type { FormEvent, ReactElement, ReactNode } from 'react';

/** Props of `OwnQuestionsForm`. */
export interface OwnQuestionsFormProps {
  /** The host's own questions (`MonthlyUpdateForm`). */
  readonly children: ReactNode;
}

function stopSubmit(event: FormEvent<HTMLFormElement>): void {
  event.preventDefault();
}

/** Renders a form that holds the questions and never submits. */
export function OwnQuestionsForm({ children }: OwnQuestionsFormProps): ReactElement {
  return <form onSubmit={stopSubmit}>{children}</form>;
}
