/**
 * STAND-IN. The line icons of the stand-in Founder OS's menu and top bar (spec 09 Part B: "Nav
 * items ... icon + label"; "sidebar toggle icon button"; the account button's "up-down icon").
 *
 * Drawn the way the shared kit draws its own (`src/ui/Icon.tsx`): inline SVG on a 24-unit grid,
 * stroked in the current text colour, round caps and joins, 16px. They are the shell's own
 * because the kit's icon set is fixed and holds no menu icon. Every one is decorative: the row
 * or button beside it always carries its name as text.
 */

import type { ReactElement } from 'react';

/** The icons the stand-in shell draws. */
export type ShellIconName =
  | 'menu'
  | 'switch'
  | 'sign-out'
  | 'dashboard'
  | 'funnel'
  | 'assumptions'
  | 'transcripts'
  | 'updates'
  | 'network'
  | 'office-hours'
  | 'company'
  | 'settings'
  | 'staff-dashboard';

/** Props of `ShellIcon`. */
export interface ShellIconProps {
  /** Which icon to draw. */
  readonly name: ShellIconName;
}

const PATHS: Readonly<Record<ShellIconName, readonly string[]>> = {
  menu: ['M4 5h16v14H4z', 'M9 5v14'],
  switch: ['m8 10 4-4 4 4', 'm8 14 4 4 4-4'],
  'sign-out': ['M10 4H5v16h5', 'M15 8l4 4-4 4', 'M19 12H9'],
  dashboard: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'],
  funnel: ['M3 5h18l-7 8v6l-4-2v-4z'],
  assumptions: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'm8.5 12 2.5 2.5 4.5-5'],
  transcripts: ['M6 3h9l4 4v14H6z', 'M9 12h7', 'M9 16h7'],
  updates: ['M5 4h14v16H5z', 'M9 9h6', 'M9 13h6', 'M9 17h3'],
  network: [
    'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
    'M3 20a6 6 0 0 1 12 0',
    'M16 5.5a3 3 0 0 1 0 5.5',
    'M18 15a6 6 0 0 1 3 5',
  ],
  'office-hours': ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 7v5l3 2'],
  company: ['M5 21V4h9v17', 'M14 9h5v12', 'M3 21h18', 'M9 8h1', 'M9 12h1', 'M9 16h1'],
  settings: ['M4 7h10', 'M18 7h2', 'M4 17h2', 'M10 17h10', 'M16 5v4', 'M8 15v4'],
  'staff-dashboard': ['M4 20h16', 'M7 20v-7', 'M12 20V5', 'M17 20v-10'],
};

/** Draws one of the shell's line icons, hidden from assistive technology. */
export function ShellIcon({ name }: ShellIconProps): ReactElement {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      aria-hidden="true"
    >
      {PATHS[name].map((path) => (
        <path key={path} d={path} />
      ))}
    </svg>
  );
}
