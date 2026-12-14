/**
 * Stand-in for the `server-only` package under Vitest.
 *
 * The real package throws unless it is loaded by Next.js's server bundler. Tests run in plain
 * Node, where everything is "the server", so the guard has nothing to protect.
 */
export {};
