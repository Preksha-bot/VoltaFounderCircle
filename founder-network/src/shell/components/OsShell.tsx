/**
 * STAND-IN. The whole stand-in Founder OS shell around a page: the frame, with the menu in its
 * sidebar and the account control in its top bar (spec 09 Part B, "Page shell"; connection C4).
 *
 * `src/app/(os)/layout.tsx` renders this for a signed-in person. At hand-over the real Founder
 * OS's own layout takes its place, and the one part of ours that moves into it is the board
 * feature's `NetworkMenuItem` (see `ShellMenu`).
 *
 * A Server Component: it only puts the three parts together.
 */

import type { ReactElement, ReactNode } from 'react';

import type { ShellView } from '../types';

import { AccountLink } from './AccountLink';
import { ShellFrame } from './ShellFrame';
import { ShellMenu } from './ShellMenu';

/** Props of `OsShell`. */
export interface OsShellProps {
  /** From `getShellView(ctx)`. */
  readonly view: ShellView;
  /** The page. */
  readonly children: ReactNode;
}

/** Renders the stand-in shell around a page for the signed-in person. */
export function OsShell({ view, children }: OsShellProps): ReactElement {
  return (
    <ShellFrame
      menu={<ShellMenu view={view} />}
      account={<AccountLink label={view.topBarAccount} />}
    >
      {children}
    </ShellFrame>
  );
}
