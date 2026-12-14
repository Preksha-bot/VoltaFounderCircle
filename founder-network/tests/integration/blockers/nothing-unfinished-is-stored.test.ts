/**
 * Privacy rule 5, read off the source: an unfinished blocker is stored nowhere. Not in browser
 * storage, not in the page's address, not in a log (spec 02 A5.6, A5.7; spec 08 S1, S2, S5;
 * privacy rules 5 and 6).
 *
 * The database half of the rule is tested by running the preview and counting rows
 * (`preview-and-post.test.ts`). What the BROWSER keeps cannot be run here: the project's tests
 * have no browser. So this file reads every source file of the feature and its three pages and
 * fails if one of them names a place where typed text or a card could be kept or sent. A new use
 * of any of them has to change this test, and so has to be looked at.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const PROJECT = fileURLToPath(new URL('../../../', import.meta.url));
const OWNED_FOLDERS = [
  'src/features/blockers',
  'src/app/(os)/network/blockers',
  'src/app/(os)/network/past',
];

/** Browser stores, and the calls that send data without a Server Action. */
const KEEPS_OR_SENDS =
  /\b(localStorage|sessionStorage|indexedDB|openDatabase|sendBeacon|BroadcastChannel)\b|document\.cookie|\bcaches\.(open|match)\b|\bfetch\(/;

/** Ways a Client Component could put state in the page's address. */
const WRITES_THE_ADDRESS =
  /\b(pushState|replaceState|useSearchParams|useRouter|usePathname)\b|\blocation\.(hash|search|href|assign|replace)\b/;

interface SourceFile {
  readonly path: string;
  readonly text: string;
}

/** Every source file under the owned folders, tests left out. */
function sourceFiles(): SourceFile[] {
  return OWNED_FOLDERS.flatMap((folder) =>
    readdirSync(join(PROJECT, folder), { recursive: true, encoding: 'utf8' })
      .filter((name) => /\.(ts|tsx)$/.test(name) && !name.endsWith('.test.ts'))
      .map((name) => {
        const path = join(PROJECT, folder, name);
        return {
          path: relative(PROJECT, path).replaceAll('\\', '/'),
          text: readFileSync(path, 'utf8'),
        };
      }),
  );
}

/** The files that run in the browser: Client Components, and the hooks and helpers they share. */
function isBrowserFile(file: SourceFile): boolean {
  return (
    file.text.startsWith("'use client'") ||
    /\/(card-state|form-state|topic-options|use-blocker-cards|use-update-submit|send-action|page-ids)\.ts$/.test(
      file.path,
    )
  );
}

function pathsMatching(files: readonly SourceFile[], pattern: RegExp): string[] {
  return files.filter((file) => pattern.test(file.text)).map((file) => file.path);
}

describe('an unfinished blocker is stored nowhere', () => {
  const files = sourceFiles();
  const browserFiles = files.filter(isBrowserFile);

  it('finds the files it is meant to read', () => {
    const paths = files.map((file) => file.path);

    expect(paths).toContain('src/features/blockers/components/UpdateWithBlockersForm.tsx');
    expect(paths).toContain('src/features/blockers/components/use-blocker-cards.ts');
    expect(paths).toContain('src/app/(os)/network/blockers/new/page.tsx');
    expect(browserFiles.map((file) => file.path)).toEqual(
      expect.arrayContaining([
        'src/features/blockers/components/AddBlockerForm.tsx',
        'src/features/blockers/components/EditableText.tsx',
        'src/features/blockers/components/PreviewCardItem.tsx',
        'src/features/blockers/components/BlockerQuestion.tsx',
        'src/features/blockers/components/BlockersNextButton.tsx',
        'src/features/blockers/components/blockers-form-context.ts',
        'src/features/blockers/components/UpdateWithBlockersForm.tsx',
        'src/features/blockers/components/use-blocker-cards.ts',
        'src/features/blockers/components/use-update-submit.ts',
        'src/features/blockers/card-state.ts',
        'src/features/blockers/form-state.ts',
      ]),
    );
  });

  it('keeps nothing in browser storage and sends nothing except through a Server Action', () => {
    expect(pathsMatching(files, KEEPS_OR_SENDS)).toEqual([]);
  });

  it('gives the cards no address: nothing typed or chosen goes into the page’s address', () => {
    expect(pathsMatching(browserFiles, WRITES_THE_ADDRESS)).toEqual([]);
  });

  it('writes no log line from the open page, and never to the console', () => {
    expect(pathsMatching(files, /\bconsole\./)).toEqual([]);
    expect(pathsMatching(browserFiles, /\blogger\b/)).toEqual([]);
  });

  it('reaches the server only through the feature’s own Server Actions: the preview, the two final saves, a status and a take-down', () => {
    const importsOfActions = browserFiles
      .filter((file) => /from '\.\.\/actions'/.test(file.text))
      .map((file) => ({
        path: file.path,
        actions: [...file.text.matchAll(/\b(\w+Action)\b(?=[^;]*from '\.\.\/actions')/g)].map(
          (match) => match[1],
        ),
      }))
      .sort((left, right) => left.path.localeCompare(right.path));

    expect(importsOfActions).toEqual([
      {
        path: 'src/features/blockers/components/AddBlockerForm.tsx',
        actions: ['postBlockerAction'],
      },
      {
        path: 'src/features/blockers/components/BlockerStatusPanel.tsx',
        // The take-down sends the blocker's id and nothing else (B18).
        actions: ['setBlockerStatusAction', 'takeDownBlockerAction'],
      },
      {
        path: 'src/features/blockers/components/use-blocker-cards.ts',
        actions: ['previewBlockersAction'],
      },
      {
        path: 'src/features/blockers/components/use-update-submit.ts',
        actions: ['submitUpdateWithBlockersAction'],
      },
    ]);
  });
});
