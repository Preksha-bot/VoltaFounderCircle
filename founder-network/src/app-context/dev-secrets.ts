/**
 * Development secrets: made once, kept on this machine, never used in production.
 *
 * A fresh clone has no `.env`. So that `npm run dev` simply works, the three secrets the app
 * needs are generated the first time it starts and kept in `<dataDirectory>/dev-secrets.json`.
 * The `.data` folder is git-ignored. Keeping them (instead of making new ones on every start)
 * is what lets a sign-in survive a restart, and a no-login link in an email already in the
 * outbox keep working. (A file made before 23 Nov also holds a key for reply text. It is
 * ignored: reply text is no longer encrypted. Laura 20 Nov, L2.)
 *
 * `developmentSecretsFor` returns nothing in production, so `loadConfig` then treats a missing
 * secret as a start-up error that names the variable. No secret value is ever logged, here or
 * anywhere else.
 */

import 'server-only';

import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { z } from 'zod';

import { SECRET_VARIABLES, type DevelopmentSecrets, type Environment } from '@/lib/config';

/** The file the development secrets are kept in, inside the data directory. */
export const DEVELOPMENT_SECRETS_FILE = 'dev-secrets.json';

const SECRET_LENGTH_BYTES = 32;

const storedSecretsSchema = z.object({
  LINK_SIGNING_SECRET: z.string().min(1),
  SESSION_SECRET: z.string().min(1),
  JOB_SECRET: z.string().min(1),
});

function newSecret(): string {
  return randomBytes(SECRET_LENGTH_BYTES).toString('base64');
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // Node's own message quotes the start of the text, which here would be a secret.
    return undefined;
  }
}

function readStoredSecrets(filePath: string): DevelopmentSecrets {
  const stored = storedSecretsSchema.safeParse(parseJson(readFileSync(filePath, 'utf8')));
  if (!stored.success) {
    // The message names the file and nothing in it.
    throw new Error(
      `${filePath} is not a usable development secrets file. Delete it and start again: new ` +
        'secrets are made, and links in emails made under the old ones stop working.',
    );
  }
  return stored.data;
}

/**
 * Returns the development secrets kept in `dataDirectory`, making and saving them first if the
 * file does not exist yet.
 *
 * @throws Error when the file exists but cannot be read as a secrets file.
 */
export function loadOrCreateDevelopmentSecrets(dataDirectory: string): DevelopmentSecrets {
  const filePath = join(dataDirectory, DEVELOPMENT_SECRETS_FILE);
  // The comment inside the call is read by the bundler (Turbopack): the data folder is a setting,
  // so without this opt-out it packs the whole project folder into the server build in case this
  // file is in it. The file is made and read on the machine that runs the app, never deployed.
  if (!existsSync(/* turbopackIgnore: true */ filePath)) {
    const created: DevelopmentSecrets = {
      LINK_SIGNING_SECRET: newSecret(),
      SESSION_SECRET: newSecret(),
      JOB_SECRET: newSecret(),
    };
    mkdirSync(dataDirectory, { recursive: true });
    try {
      // `wx` fails if another process wrote the file first, so one set of secrets always wins.
      writeFileSync(filePath, `${JSON.stringify(created, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
      return created;
    } catch (error) {
      const lostTheRace =
        typeof error === 'object' && error !== null && 'code' in error && error.code === 'EEXIST';
      if (!lostTheRace) throw error;
    }
  }
  return readStoredSecrets(filePath);
}

/**
 * Decides whether development secrets are used at all.
 *
 * @returns undefined in production, and when the environment already gives all three secrets
 *   (nothing is written to disk then); otherwise the secrets kept in `dataDirectory`.
 */
export function developmentSecretsFor(
  env: Environment,
  dataDirectory: string,
): DevelopmentSecrets | undefined {
  if (env.NODE_ENV === 'production') return undefined;
  const hasEverySecret = SECRET_VARIABLES.every((name) => (env[name] ?? '').trim() !== '');
  return hasEverySecret ? undefined : loadOrCreateDevelopmentSecrets(dataDirectory);
}
