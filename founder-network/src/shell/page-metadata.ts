/**
 * STAND-IN. The browser-tab titles of the stand-in Founder OS's pages (spec 09 Part B: browser
 * title "Founder OS"). Each page file exports one of these as its `metadata`, so the wording
 * stays in `copy.ts` and a page holds none.
 */

import type { Metadata } from 'next';

import {
  BROWSER_TITLE_TEMPLATE,
  dashboardCopy,
  monthlyUpdateCopy,
  problemCopy,
  settingsCopy,
  shellCopy,
  signInCopy,
} from './copy';

/**
 * The `metadata` of each page the shell owns.
 *
 * `root` is the root layout's: the product's name on its own, and the template every page's
 * own title is put through ("Dashboard · Founder OS"). Other owners' pages get the template
 * too, simply by exporting a `title`.
 */
export const pageMetadata = {
  root: {
    title: { default: shellCopy.productName, template: BROWSER_TITLE_TEMPLATE },
    description: shellCopy.productDescription,
  },
  signIn: { title: signInCopy.metadataTitle },
  dashboard: { title: dashboardCopy.metadataTitle },
  monthlyUpdate: { title: monthlyUpdateCopy.metadataTitle },
  settings: { title: settingsCopy.metadataTitle },
  notFound: { title: problemCopy.notFoundMetadataTitle },
} as const satisfies Readonly<Record<string, Metadata>>;
