/**
 * A company's logo in the Founder directory, or, when the company gave none, a neutral square
 * with its initials (Preksha, 30 Nov: the company card).
 *
 * The company's name is always written beside it, so the picture is decorative: an empty `alt`,
 * and the initials are hidden from screen readers. `unoptimized` because a logo is a small SVG
 * served as it is (`node_modules/next/dist/docs/01-app/03-api-reference/02-components/image.md`,
 * "dangerouslyAllowSVG"), and an https logo from the OS needs no image host set up.
 *
 * So the browser fetches an https picture from its own host, which is not ours.
 * `referrerPolicy="no-referrer"` keeps the page's address out of that request: the host of a
 * logo or a photo learns nothing of which page of the Founder OS showed it.
 *
 * No directive: rendered inside the directory's Client Component, and on the server in tests.
 */

import Image from 'next/image';
import type { ReactElement } from 'react';

import { initialsOf } from '../directory-display';

import styles from './Directory.module.css';

/** The two sizes, in CSS pixels: a row of the list, and the open card. Match the module's. */
const PIXELS = { list: 36, card: 48 } as const;

/** Props of `DirectoryLogo`. */
export interface DirectoryLogoProps {
  readonly companyName: string;
  /** A site path or an https address (the service passes no other); null when not given. */
  readonly logoUrl: string | null;
  /** `list` in a row of the directory, `card` in the open card. */
  readonly size: 'list' | 'card';
}

/** Renders the logo, or the initials mark in its place. */
export function DirectoryLogo({ companyName, logoUrl, size }: DirectoryLogoProps): ReactElement {
  // The card's size is added to the list's; the list's needs nothing more.
  const sizeClass = size === 'card' ? ` ${styles.large}` : '';
  if (logoUrl === null) {
    return (
      <span
        className={`${styles.picture} ${styles.logoShape} ${styles.mark}${sizeClass}`}
        aria-hidden="true"
      >
        {initialsOf(companyName)}
      </span>
    );
  }
  return (
    <Image
      className={`${styles.picture} ${styles.logoShape}${sizeClass}`}
      src={logoUrl}
      alt=""
      width={PIXELS[size]}
      height={PIXELS[size]}
      unoptimized
      referrerPolicy="no-referrer"
    />
  );
}
