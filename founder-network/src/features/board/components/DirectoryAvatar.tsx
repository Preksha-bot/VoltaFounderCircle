/**
 * A listed founder's photo on the Founder directory's company card, or, when they gave none, a
 * neutral circle with their initials (Preksha, 30 Nov: the company card).
 *
 * The founder's name is always written beside it, so the picture is decorative: an empty `alt`,
 * and the initials are hidden from screen readers. `unoptimized` and `referrerPolicy` for the
 * reasons `DirectoryLogo` gives.
 *
 * No directive: rendered inside the directory's Client Component, and on the server in tests.
 */

import Image from 'next/image';
import type { ReactElement } from 'react';

import { initialsOf } from '../directory-display';

import styles from './Directory.module.css';

/** The photo's size in CSS pixels. Matches the module's `.picture`. */
const PIXELS = 36;

/** Props of `DirectoryAvatar`. */
export interface DirectoryAvatarProps {
  readonly fullName: string;
  /** A site path or an https address (the service passes no other); null when not given. */
  readonly photoUrl: string | null;
}

/** Renders the photo, or the initials avatar in its place. */
export function DirectoryAvatar({ fullName, photoUrl }: DirectoryAvatarProps): ReactElement {
  if (photoUrl === null) {
    return (
      <span className={`${styles.picture} ${styles.avatarShape} ${styles.mark}`} aria-hidden="true">
        {initialsOf(fullName)}
      </span>
    );
  }
  return (
    <Image
      className={`${styles.picture} ${styles.avatarShape}`}
      src={photoUrl}
      alt=""
      width={PIXELS}
      height={PIXELS}
      unoptimized
      referrerPolicy="no-referrer"
    />
  );
}
