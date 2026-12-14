/**
 * PROTOTYPE ONLY. Writes the name of a job's count in words, for the controls page.
 *
 * A job returns its counts by name (`emailsSent`, `reply_texts_deleted`): the names belong to the
 * feature that owns the job, and this page must not hold a copy of each. So a name is shown as
 * the words it is made of. Pure.
 */

/** The start of a new word inside a camelCase name: a capital after a small letter or a digit. */
const CAMEL_CASE_BOUNDARY = /([a-z0-9])([A-Z])/g;
const SEPARATORS = /[_\-\s]+/g;

/**
 * Turns a count's name into lower-case words: `emailsSent` and `emails_sent` both become
 * "emails sent".
 */
export function countNameInWords(name: string): string {
  return name.replace(CAMEL_CASE_BOUNDARY, '$1 $2').replace(SEPARATORS, ' ').trim().toLowerCase();
}
