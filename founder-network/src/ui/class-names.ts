/**
 * Joins CSS Module class names.
 *
 * Shared by every component in `src/ui`. A class looked up in a CSS Module is typed
 * `string | undefined`, and a conditional class is `false` when it does not apply, so this helper
 * accepts both and leaves them out.
 */

/** Returns the given class names joined by a space, skipping any that are empty or not set. */
export function classNames(...parts: readonly (string | false | null | undefined)[]): string {
  return parts.filter((part): part is string => typeof part === 'string' && part !== '').join(' ');
}
