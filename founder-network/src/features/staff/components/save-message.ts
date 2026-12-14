/**
 * The one line a control of the "New topics" and "Subtopic pile" sections shows after a save:
 * that it worked, or why it did not (F14; Laura 20 Nov, L5; 30 Nov). A type only, shared by the
 * "Add to the list" button, the rename form and the merge form.
 */

/** What a form says under its button once a save has come back. */
export interface SaveMessage {
  /** `success` is announced politely, `error` as an alert. */
  readonly tone: 'success' | 'error';
  readonly text: string;
}
