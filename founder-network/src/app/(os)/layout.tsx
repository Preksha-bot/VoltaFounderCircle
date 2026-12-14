/**
 * STAND-IN. The layout of the `(os)` route group: the stand-in Founder OS shell around every
 * page behind sign-in (spec 09 Part B, "Page shell"; ASSUMPTIONS J1). It stands in for the
 * Founder OS's own layout and goes when our pages move into it.
 *
 * What it shows of the Founders Circle is one menu row (connection C4): the board feature's
 * `NetworkMenuItem`, inside the shell's own link, exactly when `board.getNetworkMenuItem` gives
 * an item (`getShellView`). With the off switch set, or for a person the network is not on for,
 * the row is not there (I3; spec 08 H6). That is a courtesy: the pages and the row rules refuse
 * by themselves.
 *
 * Nobody signed in: the page inside is rendered bare, and its own guard redirects to
 * `/sign-in?returnTo=…` (`src/app-context/page.ts`). The layout does not redirect, because it
 * does not know which page was asked for.
 */

import type { ReactElement, ReactNode } from 'react';

import { getPersonContext } from '@/app-context/page';
import { getShellView, OsShell } from '@/shell';

/** Props of the `(os)` layout. */
interface OsLayoutProps {
  readonly children: ReactNode;
}

/** Renders the shell for the signed-in person, or a bare `<main>` when nobody is signed in. */
export default async function OsLayout({ children }: OsLayoutProps): Promise<ReactElement> {
  const ctx = await getPersonContext();
  if (ctx === null) return <main>{children}</main>;
  return <OsShell view={await getShellView(ctx)}>{children}</OsShell>;
}
