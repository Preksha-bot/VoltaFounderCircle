/**
 * Every string the jobs feature hands to a caller (connection C6).
 *
 * The feature has no screen. Its only wording is the message of a refused request to the
 * scheduler's address, which goes back in the JSON answer. Neither message says anything about
 * the secret or about which jobs exist (spec 07 D7).
 */

/**
 * The two messages of a refused request to the scheduler's address.
 *
 * Wording not in the drafts: spec 07 D7 describes the protected address and gives no sentence
 * for a refused request.
 */
export const jobsCopy = {
  /** A missing or wrong `Authorization: Bearer …` header. */
  secretWrong: 'This address needs the job secret.',
  /** A `[job]` segment that is not one of the jobs, asked for with the right secret. */
  jobNotFound: 'There is no job with that name.',
} as const;
