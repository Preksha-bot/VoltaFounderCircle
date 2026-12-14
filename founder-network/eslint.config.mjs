/**
 * ESLint configuration.
 *
 * On top of Next.js's own rules, this file enforces the layering in phase2-code-standards
 * (section 2) and the order of the features in CONTRACTS (section 1): imports only point down.
 *
 * The layer rule is `import/no-restricted-paths`. It looks at the FILE an import resolves to,
 * so it refuses an upward import whichever way it is written: with the `@/` alias, or as a
 * relative path (`../board/repository`). `no-restricted-imports` is kept only for what is not a
 * file of ours: the packages `src/lib` must not use.
 *
 * `tests/integration/app-context/layer-rule.test.ts` runs this configuration on one forbidden
 * import per rule, so a change that loosens it fails the tests.
 */

import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

/**
 * The layers, top first, each with the layers below it that it may import (standards, section
 * 2; AGENTS.md, "The layer rule"). `shell` (the stand-in OS) and `prototype` (the prototype's
 * own tools) sit beside the features: they use a feature like a page does and are imported by
 * pages only; the shell may also call the prototype's seed, to fill an empty database on the
 * first visit. Whatever is not listed for a layer is refused.
 */
const LAYERS = {
  app: ['shell', 'prototype', 'features', 'app-context', 'ui', 'lib'],
  shell: ['prototype', 'features', 'app-context', 'connections', 'db', 'ui', 'lib'],
  prototype: ['features', 'app-context', 'connections', 'db', 'ui', 'lib'],
  features: ['app-context', 'connections', 'db', 'ui', 'lib'],
  'app-context': ['connections', 'db', 'lib'],
  connections: ['db', 'lib'],
  db: ['lib'],
  ui: ['lib'],
  lib: [],
};

/**
 * The features, lowest first (CONTRACTS, section 1). A feature may use the features before it
 * in this list, through their `index.ts` only, and none after it: there is no cycle.
 */
const FEATURE_ORDER = [
  'topics',
  'tidy',
  'board',
  'settings',
  'matching',
  'help',
  'blockers',
  'digest',
  'staff',
  'jobs',
];

/**
 * What each feature may use, where CONTRACTS section 1 gives less than "everything below it".
 * A feature not named here may use every feature before it in `FEATURE_ORDER`.
 */
const FEATURE_MAY_USE = {
  tidy: ['topics'],
  board: ['topics'],
  settings: ['board'],
  matching: ['topics', 'board', 'settings'],
  help: ['board', 'settings', 'matching'],
  blockers: ['topics', 'tidy', 'board', 'matching', 'help'],
  staff: ['topics', 'board', 'matching', 'help', 'blockers', 'digest'],
  // 11 Dec: `blockers` too, for the daily clean-up of closed blockers (ASSUMPTIONS B19).
  jobs: ['help', 'blockers', 'digest', 'staff'],
};

const layerFolder = (layer) => `./src/${layer}`;
const featureFolder = (feature) => `./src/features/${feature}`;

/** One zone per layer: the layers it may NOT import, which is every layer it is not given. */
const layerZones = Object.entries(LAYERS).map(([layer, allowed]) => ({
  target: layerFolder(layer),
  from: Object.keys(LAYERS)
    .filter((other) => other !== layer && !allowed.includes(other))
    .map(layerFolder),
  message:
    'Imports only point down the layers (phase2-code-standards, section 2; AGENTS.md, "The layer rule").',
}));

/** For each feature: the features it may not use at all, and the inside of those it may. */
const featureZones = FEATURE_ORDER.flatMap((feature, position) => {
  const mayUse = FEATURE_MAY_USE[feature] ?? FEATURE_ORDER.slice(0, position);
  const mayNotUse = FEATURE_ORDER.filter((other) => other !== feature && !mayUse.includes(other));
  return [
    ...(mayNotUse.length === 0
      ? []
      : [
          {
            target: featureFolder(feature),
            from: mayNotUse.map(featureFolder),
            message:
              'This feature may not use that one: features only use the features below them (CONTRACTS, section 1).',
          },
        ]),
    ...mayUse.map((other) => ({
      target: featureFolder(feature),
      from: featureFolder(other),
      except: ['./index.ts'],
      message:
        'Use the other feature through its index.ts. Its repository, service files, components and copy are private (ARCHITECTURE, section 4).',
    })),
  ];
});

/**
 * Pages, the shell and the prototype's tools use a feature through its index.ts and nothing else
 * of it (ARCHITECTURE, section 4; CONTRACTS, section 0, rule 10): never its repository, and never
 * a component, an action or a service file by path.
 */
const featureInternalsZones = FEATURE_ORDER.map((feature) => ({
  target: ['./src/app', './src/shell', './src/prototype'],
  from: featureFolder(feature),
  except: ['./index.ts'],
  message:
    'Use a feature through its index.ts. A page goes through a service, never straight to the database, and renders a component the feature exports.',
}));

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores(['.next/**', 'out/**', 'build/**', '.data/**', 'next-env.d.ts']),
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      'no-console': 'error',
      eqeqeq: ['error', 'always'],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { attributes: false } },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
    },
  },
  {
    files: ['src/**/*.ts', 'src/**/*.tsx'],
    rules: {
      'import/no-restricted-paths': [
        'error',
        {
          basePath: import.meta.dirname,
          zones: [...layerZones, ...featureZones, ...featureInternalsZones],
        },
      ],
    },
  },
  {
    files: ['src/lib/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['next', 'next/*', 'react', 'react/*', 'react-dom', 'react-dom/*'],
              message:
                'src/lib is plain TypeScript: nothing from Next.js or React (AGENTS.md, "The layer rule").',
            },
          ],
        },
      ],
    },
  },
  {
    // Command-line scripts report progress on the console by design.
    files: ['scripts/**'],
    rules: { 'no-console': 'off' },
  },
]);
