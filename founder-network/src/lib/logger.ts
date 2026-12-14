/**
 * Structured logging.
 *
 * One JSON object per line, so the host's log viewer can filter by event. The fields are ids,
 * counts and codes only. Privacy rule 6: blocker text, reply text, names and email addresses
 * never go into a log line.
 */

/** Values that are safe to log. Free text is deliberately not accepted as a nested object. */
export type LogFields = Readonly<Record<string, string | number | boolean | null | undefined>>;

/** The logger port. */
export interface Logger {
  info(event: string, fields?: LogFields): void;
  warn(event: string, fields?: LogFields): void;
  error(event: string, fields?: LogFields): void;
}

function write(level: 'info' | 'warn' | 'error', event: string, fields: LogFields = {}): void {
  // The fields go first, so one named `level`, `event` or `at` cannot replace the line's own.
  const line = JSON.stringify({ ...fields, level, event, at: new Date().toISOString() });
  // The logger is the one place allowed to write to the console.
  // eslint-disable-next-line no-console
  console[level](line);
}

/** Writes JSON lines to the process output. */
export const consoleLogger: Logger = {
  info: (event, fields) => write('info', event, fields),
  warn: (event, fields) => write('warn', event, fields),
  error: (event, fields) => write('error', event, fields),
};

/** Discards everything. For tests. */
export const silentLogger: Logger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};

/** Describes a thrown value for a log line without leaking its message, which may quote input. */
export function errorKind(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

/** How many stack frames a log line carries: enough to find the place, short enough to read. */
const MAX_STACK_FRAMES = 8;
const STACK_FRAME = /^\s*at /;

/**
 * Says WHERE a thrown value came from, for a log line: its first stack frames, joined on one
 * line.
 *
 * A frame is a function name and a file position (`at postBlocker (service.ts:120:11)`): code
 * we wrote, nothing a person typed. The first line of a stack repeats the error's message, which
 * may quote input, so only the lines that start with `at` are kept (privacy rule 6).
 *
 * @returns the frames, or `undefined` when the value is not an error or carries no stack.
 */
export function errorLocation(error: unknown): string | undefined {
  if (!(error instanceof Error) || typeof error.stack !== 'string') return undefined;
  const frames = error.stack
    .split('\n')
    .filter((line) => STACK_FRAME.test(line))
    .slice(0, MAX_STACK_FRAMES)
    .map((line) => line.trim());
  return frames.length > 0 ? frames.join(' | ') : undefined;
}
