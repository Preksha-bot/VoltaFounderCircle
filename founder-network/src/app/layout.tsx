/**
 * The root layout: the `<html>` and `<body>` of every page, the design tokens, and the browser
 * tab's title.
 *
 * STAND-IN in one respect: the title says "Founder OS" (spec 09 Part B), which is the stand-in
 * shell's name for the product around us. In the real Founder OS this file is the OS's own.
 *
 * No web font is loaded: the tokens in `globals.css` use a system font stack ("Inter" when the
 * reader has it), so the app builds and runs with no network.
 */

import type { Metadata } from 'next';
import type { ReactElement, ReactNode } from 'react';

import { pageMetadata } from '@/shell';

import './globals.css';

export const metadata: Metadata = pageMetadata.root;

/** Props of the root layout. */
interface RootLayoutProps {
  readonly children: ReactNode;
}

/** Renders the document around every page. */
export default function RootLayout({ children }: RootLayoutProps): ReactElement {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
