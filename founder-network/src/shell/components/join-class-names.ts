/**
 * STAND-IN. Joins CSS Module class names for the stand-in shell's own components.
 *
 * The shared kit has the same helper, but only `@/ui`'s index may be imported from outside it
 * (`src/ui/README.md`), and the helper is not part of that surface.
 */

/** Returns the given class names joined by a space, leaving out any that are not set. */
export function joinClassNames(...parts: readonly (string | false | undefined)[]): string {
  return parts.filter((part): part is string => typeof part === 'string' && part !== '').join(' ');
}
