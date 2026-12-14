/**
 * The small set of line icons the shared components use.
 *
 * Drawn the way the stand-in Founder OS draws its icons (spec 09, Part B): inline SVG on a
 * 24-unit grid, stroked in the current text colour, round caps and joins, 16px by default.
 */

import type { ReactElement } from 'react';

import styles from './Icon.module.css';

/** The icons available. */
export type IconName = 'check' | 'info' | 'warning' | 'error' | 'arrow-left' | 'thumbs-up';

/** Props for {@link Icon}. */
export interface IconProps {
  /** Which icon to draw. */
  readonly name: IconName;
  /** Width and height in pixels. */
  readonly size?: 16 | 20;
  /**
   * What the icon means, for a screen reader. Leave it out when the icon sits beside text that
   * already says it: the icon is then hidden from assistive technology.
   */
  readonly label?: string;
}

const PATHS: Readonly<Record<IconName, readonly string[]>> = {
  check: ['M20 6 9 17l-5-5'],
  info: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'M12 16v-4', 'M12 8h.01'],
  warning: [
    'm21.73 18-8-14a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z',
    'M12 9v4',
    'M12 17h.01',
  ],
  error: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z', 'm15 9-6 6', 'm9 9 6 6'],
  'arrow-left': ['m12 19-7-7 7-7', 'M19 12H5'],
  // The hand's outline is one closed path, so a feature may fill it to show a pressed state.
  'thumbs-up': [
    'M7 10v12',
    'M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z',
  ],
};

/** Draws one line icon in the current text colour. Decorative unless `label` is given. */
export function Icon({ name, size = 16, label }: IconProps): ReactElement {
  return (
    <svg
      className={styles.icon}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      role={label === undefined ? undefined : 'img'}
      aria-label={label}
      aria-hidden={label === undefined ? true : undefined}
    >
      {PATHS[name].map((path) => (
        <path key={path} d={path} />
      ))}
    </svg>
  );
}
