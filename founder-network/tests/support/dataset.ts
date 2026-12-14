/**
 * The made-up dataset for tests (`Phase2/test-*.csv`; spec 09 Part C; spec 06 E, F, K, L).
 *
 * `readTestDataset(ctx, 'blockers')` gives a dataset file as rows, read by the same reader the
 * prototype's seed uses (`src/lib/dataset.ts`). `insertDatasetStartingTopics(ctx)` puts the
 * starting topic list of the dataset into a test database, as a seed script would: the tidy and
 * matching dataset tests score against that list, not against the six topics of
 * `factories.ts`.
 *
 * Use one or the other in a database, never both: `insertStartingTopics` (the six test topics)
 * and `insertDatasetStartingTopics` share ids.
 */

import type { AppContext } from '@/app-context/types';
import { runAs } from '@/db/actor';
import type { CsvRow } from '@/lib/csv';
import { readDataset, type DatasetName } from '@/lib/dataset';

/** The value of `in_starting_list` for a topic of the starting list (D1). */
const IN_STARTING_LIST = 'yes';
/** The value of `in_starting_list` for "Something else" (D7). */
const CATCH_ALL = 'catch-all';
/** The day the starting topics joined the list, well before any test's "now". */
const STARTING_TOPICS_ADDED_ON = '2026-09-01';

/** One topic of the dataset's starting list, as inserted. */
export interface DatasetTopic {
  readonly id: string;
  readonly broadName: string;
  readonly specificName: string;
  readonly example: string;
  readonly isCatchAll: boolean;
}

/**
 * Reads one file of the made-up dataset from the folder the test context is configured with
 * (by default the folder above the app, where the files live).
 */
export function readTestDataset(ctx: AppContext, name: DatasetName): Promise<CsvRow[]> {
  return readDataset(ctx.config.datasetDirectory, name);
}

/**
 * Inserts the dataset's starting list (D1): the 26 specific topics marked
 * `in_starting_list = yes`, in file order (spec 06 C17: a fixed order), then "Something else"
 * last, marked as the catch-all (D7). The 12 reference topics that are not in the starting list
 * are left out: they are answers a test expects, not topics a founder starts with.
 *
 * @returns the 27 topics, in list order.
 */
export async function insertDatasetStartingTopics(ctx: AppContext): Promise<DatasetTopic[]> {
  const rows = await readTestDataset(ctx, 'topics');
  const toTopic = (row: CsvRow, isCatchAll: boolean): DatasetTopic => ({
    id: row.topic ?? '',
    broadName: row.broad_topic ?? '',
    specificName: row.topic_name ?? '',
    example: row.example ?? '',
    isCatchAll,
  });
  const topics = [
    ...rows
      .filter((row) => row.in_starting_list === IN_STARTING_LIST)
      .map((row) => toTopic(row, false)),
    ...rows.filter((row) => row.in_starting_list === CATCH_ALL).map((row) => toTopic(row, true)),
  ];

  await runAs(ctx.db, { kind: 'service' }, (sql) =>
    sql.query(
      `insert into network.topics
         (id, broad_name, specific_name, example, is_catch_all, origin, sort_order, added_on)
       select t.id, t.broad_name, t.specific_name, t.example, t.is_catch_all, 'starting_list',
              t.sort_order, $2::date
       from jsonb_to_recordset($1::jsonb) as t (
         id text, broad_name text, specific_name text, example text, is_catch_all boolean,
         sort_order integer
       )`,
      [
        JSON.stringify(
          topics.map((topic, index) => ({
            id: topic.id,
            broad_name: topic.broadName,
            specific_name: topic.specificName,
            example: topic.example,
            is_catch_all: topic.isCatchAll,
            sort_order: (index + 1) * 10,
          })),
        ),
        STARTING_TOPICS_ADDED_ON,
      ],
    ),
  );
  return topics;
}
