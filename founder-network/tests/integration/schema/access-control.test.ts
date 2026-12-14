/**
 * Schema-wide access checks: none of these names a table, so a table or function added later is
 * covered the day it is added (phase2-code-standards, section 6: "a new table without policies
 * fails the tests").
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Database } from '@/db/types';

import { createTestDatabase, SUPABASE_DIRECTORY } from '../../support/database';

let db: Database;

beforeAll(async () => {
  db = await createTestDatabase();
});

afterAll(async () => {
  await db.close();
});

describe('the connection to the Founder OS', () => {
  it('is named only in the two migration files of connections (spec 08 V2)', () => {
    const migrationsDirectory = join(SUPABASE_DIRECTORY, 'migrations');
    const namesAnOsObject = /\bos\.[a-z_*]/;

    const filesNamingTheOs = readdirSync(migrationsDirectory)
      .filter((file) => file.endsWith('.sql'))
      .filter((file) =>
        namesAnOsObject.test(readFileSync(join(migrationsDirectory, file), 'utf8')),
      );

    // 0016 adds the directory card's two connection views (Preksha, 30 Nov).
    expect(filesNamingTheOs).toEqual(['0002_os_connections.sql', '0016_directory_profiles.sql']);
  });
});

describe('every table in the network schema', () => {
  it('has row-level security switched on', async () => {
    const unprotected = await db.query<{ table_name: string }>(
      `select c.relname as table_name
       from pg_catalog.pg_class c
       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'network' and c.relkind = 'r' and not c.relrowsecurity`,
    );

    expect(unprotected).toEqual([]);
  });

  it('has at least one written row rule', async () => {
    const withoutPolicy = await db.query<{ table_name: string }>(
      `select c.relname as table_name
       from pg_catalog.pg_class c
       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'network'
         and c.relkind = 'r'
         and not exists (select 1 from pg_catalog.pg_policy p where p.polrelid = c.oid)`,
    );

    expect(withoutPolicy).toEqual([]);
  });

  it('is one of the twenty-two the contract names', async () => {
    const tables = await db.query<{ table_name: string }>(
      `select c.relname as table_name
       from pg_catalog.pg_class c
       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'network' and c.relkind = 'r'
       order by c.relname`,
    );

    expect(tables.map((table) => table.table_name)).toEqual([
      // "This helped" on a shared answer (Preksha, 30 Nov; F7; migration 0017).
      'answer_helpful_marks',
      'asks',
      'been_there',
      // The record that a blocker was removed (11 Dec; B18, B19; migration 0020).
      'blocker_removals',
      'blocker_status_log',
      'blockers',
      'call_offer_details',
      'call_offers',
      'digests_sent',
      'flags_sent',
      'job_runs',
      'network_settings',
      'outcomes',
      'pilot_list',
      'replies',
      'reply_texts',
      'shared_answers',
      'shared_blockers',
      'sharing_log',
      // The founder Volta staff named to be asked about a blocker (11 Dec; E14; migration 0021).
      'staff_ask_requests',
      'topic_changes',
      'topics',
    ]);
  });
});

describe('every foreign key in the network schema', () => {
  it('has an index that starts with its column', async () => {
    // Every foreign key of ours is on one column, so comparing the first index column is enough.
    const unindexed = await db.query<{ table_name: string; constraint_name: string }>(
      `select c.conrelid::regclass::text as table_name, c.conname::text as constraint_name
       from pg_catalog.pg_constraint c
       join pg_catalog.pg_namespace n on n.oid = c.connamespace
       where n.nspname = 'network'
         and c.contype = 'f'
         and not exists (
           select 1
           from pg_catalog.pg_index i
           where i.indrelid = c.conrelid
             and i.indpred is null
             and i.indkey[0] = c.conkey[1]
         )`,
    );

    expect(unindexed).toEqual([]);
  });
});

describe('a request with no sign-in (anon)', () => {
  it('cannot use the network schema', async () => {
    const rows = await db.query<{ can_use: boolean }>(
      `select has_schema_privilege('anon', 'network', 'usage') as can_use`,
    );

    expect(rows).toEqual([{ can_use: false }]);
  });

  it('has no privilege on any network table or view', async () => {
    const granted = await db.query<{ object_name: string; privilege: string }>(
      `select c.relname as object_name, privilege.name as privilege
       from pg_catalog.pg_class c
       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
       cross join unnest(array['select', 'insert', 'update', 'delete', 'truncate']) as privilege (name)
       where n.nspname = 'network'
         and c.relkind in ('r', 'v')
         and has_table_privilege('anon', c.oid, privilege.name)`,
    );

    expect(granted).toEqual([]);
  });

  it('cannot run any network function', async () => {
    const runnable = await db.query<{ function_name: string }>(
      `select p.proname as function_name
       from pg_catalog.pg_proc p
       join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'network' and has_function_privilege('anon', p.oid, 'execute')`,
    );

    expect(runnable).toEqual([]);
  });
});

describe('functions in the network schema', () => {
  it('all have a fixed search path', async () => {
    const withoutSearchPath = await db.query<{ function_name: string }>(
      `select p.proname as function_name
       from pg_catalog.pg_proc p
       join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'network'
         and not exists (
           select 1 from unnest(coalesce(p.proconfig, '{}')) as setting
           where setting like 'search_path=%'
         )`,
    );

    expect(withoutSearchPath).toEqual([]);
  });

  it("run with the caller's rights, except the named few that must cross a row rule", async () => {
    const ownerRights = await db.query<{ function_name: string }>(
      `select p.proname as function_name
       from pg_catalog.pg_proc p
       join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'network' and p.prosecdef
       order by p.proname`,
    );

    expect(ownerRights.map((row) => row.function_name)).toEqual([
      // Twelve: the seven of the first build, merge_topic and rename_topic (Laura 20 Nov, L5),
      // asker_has_network (the review of 26 Nov; I3), list_topic (Laura's main list, 30 Nov) and
      // blockers_naming_me_as_helper ("Help you've given", 30 Nov; G19; migration 0018, whose
      // reason is in its own comment and still needs docs/database.md, section 6, and Matt's
      // approval). Another needs both too (spec 08 V6). Thirteenth: answer_helpful_counts ("This
      // helped", 30 Nov; F7; migration 0017, reason in its own comment), with the same two
      // still to come. Fourteenth and fifteenth: take_down_blocker and close_blocker_as_staff
      // (11 Dec; B18, I5; migration 0020, reasons in their own comments and in docs/database.md,
      // section 6). Sixteenth: check_staff_ask_request (11 Dec; E14; migration 0021): a trigger
      // function nobody can call, which must read network.asks to refuse a founder who was
      // already asked; its reason is in its own comment and in docs/database.md, section 6.
      'answer_helpful_counts',
      'asker_has_network',
      'blockers_naming_me_as_helper',
      'check_help_is_allowed',
      'check_staff_ask_request',
      'close_blocker_as_staff',
      'close_blocker_for_outcome',
      'helper_contact',
      'list_topic',
      'listed_founder_ids',
      'merge_topic',
      'publish_new_blocker',
      'record_helper_has_been_there',
      'rename_topic',
      'revealed_asker',
      'take_down_blocker',
    ]);
  });

  it('let a signed-in person call only the eleven owner’s-rights functions meant for them', async () => {
    const callable = await db.query<{ function_name: string }>(
      `select p.proname as function_name
       from pg_catalog.pg_proc p
       join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'network'
         and p.prosecdef
         and has_function_privilege('authenticated', p.oid, 'execute')
       order by p.proname`,
    );

    expect(callable.map((row) => row.function_name)).toEqual([
      'answer_helpful_counts',
      'asker_has_network',
      'blockers_naming_me_as_helper',
      'close_blocker_as_staff',
      'helper_contact',
      'list_topic',
      'listed_founder_ids',
      'merge_topic',
      'rename_topic',
      'revealed_asker',
      'take_down_blocker',
    ]);
  });

  it('give the jobs no way to take a blocker down or close one, and a person no way to run the clean-up', async () => {
    const callable = await db.query<{ function_name: string; role_name: string }>(
      `select p.proname::text as function_name, r.name as role_name
       from pg_catalog.pg_proc p
       join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       cross join unnest(array['authenticated', 'service_role']) as r (name)
       where n.nspname = 'network'
         and p.proname in ('take_down_blocker', 'close_blocker_as_staff', 'delete_expired_blockers')
         and has_function_privilege(r.name, p.oid, 'execute')
       order by p.proname`,
    );

    expect(callable).toEqual([
      { function_name: 'close_blocker_as_staff', role_name: 'authenticated' },
      { function_name: 'delete_expired_blockers', role_name: 'service_role' },
      { function_name: 'take_down_blocker', role_name: 'authenticated' },
    ]);
  });

  it('give the jobs no way to add a topic to the main list, rename it or merge it', async () => {
    const callable = await db.query<{ function_name: string }>(
      `select p.proname as function_name
       from pg_catalog.pg_proc p
       join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'network'
         and p.proname in ('list_topic', 'merge_topic', 'rename_topic')
         and has_function_privilege('service_role', p.oid, 'execute')`,
    );

    expect(callable).toEqual([]);
  });
});

describe('signed-in people', () => {
  it('have no write privilege on the tables only the database or the jobs write', async () => {
    const writable = await db.query<{ table_name: string; privilege: string }>(
      // A column-level grant counts too, so insert and update are asked column by column.
      `select t.name as table_name, privilege.name as privilege
       from unnest(array[
              'shared_blockers', 'shared_answers', 'sharing_log', 'digests_sent', 'flags_sent',
              'job_runs', 'topic_changes', 'blocker_removals'
            ]) as t (name)
       cross join unnest(array['insert', 'update', 'delete', 'truncate']) as privilege (name)
       where case
               when privilege.name in ('insert', 'update')
                 then has_any_column_privilege('authenticated', 'network.' || t.name, privilege.name)
               else has_table_privilege('authenticated', 'network.' || t.name, privilege.name)
             end`,
    );

    expect(writable).toEqual([]);
  });

  it('cannot set a bookkeeping date (created_at, updated_at) on any table', async () => {
    const settable = await db.query<{ table_name: string; column_name: string }>(
      `select c.relname::text as table_name, a.attname::text as column_name
       from pg_catalog.pg_class c
       join pg_catalog.pg_namespace n on n.oid = c.relnamespace
       join pg_catalog.pg_attribute a on a.attrelid = c.oid
       cross join unnest(array['insert', 'update']) as privilege (name)
       where n.nspname = 'network'
         and c.relkind = 'r'
         and a.attname in ('created_at', 'updated_at')
         and has_column_privilege('authenticated', c.oid, a.attname, privilege.name)`,
    );

    expect(settable).toEqual([]);
  });

  it('cannot set, when sending, the facts someone else or the database fills in later', async () => {
    const settable = await db.query<{ column_name: string }>(
      `select fact.table_name || '.' || fact.column_name as column_name
       from (values
              ('blockers', 'status'), ('blockers', 'closed_at'), ('blockers', 'asks_sent_count'),
              ('replies', 'helped_at'), ('replies', 'talk_more_at'),
              ('replies', 'talk_more_by_person_id'), ('replies', 'text_deleted_at'),
              ('call_offers', 'booking_tapped_at'), ('call_offers', 'booking_tapped_by_person_id'),
              ('call_offers', 'did_talk_answer'), ('call_offers', 'did_talk_answered_at'),
              ('call_offers', 'did_talk_asked_count'), ('call_offers', 'details_deleted_at'),
              ('topics', 'sort_order'), ('topics', 'is_active'), ('topics', 'is_catch_all')
            ) as fact (table_name, column_name)
       where has_column_privilege(
               'authenticated', 'network.' || fact.table_name, fact.column_name, 'insert'
             )`,
    );

    expect(settable).toEqual([]);
  });

  it('cannot update or delete a blocker, an outcome, a topic or the words of a reply', async () => {
    const changeable = await db.query<{ table_name: string; privilege: string }>(
      `select t.name as table_name, privilege.name as privilege
       from unnest(array['blockers', 'outcomes', 'reply_texts', 'call_offer_details', 'topics'])
              as t (name)
       cross join unnest(array['update', 'delete', 'truncate']) as privilege (name)
       where has_any_column_privilege('authenticated', 'network.' || t.name, 'update')
          or (privilege.name <> 'update'
              and has_table_privilege('authenticated', 'network.' || t.name, privilege.name))`,
    );

    expect(changeable).toEqual([]);
  });
});

describe('the jobs (service_role)', () => {
  // L5: a row of topic_changes that is "in progress" is what lets a posted blocker's topic
  // change. Only network.merge_topic may write one.
  it('cannot write the record of topic changes', async () => {
    const writable = await db.query<{ privilege: string }>(
      `select privilege.name as privilege
       from unnest(array['insert', 'update', 'delete', 'truncate']) as privilege (name)
       where case
               when privilege.name in ('insert', 'update')
                 then has_any_column_privilege('service_role', 'network.topic_changes', privilege.name)
               else has_table_privilege('service_role', 'network.topic_changes', privilege.name)
             end`,
    );

    expect(writable).toEqual([]);
  });
});
