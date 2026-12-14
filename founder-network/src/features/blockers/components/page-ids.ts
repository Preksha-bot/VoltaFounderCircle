/**
 * Ids made in the open page (spec 08 S9).
 *
 * A new blocker and a status tap get their id in the page, before the save, so a second press of
 * the same button sends the same id and the database skips what it already has. The ids are
 * random (version 4): the database refuses a time-ordered id for a blocker, because an id that
 * holds its own time would tie a card to the moment it was written (G16).
 *
 * Client-safe: no `server-only` line. Called from a state initialiser or an event handler, never
 * while rendering.
 */

/** Makes one new random id with the browser's own generator. */
export function makePageId(): string {
  return crypto.randomUUID();
}
