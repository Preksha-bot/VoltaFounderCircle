/**
 * A command-line script can load the app (connection C6: `npm run job`, `npm run db:reset`).
 *
 * The scripts are run by `tsx` in plain Node, where `server-only` throws, a `.css` import is a
 * syntax error and React's server-components build has no `createContext`. No other test runs a
 * script, so without this one a feature's public component that imports the UI kit would break
 * `npm run job` and nobody would know before the demo. The probe is run both ways the scripts
 * can be started: with `--conditions=react-server` (as `package.json` has it today) and without.
 */

import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { describe, expect, it } from 'vitest';

const runFile = promisify(execFile);

const PROJECT_ROOT = process.cwd();
const TSX_CLI = join(PROJECT_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const PROBE = join('tests', 'support', 'command-line-probe.ts');

async function runProbe(tsxFlags: readonly string[]): Promise<string> {
  const { stdout } = await runFile(process.execPath, [TSX_CLI, ...tsxFlags, PROBE], {
    cwd: PROJECT_ROOT,
  });
  return stdout.trim();
}

describe('a command-line script, after prepareCommandLineScript()', () => {
  it('loads the app context, the UI kit and the jobs feature under --conditions=react-server', async () => {
    expect(await runProbe(['--conditions=react-server'])).toBe('loaded 4 modules');
  });

  it('loads them with no condition flag as well', async () => {
    expect(await runProbe([])).toBe('loaded 4 modules');
  });
});
