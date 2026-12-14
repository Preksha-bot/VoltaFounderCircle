/**
 * Reads one file of the made-up dataset (`Phase2/test-*.csv`; ARCHITECTURE, section 8; spec 09
 * Part C).
 *
 * The files are read in place, from the folder in `config.datasetDirectory`. The prototype's seed
 * and the dataset tests both come through here, so the four file names and the way a file is
 * read are written down once. Everything in the files is made up (privacy rule 8).
 */

import 'server-only';

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { parseCsv, type CsvRow } from './csv';

/** The four files of the dataset, by what they hold. */
export const DATASET_FILES = {
  /** 25 founders at 22 companies, with their teammates' names. */
  founders: 'test-founders.csv',
  /** 39 topics: the 26 of the starting list, 12 reference answers, and "Something else". */
  topics: 'test-topics.csv',
  /** 40 been-there records. */
  beenThere: 'test-been-there.csv',
  /** 57 blockers as typed, with the expected results. */
  blockers: 'test-blockers.csv',
} as const;

/** Which file of the dataset to read. */
export type DatasetName = keyof typeof DATASET_FILES;

/**
 * Reads one dataset file into rows keyed by its column names.
 *
 * @param datasetDirectory the folder holding the files: `config.datasetDirectory`.
 * @returns the rows in file order. Every value is text, exactly as written in the file.
 * @throws when the file is missing or is not readable CSV. Nothing is guessed or skipped.
 */
export async function readDataset(datasetDirectory: string, name: DatasetName): Promise<CsvRow[]> {
  // The comments inside the two calls are read by the bundler (Turbopack), and they are the
  // opt-out its own warning names. The dataset folder is a setting and sits outside the app, so
  // the bundler cannot know which files this reads; without the opt-out it packs the whole
  // project folder into the server build to be safe. The file is read where it lies at run time,
  // by the prototype's seed and the dataset tests only, and is never part of a deployment.
  const filePath = join(/* turbopackIgnore: true */ datasetDirectory, DATASET_FILES[name]);
  return parseCsv(await readFile(/* turbopackIgnore: true */ filePath, 'utf8'));
}
