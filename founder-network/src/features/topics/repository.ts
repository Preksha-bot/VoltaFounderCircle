/**
 * SQL for the topic list, and the mapping from rows to `Topic` (`network.topics`).
 *
 * Read-only but for one statement. A topic is added inside a blocker's save, by the database,
 * and renamed or merged only by Volta staff through `network.rename_topic` and
 * `network.merge_topic`, which the staff feature calls (`docs/database.md`, section 7). The
 * one write here is `insertStartingTopics`: the starting list, loaded once before launch.
 *
 * `network.topics` is granted column by column (`docs/database.md`, section 2, point 6), so
 * every query names its columns: `select *` is refused for a signed-in person. `created_at` is
 * not readable at all, on purpose.
 */

import 'server-only';

import type { SqlExecutor } from '@/db/types';

import type { StartingTopic, Topic, TopicOrigin } from './types';

interface TopicRow {
  id: string;
  broad_name: string;
  specific_name: string;
  example: string | null;
  is_active: boolean;
  is_catch_all: boolean;
  is_listed: boolean;
  origin: string;
  added_on: string;
}

// The two fragments below are constants of this file, never input: every value a caller
// supplies is passed as a parameter.

/** The columns of a `Topic`, in one place. `added_on` is read as text: a day, not a `Date`. */
const TOPIC_COLUMNS = `t.id, t.broad_name, t.specific_name, t.example, t.is_active,
                       t.is_catch_all, t.is_listed, t.origin, t.added_on::text as added_on`;

/** The list's fixed order (spec 06 C17). The id breaks a tie so the order never changes. */
const TOPIC_ORDER = `t.sort_order, t.id`;

function toTopicOrigin(origin: string): TopicOrigin {
  if (origin === 'starting_list' || origin === 'added') return origin;
  // A check constraint allows only these two, so anything else is a schema that has moved on.
  throw new Error('network.topics holds an origin this code does not know.');
}

function toTopic(row: TopicRow): Topic {
  return {
    id: row.id,
    broadName: row.broad_name,
    specificName: row.specific_name,
    example: row.example,
    isActive: row.is_active,
    isCatchAll: row.is_catch_all,
    isListed: row.is_listed,
    origin: toTopicOrigin(row.origin),
    addedOn: row.added_on,
  };
}

/** Reads every topic, in the list's fixed order. */
export async function selectAllTopics(sql: SqlExecutor): Promise<Topic[]> {
  const rows = await sql.query<TopicRow>(
    `select ${TOPIC_COLUMNS} from network.topics t order by ${TOPIC_ORDER}`,
  );
  return rows.map(toTopic);
}

/**
 * Reads Laura's main list: the topics a founder picks from and the AI step is sent (`is_active`
 * and `is_listed`), in the list's fixed order. A topic a person added waits off it (30 Nov).
 */
export async function selectActiveTopics(sql: SqlExecutor): Promise<Topic[]> {
  const rows = await sql.query<TopicRow>(
    `select ${TOPIC_COLUMNS} from network.topics t
     where t.is_active and t.is_listed
     order by ${TOPIC_ORDER}`,
  );
  return rows.map(toTopic);
}

/** Reads the topics with the given ids, active or not, in the list's fixed order. */
export async function selectTopicsByIds(
  sql: SqlExecutor,
  topicIds: readonly string[],
): Promise<Topic[]> {
  if (topicIds.length === 0) return [];
  const rows = await sql.query<TopicRow>(
    `select ${TOPIC_COLUMNS} from network.topics t
     where t.id = any($1::text[])
     order by ${TOPIC_ORDER}`,
    [topicIds],
  );
  return rows.map(toTopic);
}

/**
 * Adds the topics of the starting list that the list does not hold yet, in one statement.
 *
 * Run as the service: a signed-in person may add a topic only with a blocker, and such a topic
 * waits off the main list. These rows are on the main list at once (`is_listed` defaults to
 * true) with origin `starting_list`, and keep the place in the order the file gave them.
 *
 * A row is skipped, never changed, when the list already has a topic with its id or its name
 * (ignoring capitals and spacing), or already has a "Something else" (`on conflict do
 * nothing` covers all three rules). That is what makes a second load harmless.
 *
 * @param addedAt the moment of the load. The database turns it into the Atlantic day the
 *   topics joined the list (`network.atlantic_day`).
 * @returns the ids that were added.
 */
export async function insertStartingTopics(
  sql: SqlExecutor,
  topics: readonly StartingTopic[],
  addedAt: Date,
): Promise<string[]> {
  if (topics.length === 0) return [];
  const rows = await sql.query<{ id: string }>(
    `insert into network.topics
       (id, broad_name, specific_name, example, is_catch_all, origin, sort_order, added_on)
     select t.id, t.broad_name, t.specific_name, t.example, t.is_catch_all, 'starting_list',
            t.sort_order, network.atlantic_day($2::timestamptz)
     from jsonb_to_recordset($1::jsonb) as t (
       id text, broad_name text, specific_name text, example text, is_catch_all boolean,
       sort_order integer
     )
     order by t.sort_order
     on conflict do nothing
     returning id`,
    [
      JSON.stringify(
        topics.map((topic) => ({
          id: topic.id,
          broad_name: topic.broadName,
          specific_name: topic.specificName,
          example: topic.example,
          is_catch_all: topic.isCatchAll,
          sort_order: topic.sortOrder,
        })),
      ),
      addedAt.toISOString(),
    ],
  );
  return rows.map((row) => row.id);
}
