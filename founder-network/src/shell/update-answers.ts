/**
 * STAND-IN. What the stand-in monthly form's "Save" button reads from the form it sits in
 * (ASSUMPTIONS J3; CONTRACTS, section 4, "The stand-in form's Save"). Pure.
 *
 * The button sits among the host's own questions, inside the ONE `<form>` that the blocker
 * section renders around them. So the form also holds the blocker section's own controls, and
 * privacy rule 5 says an unfinished blocker is stored nowhere. Those controls are the ones whose
 * name starts with `network-`: they are left out here, before anything is sent. The server keeps
 * only the two questions it knows (`schemas.ts`) and the table refuses a `network-` field
 * (`docs/database.md`, section 11), so this is the first of three locks, not the only one.
 */

/** The start of the name of every form control that belongs to the blocker section. */
export const NETWORK_FIELD_PREFIX = 'network-';

/**
 * Returns the form's own answers by control name: text values only, and nothing whose name
 * starts with `network-`.
 *
 * When a name appears more than once the last value wins; the stand-in form has one control per
 * question.
 */
export function ownAnswersOf(formData: FormData): Record<string, string> {
  const answers: Record<string, string> = {};
  for (const [name, value] of formData.entries()) {
    if (name.startsWith(NETWORK_FIELD_PREFIX) || typeof value !== 'string') continue;
    answers[name] = value;
  }
  return answers;
}
