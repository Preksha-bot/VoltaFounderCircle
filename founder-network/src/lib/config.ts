/**
 * The app's configuration: read once from the environment and checked before anything starts.
 *
 * `loadConfig` is pure. It is given the environment, optionally a set of development secrets,
 * and the project folder, and returns an `AppConfig` or throws a `ConfigError` that names each
 * variable at fault. It never reads `process.env` itself and never logs. The composition root
 * (`src/app-context/index.ts`) calls it once.
 *
 * Secrets (H2, J1, C6): the three secrets come from the environment, base64-encoded. No
 * variable here starts with `NEXT_PUBLIC_`, so none can reach the browser. When a secret is
 * missing, the value in `developmentSecrets` is used if one was passed (the composition root
 * passes them only outside production); otherwise it is a start-up error. An error message names
 * the variable and never contains a value. There is no key for reply text: it is stored as plain
 * text that Volta staff may read (ASSUMPTIONS G3, G4; Laura 20 Nov, L2).
 *
 * The AI service (C1): `AI_SERVICE` is `claude` by default, Claude Sonnet 5.5 on Claude's API,
 * and then `ANTHROPIC_API_KEY` must be set, or the app does not start. `standin` puts a local
 * stand-in in the seam instead (`AI_STANDIN` says which), for tests and for running without a
 * key. On your own machine, a missing key with `AI_SERVICE` unset means the stand-in
 * (`src/app-context/dev-settings.ts`); in production nothing is filled in.
 *
 * Every variable is listed, with a comment, in `.env.example`.
 */

import 'server-only';

import { resolve } from 'node:path';

import { z } from 'zod';

/** The variables that hold a secret. */
export const SECRET_VARIABLES = ['LINK_SIGNING_SECRET', 'SESSION_SECRET', 'JOB_SECRET'] as const;

/** The name of one of the three secret variables. */
export type SecretVariable = (typeof SECRET_VARIABLES)[number];

/**
 * Secrets made for local development, by variable name, in the same base64 form the environment
 * carries. See `src/app-context/dev-secrets.ts`.
 */
export type DevelopmentSecrets = Readonly<Record<SecretVariable, string>>;

/** An environment: variable names to values, as `process.env` gives them. */
export type Environment = Readonly<Record<string, string | undefined>>;

/** The secrets the server holds. Never logged, never sent to the browser. */
export interface AppSecrets {
  /** H2: signs the no-login links of the weekly email. At least 32 bytes. */
  readonly linkSigningSecret: Uint8Array;
  /** J1: signs the stand-in sign-in cookie. At least 32 bytes. */
  readonly sessionSecret: Uint8Array;
  /** C6: what a scheduler must send to `POST /api/jobs/[job]`. Compared as text. */
  readonly jobSecret: string;
  /**
   * C1: the key for Claude's API (`ANTHROPIC_API_KEY`). Set whenever `aiService` is `claude`;
   * null when the AI seam holds a local stand-in.
   */
  readonly anthropicApiKey: string | null;
}

/** What fills the AI seam (`AI_SERVICE`): Claude Sonnet 5.5, or a local stand-in. */
export const AI_SERVICES = ['claude', 'standin'] as const;

/** One of the things that can fill the AI seam. */
export type AiService = (typeof AI_SERVICES)[number];

/** The local stand-ins that can fill the AI seam (`AI_STANDIN`). */
export const AI_STANDINS = ['rules', 'unavailable'] as const;

/** One of the local stand-ins for the AI service. */
export type AiStandin = (typeof AI_STANDINS)[number];

