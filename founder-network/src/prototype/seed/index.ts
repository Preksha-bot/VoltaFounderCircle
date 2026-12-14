/**
 * PROTOTYPE ONLY. The seed's public surface: fills an empty database from the made-up dataset
 * (ASSUMPTIONS J2, J4, D1; spec 09 Part C). This folder goes when the stand-ins go.
 *
 * The stand-in sign-in page (`src/shell`), the controls page and `scripts/db-reset.ts` import
 * from here and from nowhere else in this folder.
 */

import 'server-only';

export { checkSeedDataset, countPrototypeData, ensureSeeded, resetAndSeed } from './service';
export type { PrototypeDataCounts } from './types';
