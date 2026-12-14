/**
 * The layer rule, as ESLint enforces it (`eslint.config.mjs`; phase2-code-standards, section 2;
 * CONTRACTS, section 1; AGENTS.md, "The layer rule").
 *
 * AGENTS.md tells the maintainer that "ESLint refuses the rest". This test holds the
 * configuration to that: it lints one made-up file per rule, with one import in it, through the
 * project's own configuration, and expects the forbidden ones refused and the allowed ones let
 * through. The files are never written: ESLint is handed the text and a path under `src/`. The
 * imports name real files, because the rule looks at the file an import resolves to.
 */

import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

/** The two rules that make up the layer rule. */
const LAYER_RULES: readonly (string | null)[] = [
  'import/no-restricted-paths',
  'no-restricted-imports',
];

describe('the layer rule in eslint.config.mjs', () => {
  let eslint: ESLint;

  beforeAll(() => {
    eslint = new ESLint({
      cwd: process.cwd(),
      // The made-up files are in no TypeScript project, so the three rules that need type
      // information are switched off here. The layer rule needs none.
      overrideConfig: [
        {
          files: ['**/*.ts', '**/*.tsx'],
          languageOptions: { parserOptions: { projectService: false } },
          rules: {
            '@typescript-eslint/no-floating-promises': 'off',
            '@typescript-eslint/no-misused-promises': 'off',
            '@typescript-eslint/switch-exhaustiveness-check': 'off',
          },
        },
      ],
    });
  });

  /** Lints a file holding one import, and returns which of the two layer rules refused it. */
  async function refusalsOf(filePath: string, importedFrom: string): Promise<(string | null)[]> {
    const code = `import * as imported from '${importedFrom}';\n\nexport { imported };\n`;
    const [result] = await eslint.lintText(code, { filePath });
    if (result === undefined) throw new Error(`ESLint gave no result for ${filePath}.`);
    const fatal = result.messages.filter((message) => message.fatal === true);
    if (fatal.length > 0)
      throw new Error(`ESLint could not read ${filePath}: ${fatal[0]?.message}`);
    return result.messages
      .map((message) => message.ruleId)
      .filter((ruleId) => LAYER_RULES.includes(ruleId));
  }

  it.each([
    // A layer importing a layer above it, or beside it.
    ['src/lib/probe.ts', '@/db'],
    ['src/lib/probe.ts', '@/app-context/types'],
    ['src/ui/probe.ts', '@/app-context/database'],
    ['src/ui/probe.ts', '@/connections'],
    ['src/db/probe.ts', '@/connections'],
    ['src/db/probe.ts', '@/app-context'],
    ['src/connections/probe.ts', '@/app-context'],
    ['src/connections/probe.ts', '@/ui'],
    ['src/app-context/probe.ts', '@/features/topics'],
    ['src/app-context/probe.ts', '@/ui'],
    ['src/app-context/probe.ts', '@/prototype/seed'],
    ['src/features/help/probe.ts', '@/shell'],
    ['src/features/help/probe.ts', '@/prototype/seed'],
    ['src/features/help/probe.ts', '@/app/layout'],
    ['src/prototype/probe.ts', '@/shell'],
    ['src/shell/probe.ts', '@/app/layout'],
    // A page reaches the database through a service, never by itself.
    ['src/app/probe.ts', '@/db/pglite'],
    ['src/app/probe.ts', '@/connections'],
    // The same, written as a relative path.
    ['src/ui/probe.ts', '../app-context/database'],
    ['src/features/help/probe.ts', '../../shell'],
  ])('refuses an import that points up the layers: %s importing %s', async (file, imported) => {
    expect(await refusalsOf(file, imported)).toEqual(['import/no-restricted-paths']);
  });

  it.each([
    ['src/features/help/probe.ts', '@/features/board/repository'],
    ['src/features/help/probe.ts', '../board/repository'],
    ['src/features/help/service/probe.ts', '../../board/repository'],
    ['src/features/help/probe.ts', '@/features/board/service'],
    ['src/features/help/probe.ts', '@/features/board/copy'],
    ['src/features/blockers/probe.ts', '@/features/help/components/RepliesAndOffersPanel'],
  ])(
    'refuses the inside of a feature below, by alias or by relative path: %s importing %s',
    async (file, imported) => {
      expect(await refusalsOf(file, imported)).toEqual(['import/no-restricted-paths']);
    },
  );

  it.each([
    // Above it in the order of CONTRACTS, section 1.
    ['src/features/board/probe.ts', '@/features/blockers'],
    ['src/features/topics/probe.ts', '@/features/tidy'],
    ['src/features/help/probe.ts', '../blockers'],
    ['src/features/staff/probe.ts', '@/features/jobs'],
    // Below it, but not one the contract gives it.
    ['src/features/tidy/probe.ts', '@/features/board'],
    ['src/features/settings/probe.ts', '@/features/topics'],
    // Not `@/features/blockers`: the jobs run its clean-up of closed blockers (11 Dec; B19).
    ['src/features/jobs/probe.ts', '@/features/board'],
  ])('refuses a feature the contract does not give: %s importing %s', async (file, imported) => {
    expect(await refusalsOf(file, imported)).toEqual(['import/no-restricted-paths']);
  });

  it.each([
    ['src/app/probe.ts', '@/features/board/repository'],
    ['src/app/probe.ts', '../features/board/repository'],
    ['src/app/probe.ts', '@/features/board/components/NetworkMenuItem'],
    ['src/app/probe.ts', '@/features/blockers/actions'],
    ['src/app/probe.ts', '@/features/help/service'],
    ['src/shell/probe.ts', '@/features/blockers/repository'],
    ['src/shell/probe.ts', '@/features/board/components/NetworkMenuItem'],
    ['src/prototype/probe.ts', '@/features/staff/repository'],
    ['src/prototype/probe.ts', '@/features/jobs/service'],
  ])(
    'refuses a page, the shell and the prototype tools the inside of a feature: %s importing %s',
    async (file, imported) => {
      expect(await refusalsOf(file, imported)).toEqual(['import/no-restricted-paths']);
    },
  );

  it.each([['next/navigation'], ['next'], ['react'], ['react-dom/server']])(
    'refuses Next.js and React in src/lib: %s',
    async (imported) => {
      expect(await refusalsOf('src/lib/probe.ts', imported)).toEqual(['no-restricted-imports']);
    },
  );

  it.each([
    // Down the layers.
    ['src/app/probe.ts', '@/features/board'],
    ['src/app/probe.ts', '@/shell'],
    ['src/app/probe.ts', '@/prototype/controls'],
    ['src/app/probe.ts', '@/app-context/page'],
    ['src/shell/probe.ts', '@/features/board'],
    ['src/shell/probe.ts', '@/prototype/seed'],
    ['src/prototype/probe.ts', '@/features/jobs'],
    ['src/features/help/probe.ts', '@/app-context/database'],
    ['src/features/help/probe.ts', '@/db/types'],
    ['src/features/help/probe.ts', '@/ui'],
    ['src/features/help/probe.ts', '@/lib/result'],
    ['src/app-context/probe.ts', '@/connections'],
    ['src/connections/probe.ts', '@/db/types'],
    ['src/db/probe.ts', '@/lib/config'],
    ['src/ui/probe.ts', '@/lib/format'],
    ['src/ui/probe.tsx', 'react'],
    // A feature below, through its index.ts.
    ['src/features/help/probe.ts', '@/features/board'],
    ['src/features/help/probe.ts', '../settings'],
    ['src/features/jobs/probe.ts', '@/features/staff'],
    ['src/features/jobs/probe.ts', '@/features/blockers'],
    // A feature's own files.
    ['src/features/board/probe.ts', './repository'],
    ['src/features/board/components/probe.ts', '../copy'],
    // CONTRACTS, section 1: the word rules are plain data, not a stand-in.
    ['src/features/tidy/probe.ts', '@/connections/ai/word-rules'],
  ])('lets through an import that points down: %s importing %s', async (file, imported) => {
    expect(await refusalsOf(file, imported)).toEqual([]);
  });
});
