/**
 * PROTOTYPE ONLY. The wording the prototype's two own pages share: the strip that says "this is
 * not part of the Founder OS" and the links between the pages.
 *
 * None of this goes to the real Founder OS.
 */

// Wording not in the drafts: no spec gives a string for a prototype-only page. Everything here
// is plain wording of ours.
/** The wording of the frame around both prototype pages. */
export const prototypeFrameCopy = {
  /** The small label above each page's title. */
  label: 'Prototype tools',
  /** The line under each page's title that says what these pages are. */
  notPartOfTheOs:
    'These pages are not part of the Founder OS. They exist so the prototype can be shown, and everything on them is made up.',
  backToTheOs: 'Back to the Founder OS',
  navigationLabel: 'Prototype tools',
  emails: 'Emails',
  controls: 'Controls',
  /** Said after a date and time, which are always shown in Atlantic time. */
  timeZoneName: 'Atlantic time',
} as const;
