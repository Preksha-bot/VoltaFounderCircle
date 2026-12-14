/**
 * Next.js configuration for the Founder network prototype (Next.js 16, App Router).
 *
 * Three settings, each with its reason beside it. Nothing here is a secret or a feature switch:
 * those are environment variables, read and checked in `src/lib/config.ts`.
 */

import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // PGlite loads its WebAssembly build and data files from its own package folder at run time,
  // so it must stay a plain Node dependency and not be bundled into the server build.
  serverExternalPackages: ['@electric-sql/pglite'],
  // `cacheComponents` is left off on purpose: every page here is per-person and uncached, and
  // the classic rendering model ports to whichever Next.js version the Founder OS is on.
  logging: {
    // Privacy rule 6: names, email addresses, blocker text and reply text never go into logs.
    // In development Next.js prints every Server Function call WITH ITS ARGUMENTS to the
    // terminal unless this is off, and our arguments are exactly those things: the contact
    // details a founder saves, the "What helped?" line, the monthly update's answers. The app's
    // own logger (`src/lib/logger.ts`) records each action by name, ids and counts instead.
    serverFunctions: false,
    incomingRequests: {
      // The address of a no-login email link ends in its signed code (`/email/<action>/<token>`),
      // which is all it takes to press "Confirm" for that founder. It stays out of the
      // development request log.
      ignore: [/^\/email\//],
    },
  },
};

export default nextConfig;