/** Everything the app is configured with. Built once by `loadConfig`. */
export interface AppConfig {
  /** Where the app is reached, with no trailing slash. Links in emails start with it. */
  readonly appBaseUrl: string;
  /** Absolute path of the folder for local data: the PGlite database and development secrets. */
  readonly dataDirectory: string;
  /** Absolute path of the folder holding the made-up `test-*.csv` dataset. */
  readonly datasetDirectory: string;
  /** I3: the off switch. False hides the whole Founders Circle from everyone. */
  readonly isNetworkEnabled: boolean;
  /** G5: days until a deleted reply is gone from backups too. Shown in the deletion wording. */
  readonly backupRetentionDays: number;
  /**
   * C8: how long the tidy step waits for the AI service before falling back. 5 seconds by default
   * (Preksha, 27 Nov 2026): in the AI service test a few of Claude Sonnet 5.5's cards took a
   * little over 3 seconds (the slowest 3.6 s), and they now arrive instead of falling back.
   */
  readonly aiTimeoutMs: number;
  /**
   * C1: what fills the AI seam. `claude` (the default) is Claude Sonnet 5.5 on Claude's API,
   * with `secrets.anthropicApiKey`; `standin` is the local stand-in `aiStandin` names. Read by
   * `src/connections/ai/index.ts` and by nothing else.
   */
  readonly aiService: AiService;
  /**
   * PROTOTYPE ONLY (C9). Which local stand-in fills the AI seam when `aiService` is `standin`:
   * `rules`, the rule-based provider, or `unavailable`, a provider that always fails, so the
   * fallback card of C8 can be shown on purpose. Read by `src/connections/ai/index.ts` only.
   */
  readonly aiStandin: AiStandin;
  /** G14: Volta's Slack workspace id, needed for a Slack link. Null when not set: no button. */
  readonly slackTeamId: string | null;
  /** The address the weekly email, the flag email and the weekly summary are sent from. */
  readonly emailFrom: string;
  /**
   * I7: the one address the weekly summary for Volta is sent to (`STAFF_SUMMARY_EMAIL`). It may
   * belong to nobody the OS knows, a shared mailbox for instance. Null when not set: the summary
   * then goes to every person with the staff role, as the flag email does.
   */
  readonly staffSummaryEmail: string | null;
  /** H6: the postal address line in the weekly email's footer. */
  readonly postalAddress: string;
  /** The server's secrets. */
  readonly secrets: AppSecrets;
}

/** Thrown when the environment cannot give a usable configuration. Names variables only. */
export class ConfigError extends Error {
  /** One line per variable at fault, each starting with the variable's name. */
  readonly problems: readonly string[];

