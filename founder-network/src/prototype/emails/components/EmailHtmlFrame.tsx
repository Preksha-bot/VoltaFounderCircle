/**
 * PROTOTYPE ONLY. Shows an email's HTML body without trusting it.
 *
 * The HTML is whatever was handed to the sender. It is put into an `<iframe>` through `srcDoc`
 * with an empty `sandbox`, which switches everything off: scripts do not run, forms do not
 * submit, links cannot open a tab or move this page, and the frame has no access to this site's
 * cookies or storage (it gets an origin of its own). The HTML is never written into our own
 * page. The email's links are listed beside the frame as real links (`EmailLinkList`).
 *
 * A Server Component: the frame needs no script of ours.
 */

import type { ReactElement } from 'react';

import styles from './EmailHtmlFrame.module.css';

/** Props of `EmailHtmlFrame`. */
export interface EmailHtmlFrameProps {
  /** The HTML body, exactly as the outbox kept it. */
  readonly html: string;
  /** The frame's accessible name. */
  readonly title: string;
}

/** Renders the locked frame. */
export function EmailHtmlFrame({ html, title }: EmailHtmlFrameProps): ReactElement {
  return (
    <iframe
      className={styles.frame}
      title={title}
      sandbox=""
      referrerPolicy="no-referrer"
      srcDoc={html}
    />
  );
}
