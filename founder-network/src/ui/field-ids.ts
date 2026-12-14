/**
 * The ids that tie a form control to its hint and its error message.
 *
 * `Field` renders the hint and the error with these ids; the control lists them in
 * `aria-describedby`, so a screen reader reads both when the control takes focus
 * (phase2-code-standards, section 5: forms work with the keyboard and errors are announced).
 */

/** The id of the hint element for the control with the given id. */
export function fieldHintId(controlId: string): string {
  return `${controlId}-hint`;
}

/** The id of the error element for the control with the given id. */
export function fieldErrorId(controlId: string): string {
  return `${controlId}-error`;
}

/** Which describing elements exist for a control. */
export interface FieldDescriptionParts {
  /** Whether the field shows a hint. */
  readonly hasHint: boolean;
  /** Whether the field shows an error. */
  readonly hasError: boolean;
  /** The id of one more describing element, such as a character counter. */
  readonly extraId?: string;
}

/**
 * Returns the value for a control's `aria-describedby`: the ids of the hint, the error and any
 * extra element that are present, or `undefined` when there are none.
 */
export function fieldDescribedBy(
  controlId: string,
  parts: FieldDescriptionParts,
): string | undefined {
  const ids = [
    parts.hasHint ? fieldHintId(controlId) : undefined,
    parts.hasError ? fieldErrorId(controlId) : undefined,
    parts.extraId,
  ].filter((id): id is string => id !== undefined);
  return ids.length > 0 ? ids.join(' ') : undefined;
}
