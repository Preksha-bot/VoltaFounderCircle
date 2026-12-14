/**
 * How topic names are tidied and compared (ASSUMPTIONS D2, D3).
 *
 * These mirror two database functions (`supabase/migrations/0005_topics.sql`, with
 * `collapse_spaces` as `0023_review_corrections.sql` leaves it), so the server
 * can say "that topic already exists" or show a tidy name before a save. The database stays the
 * authority: it compares names itself when a blocker is saved, under a lock, and a unique index
 * refuses a second topic with the same name.
 *
 * | Here                   | In the database                |
 * | ---------------------- | ------------------------------ |
 * | `collapseSpaces`       | `network.collapse_spaces`      |
 * | `normaliseTopicName`   | `network.normalise_topic_name` |
 *
 * Pure, with no imports: safe in any layer of the feature.
 */

/** The characters Postgres's `\s` matches: space, tab, line feed, carriage return and so on. */
const WHITESPACE_RUN = /[ \t\n\r\f\v]+/g;
/** Postgres's `btrim(text)` removes spaces only, not tabs or line breaks. */
const OUTER_SPACES = /^ +| +$/g;

/**
 * Turns every run of white space in the name into one space, then trims it, exactly as the
 * database tidies a topic a founder adds (D2).
 *
 * In that order: collapsing first turns a tab or a line break at either end into a space, which
 * the trim then removes. The other way round, `"\tSales"` kept a leading space and did not
 * compare equal to `"Sales"`.
 *
 * @example
 * collapseSpaces('  First \t paying  customer\n'); // 'First paying customer'
 */
export function collapseSpaces(name: string): string {
  return name.replace(WHITESPACE_RUN, ' ').replace(OUTER_SPACES, '');
}

/**
 * Returns the form in which two topic names are compared: capitals and spacing ignored (D3).
 * `"First  paying CUSTOMER "` and `"First paying customer"` give the same result.
 *
 * Matches the database for letters with and without accents in everyday use. For a rare
 * character the two might lower-case differently; the database's answer is the one that counts.
 */
export function normaliseTopicName(name: string): string {
  return collapseSpaces(name).toLowerCase();
}
