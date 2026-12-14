/**
 * The database port.
 *
 * Repositories are written against `SqlExecutor`, so the same code runs on the in-process
 * Postgres used by the prototype (PGlite) and on a Supabase project's Postgres. Only
 * `src/db/pglite.ts` knows which one is underneath.
 */

/** Runs one parameterised statement. Implemented by a database and by an open transaction. */
export interface SqlExecutor {
  /**
   * Runs `text` with positional parameters (`$1`, `$2`, ...) and returns its rows.
   *
   * `Row` describes the columns the statement selects. It is not checked at run time, so each
   * repository keeps a row type next to its query and maps rows to domain types in one place.
   */
  query<Row extends object = Record<string, unknown>>(
    text: string,
    params?: readonly unknown[],
  ): Promise<Row[]>;
}

/** A database connection that can open transactions. */
export interface Database extends SqlExecutor {
  /** Runs `work` in one transaction: committed if it resolves, rolled back if it throws. */
  transaction<T>(work: (sql: SqlExecutor) => Promise<T>): Promise<T>;
  /** Runs a multi-statement script (a migration file) in one transaction. */
  runScript(script: string): Promise<void>;
  /** Releases the connection. */
  close(): Promise<void>;
}