  constructor(problems: readonly string[]) {
    super(`The app cannot start. Fix these settings:\n- ${problems.join('\n- ')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

const DEFAULT_DATA_DIRECTORY = '.data';
/** The made-up CSVs live one level above the app (ARCHITECTURE, section 8). */
const DEFAULT_DATASET_DIRECTORY = '..';
/** Standard or URL-safe base64, with or without padding. */
const BASE64_PATTERN = /^[A-Za-z0-9+/_-]+={0,2}$/;
const MIN_SECRET_LENGTH_BYTES = 32;

const settingsSchema = z.object({
  APP_BASE_URL: z
    .url({ protocol: /^https?$/ })
    .default('http://localhost:4330')
    .transform((url) => url.replace(/\/+$/, '')),
  DATASET_DIRECTORY: z.string().default(DEFAULT_DATASET_DIRECTORY),
  NETWORK_ENABLED: z.stringbool().default(true),
  BACKUP_RETENTION_DAYS: z.coerce.number().int().min(0).max(365).default(7),
  AI_TIMEOUT_MS: z.coerce.number().int().min(100).max(60_000).default(5000),
  AI_SERVICE: z.enum(AI_SERVICES).default('claude'),
  AI_STANDIN: z.enum(AI_STANDINS).default('rules'),
  // A key is one word: no space inside it. Its form is Anthropic's, so nothing more is checked.
  ANTHROPIC_API_KEY: z.string().regex(/^\S+$/).optional(),
  SLACK_TEAM_ID: z
    .string()
    .regex(/^T[A-Z0-9]{5,20}$/)
    .optional(),
  // A made-up sender on a reserved domain: nothing can be sent to or from it by accident.
  EMAIL_FROM: z.email().default('founder-network@volta-prototype.example'),
  // I7: no default. With none, the weekly summary goes to everyone with the staff role.
  STAFF_SUMMARY_EMAIL: z.email().optional(),
  // H6: a placeholder until Volta gives the real line.
  POSTAL_ADDRESS: z
    .string()
    .min(1)
    .max(200)
    .default('Volta (made-up address), 1 Example Street, Halifax NS, A0A 0A0'),
});

/** What to say about each setting when its value is not usable. Never quotes the value. */
const SETTING_HINTS: Readonly<Record<keyof z.input<typeof settingsSchema>, string>> = {
  APP_BASE_URL: 'must be an http or https address, for example http://localhost:4330',
  DATASET_DIRECTORY: 'must be a folder path',
  NETWORK_ENABLED: 'must be true or false',
  BACKUP_RETENTION_DAYS: 'must be a whole number of days from 0 to 365',
  AI_TIMEOUT_MS: 'must be a whole number of milliseconds from 100 to 60000',
  AI_SERVICE: 'must be claude or standin',
  AI_STANDIN: 'must be rules or unavailable',
  ANTHROPIC_API_KEY: 'must be the key as Anthropic gives it, with no space inside',
  SLACK_TEAM_ID: 'must be a Slack workspace id: T followed by capitals and digits',
  EMAIL_FROM: 'must be an email address',
  STAFF_SUMMARY_EMAIL: 'must be an email address',
  POSTAL_ADDRESS: 'must be one line of up to 200 characters',
};

/** Returns the environment without unset and blank variables, so a blank line means "default". */
function withoutBlanks(env: Environment): Record<string, string> {
  const present: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) {
    if (value !== undefined && value.trim() !== '') present[name] = value.trim();
  }
  return present;
}

/**
 * Decodes one base64 secret.
 *
 * @returns the bytes, or a problem line for `ConfigError`. The line never contains the value.
 */
function decodeSecret(
  variable: string,
  value: string,
): { readonly bytes: Uint8Array } | { readonly problem: string } {
  const problem = `${variable} must be base64 text that decodes to ${MIN_SECRET_LENGTH_BYTES} bytes or more`;
  if (!BASE64_PATTERN.test(value)) return { problem };
  const bytes = Buffer.from(value, 'base64');
  return bytes.byteLength >= MIN_SECRET_LENGTH_BYTES ? { bytes } : { problem };
}

function missingSecret(variable: string): string {
  return `${variable} is not set. In production every secret must be given in the environment`;
}

/** Reads one of the two signing secrets, falling back to the development secret if given. */
function readSigningSecret(
  variable: 'LINK_SIGNING_SECRET' | 'SESSION_SECRET',
  env: Record<string, string>,
  developmentSecrets: DevelopmentSecrets | undefined,
  problems: string[],
): Uint8Array {
  const value = env[variable] ?? developmentSecrets?.[variable];
  if (value === undefined) {
    problems.push(missingSecret(variable));
    return new Uint8Array();
  }
  const decoded = decodeSecret(variable, value);
  if ('problem' in decoded) {
    problems.push(decoded.problem);
    return new Uint8Array();
  }
  return decoded.bytes;
}

function readJobSecret(
  env: Record<string, string>,
  developmentSecrets: DevelopmentSecrets | undefined,
  problems: string[],
): string {
  const value = env.JOB_SECRET ?? developmentSecrets?.JOB_SECRET;
  if (value === undefined) {
    problems.push(missingSecret('JOB_SECRET'));
    return '';
  }
  const decoded = decodeSecret('JOB_SECRET', value);
  if ('problem' in decoded) problems.push(decoded.problem);
  // The scheduler sends the text as it is written in the setting, so the text is what is kept.
  return value;
}

/**
 * C1: the key for Claude's API. Needed when Claude fills the AI seam, and then never made up:
 * there is no development key. Read from the environment as given, so a missing key is reported
 * with every other problem, even when another setting is wrong.
 *
 * @param env the environment without blanks.
 * @returns the key, or null when the AI seam holds a stand-in (or `AI_SERVICE` is not usable,
 *   which is reported on its own).
 */
function readAnthropicApiKey(env: Record<string, string>, problems: string[]): string | null {
  const aiService = env.AI_SERVICE ?? 'claude';
  if (aiService !== 'claude') return null;
  const apiKey = env.ANTHROPIC_API_KEY;
  if (apiKey === undefined) {
    problems.push(
      'ANTHROPIC_API_KEY is not set. AI_SERVICE=claude (the default) needs it; ' +
        'set AI_SERVICE=standin to run without an AI service',
    );
    return null;
  }
  return apiKey;
}

function readSecrets(
  env: Record<string, string>,
  developmentSecrets: DevelopmentSecrets | undefined,
  problems: string[],
): Omit<AppSecrets, 'anthropicApiKey'> {
  return {
    linkSigningSecret: readSigningSecret('LINK_SIGNING_SECRET', env, developmentSecrets, problems),
    sessionSecret: readSigningSecret('SESSION_SECRET', env, developmentSecrets, problems),
    jobSecret: readJobSecret(env, developmentSecrets, problems),
  };
}

/**
 * Returns the absolute folder local data is kept in (`DATA_DIRECTORY`, default `.data`).
 *
 * Exported on its own because the development secrets live in that folder, and they have to be
 * read before `loadConfig` can run.
 *
 * @param projectRoot the folder a relative path is resolved against. Every way the app is
 *   started (`npm run dev`, `npm start`, the scripts) runs from the project folder.
 */
export function resolveDataDirectory(
  env: Environment,
  projectRoot: string = process.cwd(),
): string {
  const configured = env.DATA_DIRECTORY?.trim();
  const hasValue = configured !== undefined && configured !== '';
  return resolve(projectRoot, hasValue ? configured : DEFAULT_DATA_DIRECTORY);
}

/**
 * Reads and checks the whole configuration.
 *
 * @param env the environment, normally `process.env`.
 * @param developmentSecrets secrets to use where the environment gives none. Pass them outside
 *   production only (G4); leave them out and a missing secret is an error.
 * @param projectRoot the folder relative paths are resolved against.
 * @throws ConfigError listing every variable at fault. No value is ever part of the message.
 */
export function loadConfig(
  env: Environment,
  developmentSecrets?: DevelopmentSecrets,
  projectRoot: string = process.cwd(),
): AppConfig {
  const present = withoutBlanks(env);
  const problems: string[] = [];

  const settings = settingsSchema.safeParse(present);
  if (!settings.success) {
    const hints: Readonly<Record<string, string>> = SETTING_HINTS;
    const namesAtFault = new Set(settings.error.issues.map((issue) => String(issue.path[0])));
    for (const name of namesAtFault) {
      // Our own wording, not Zod's: a Zod message can quote the value it was given.
      problems.push(`${name} ${hints[name] ?? 'is not usable'}`);
    }
  }
  const secrets = readSecrets(present, developmentSecrets, problems);
  const anthropicApiKey = readAnthropicApiKey(present, problems);

  if (!settings.success || problems.length > 0) throw new ConfigError(problems);

  return {
    appBaseUrl: settings.data.APP_BASE_URL,
    dataDirectory: resolveDataDirectory(env, projectRoot),
    datasetDirectory: resolve(projectRoot, settings.data.DATASET_DIRECTORY),
    isNetworkEnabled: settings.data.NETWORK_ENABLED,
    backupRetentionDays: settings.data.BACKUP_RETENTION_DAYS,
    aiTimeoutMs: settings.data.AI_TIMEOUT_MS,
    aiService: settings.data.AI_SERVICE,
    aiStandin: settings.data.AI_STANDIN,
    slackTeamId: settings.data.SLACK_TEAM_ID ?? null,
    emailFrom: settings.data.EMAIL_FROM,
    staffSummaryEmail: settings.data.STAFF_SUMMARY_EMAIL ?? null,
    postalAddress: settings.data.POSTAL_ADDRESS,
    secrets: { ...secrets, anthropicApiKey },
  };
}
