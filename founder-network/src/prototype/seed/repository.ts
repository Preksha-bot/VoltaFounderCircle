/**
 * PROTOTYPE ONLY. SQL for the seed and the reset (ASSUMPTIONS J2, J4; `docs/database.md`,
 * sections 11 and 12). SQL only: what is written, and when, is decided in `./service.ts`.
 *
 * Two kinds of statement, kept apart as section 12 asks:
 * - What the Founder OS and a seed own (companies, people, Volta's consent list, topics, the
 *   pilot list, settings, been-there history, asks) is inserted directly, AS THE SERVICE. This
 *   is the one place in the app that writes another feature's table without going through it
 *   (CONTRACTS, section 2).
 * - What a founder does (post a blocker, close it, reply, offer a call) goes through the
 *   database's own functions and inserts, AS THAT FOUNDER, so the lock, the cap and the triggers
 *   hold for seeded rows exactly as for rows the app saves.
 *
 * Being stand-in code, this file may name the stand-in tables `os.*` and `prototype.*`. A
 * feature never does.
 */

import 'server-only';

import type { SqlExecutor } from '@/db/types';

import type {
  PrototypeDataCounts,
  SeedAsk,
  SeedBeenThere,
  SeedBlocker,
  SeedCallOffer,
  SeedClose,
  SeedCompany,
  SeedDirectoryConsent,
  SeedDirectoryProfile,
  SeedFounderPhoto,
  SeedPerson,
  SeedReply,
  SeedSettings,
  SeedTeamMember,
  SeedTopic,
} from './types';

// ---------------------------------------------------------------------------------------------
// Is there anything, and how much
// ---------------------------------------------------------------------------------------------

/** True when the stand-in OS knows at least one person: the prototype has been seeded (J2). */
export async function hasPeople(sql: SqlExecutor): Promise<boolean> {
  const rows = await sql.query<{ has_people: boolean }>(
    `select exists (select 1 from os.people) as has_people`,
  );
  return rows[0]?.has_people ?? false;
}

interface CountsRow {
  companies: number;
  founders: number;
  staff_and_coaches: number;
  team_members: number;
  topics: number;
  pilot_founders: number;
  settings_rows: number;
  consent_answers: number;
  been_there_records: number;
  open_blockers: number;
  closed_blockers: number;
  shared_answers: number;
  replies: number;
  call_offers: number;
  asks: number;
}

/** Counts what the prototype's database holds. Numbers only. Run as the service. */
export async function selectPrototypeDataCounts(sql: SqlExecutor): Promise<PrototypeDataCounts> {
  const rows = await sql.query<CountsRow>(
    `select
       (select count(*)::int from os.companies) as companies,
       (select count(*)::int from os.people p where p.role = 'founder') as founders,
       (select count(*)::int from os.people p where p.role <> 'founder') as staff_and_coaches,
       (select count(*)::int from os.team_members) as team_members,
       (select count(*)::int from network.topics) as topics,
       (select count(*)::int from network.pilot_list) as pilot_founders,
       (select count(*)::int from network.network_settings) as settings_rows,
       (select count(*)::int from os.directory_consents) as consent_answers,
       (select count(*)::int from network.been_there) as been_there_records,
       (select count(*)::int from network.blockers b where b.status = 'open') as open_blockers,
       (select count(*)::int from network.blockers b where b.status <> 'open') as closed_blockers,
       (select count(*)::int from network.shared_answers) as shared_answers,
       (select count(*)::int from network.replies) as replies,
       (select count(*)::int from network.call_offers) as call_offers,
       (select count(*)::int from network.asks) as asks`,
  );
  const [row] = rows;
  if (row === undefined) throw new Error('The count statement returned no row.');
  return {
    companies: row.companies,
    founders: row.founders,
    staffAndCoaches: row.staff_and_coaches,
    teamMembers: row.team_members,
    topics: row.topics,
    pilotFounders: row.pilot_founders,
    settingsRows: row.settings_rows,
    consentAnswers: row.consent_answers,
    beenThereRecords: row.been_there_records,
    openBlockers: row.open_blockers,
    closedBlockers: row.closed_blockers,
    sharedAnswers: row.shared_answers,
    replies: row.replies,
    callOffers: row.call_offers,
    asks: row.asks,
  };
}

// ---------------------------------------------------------------------------------------------
// Emptying (run as the service, in one transaction)
// ---------------------------------------------------------------------------------------------

/**
 * The tables to empty, in an order no foreign key refuses:
 * - `network.blockers` first: deleting a blocker takes its shared row, its log rows, its
 *   outcome and shared answer, and its replies and call offers with their text
 *   (`on delete cascade`);
 * - then the asks, which a deleted blocker leaves behind on purpose (migration 0024);
 * - then the been-there records, and only then the topics they and the blockers pointed at
 *   (`on delete restrict`);
 * - then the tables nothing points at, the record of removed blockers among them
 *   (`network.blocker_removals`, migration 0020: it names a blocker by a plain id);
 * - the stand-in OS last: the consent answers, the directory profiles and the people before the
 *   companies they belong to (a founder's photo is a column of `os.people` and goes with them).
 *
 * `prototype.clock` is NOT here: its one row is part of the stand-in itself, not data.
 * `network.topic_changes` is NOT here either: the service has no write privilege on it
 * (`0005_topics.sql`), so it is emptied first, through the stand-in function
 * `prototype.clear_topic_changes()` (see `deleteAllPrototypeData`).
 */
const TABLES_TO_EMPTY = [
  'network.blockers',
  'network.asks',
  'network.been_there',
  'network.topics',
  'network.network_settings',
  'network.pilot_list',
  'network.digests_sent',
  'network.flags_sent',
  'network.job_runs',
  'network.blocker_removals',
  'prototype.outbox',
  'os.monthly_update_drafts',
  'os.monthly_updates',
  'os.directory_consents',
  'os.company_directory_profiles',
  'os.team_members',
  'os.people',
  'os.companies',
] as const;

/**
 * Empties every table of ours and of the stand-ins (J2: "Reset data"). Deleting is allowed here
 * and nowhere else: no feature and no signed-in person can delete a blocker.
 *
 * The record of topic renames and merges (Laura 20 Nov, L5) goes first: it points at the topics
 * it names (`on delete restrict`), and nobody may write that table, the service included. The
 * stand-in function `prototype.clear_topic_changes()` (`supabase/standins/0003_prototype.sql`)
 * deletes its rows and can do nothing else, so "Reset data" works after a rename or a merge and
 * the lock on a posted blocker's topic is as closed as before.
 */
export async function deleteAllPrototypeData(sql: SqlExecutor): Promise<void> {
  await sql.query(`select prototype.clear_topic_changes()`);
  // The table names are constants of this file, never input.
  for (const table of TABLES_TO_EMPTY) {
    await sql.query(`delete from ${table}`);
  }
}

// ---------------------------------------------------------------------------------------------
// The stand-in Founder OS (run as the service)
// ---------------------------------------------------------------------------------------------

/** Inserts the made-up companies. */
export async function insertCompanies(
  sql: SqlExecutor,
  companies: readonly SeedCompany[],
): Promise<void> {
  await sql.query(
    `insert into os.companies (id, name, description, stage, team_size, location)
     select c.id, c.name, c.description, c.stage, c.team_size, c.location
     from jsonb_to_recordset($1::jsonb) as c (
       id uuid, name text, description text, stage text, team_size integer, location text
     )`,
    [
      JSON.stringify(
        companies.map((company) => ({
          id: company.id,
          name: company.name,
          description: company.description,
          stage: company.stage,
          team_size: company.teamSize,
          location: company.location,
        })),
      ),
    ],
  );
}

/** Inserts the made-up people who can sign in: founders, the staff member and the coach. */
export async function insertPeople(sql: SqlExecutor, people: readonly SeedPerson[]): Promise<void> {
  await sql.query(
    `insert into os.people (id, full_name, email, company_id, role)
     select p.id, p.full_name, p.email, p.company_id, p.role
     from jsonb_to_recordset($1::jsonb) as p (
       id uuid, full_name text, email text, company_id uuid, role text
     )`,
    [
      JSON.stringify(
        people.map((person) => ({
          id: person.id,
          full_name: person.fullName,
          email: person.email,
          company_id: person.companyId,
          role: person.role,
        })),
      ),
    ],
  );
}

/** Inserts the teammates who have no login: names the tidy step takes out (C2). */
export async function insertTeamMembers(
  sql: SqlExecutor,
  teamMembers: readonly SeedTeamMember[],
): Promise<void> {
  await sql.query(
    `insert into os.team_members (id, company_id, full_name)
     select m.id, m.company_id, m.full_name
     from jsonb_to_recordset($1::jsonb) as m (id uuid, company_id uuid, full_name text)`,
    [
      JSON.stringify(
        teamMembers.map((member) => ({
          id: member.id,
          company_id: member.companyId,
          full_name: member.fullName,
        })),
      ),
    ],
  );
}

/**
 * Inserts the made-up answers on Volta's consent form (connection C11; Laura 20 Nov, L4): the
 * list the Founder directory starts from. A founder with no row here has not answered.
 */
export async function insertDirectoryConsents(
  sql: SqlExecutor,
  consents: readonly SeedDirectoryConsent[],
): Promise<void> {
  await sql.query(
    `insert into os.directory_consents (person_id, said_yes)
     select c.person_id, c.said_yes
     from jsonb_to_recordset($1::jsonb) as c (person_id uuid, said_yes boolean)`,
    [
      JSON.stringify(
        consents.map((consent) => ({ person_id: consent.personId, said_yes: consent.saidYes })),
      ),
    ],
  );
}

/**
 * True when the stand-in OS holds companies and not one directory profile yet: a database
 * seeded before the directory card existed (Preksha, 30 Nov), which `ensureSeeded` tops up.
 */
export async function needsDirectoryProfiles(sql: SqlExecutor): Promise<boolean> {
  const rows = await sql.query<{ needs_profiles: boolean }>(
    `select exists (select 1 from os.companies)
            and not exists (select 1 from os.company_directory_profiles) as needs_profiles`,
  );
  return rows[0]?.needs_profiles ?? false;
}

/**
 * Inserts what each company shows in the directory, matched to the company by its name. A name
 * the OS does not hold is skipped, and a company that already has a profile keeps it, so the
 * statement is safe to run again.
 */
export async function insertDirectoryProfiles(
  sql: SqlExecutor,
  profiles: readonly SeedDirectoryProfile[],
): Promise<void> {
  await sql.query(
    `insert into os.company_directory_profiles
       (company_id, logo_url, website_url, shows_description)
     select c.id, p.logo_url, p.website_url, p.shows_description
     from jsonb_to_recordset($1::jsonb) as p (
       company_name text, logo_url text, website_url text, shows_description boolean
     )
     join os.companies c on c.name = p.company_name
     on conflict (company_id) do nothing`,
    [
      JSON.stringify(
        profiles.map((profile) => ({
          company_name: profile.companyName,
          logo_url: profile.logoUrl,
          website_url: profile.websiteUrl,
          shows_description: profile.showsDescription,
        })),
      ),
    ],
  );
}

/**
 * Gives founders their made-up photo, matched by company name and full name. A founder who
 * already has a photo keeps it, so the statement is safe to run again.
 */
export async function updateFounderPhotos(
  sql: SqlExecutor,
  photos: readonly SeedFounderPhoto[],
): Promise<void> {
  await sql.query(
    `update os.people f
     set photo_url = p.photo_url
     from jsonb_to_recordset($1::jsonb) as p (company_name text, full_name text, photo_url text)
     join os.companies c on c.name = p.company_name
     where f.company_id = c.id
       and f.full_name = p.full_name
       and f.role = 'founder'
       and f.photo_url is null`,
    [
      JSON.stringify(
        photos.map((photo) => ({
          company_name: photo.companyName,
          full_name: photo.fullName,
          photo_url: photo.photoUrl,
        })),
      ),
    ],
  );
}

// ---------------------------------------------------------------------------------------------
// What a seed owns of the network (run as the service)
// ---------------------------------------------------------------------------------------------

/**
 * Inserts the starting topic list (D1). A seeded topic gives its own `sort_order` and its
 * `added_on` day (`docs/database.md`, section 5).
 *
 * @param addedOn the day the list is said to have started, as `YYYY-MM-DD`.
 */
export async function insertStartingTopics(
  sql: SqlExecutor,
  topics: readonly SeedTopic[],
  addedOn: string,
): Promise<void> {
  await sql.query(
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
        topics.map((topic) => ({
          id: topic.id,
          broad_name: topic.broadName,
          specific_name: topic.specificName,
          example: topic.example,
          is_catch_all: topic.isCatchAll,
          sort_order: topic.sortOrder,
        })),
      ),
      addedOn,
    ],
  );
}

/** I3: puts founders on the pilot list. */
export async function insertPilotList(
  sql: SqlExecutor,
  personIds: readonly string[],
  addedAt: Date,
): Promise<void> {
  await sql.query(
    `insert into network.pilot_list (person_id, added_at)
     select person_id, $2::timestamptz from unnest($1::uuid[]) as person_id`,
    [personIds, addedAt.toISOString()],
  );
}

/**
 * Inserts settings rows with made-up contact details (J4), each with the founder's own choice
 * for the directory (F6; Laura 20 Nov, L4).
 */
export async function insertSettings(
  sql: SqlExecutor,
  settings: readonly SeedSettings[],
): Promise<void> {
  await sql.query(
    `insert into network.network_settings
       (person_id, email, slack_member_id, booking_url, video_url, directory_choice)
     select s.person_id, s.email, s.slack_member_id, s.booking_url, s.video_url,
            s.directory_choice
     from jsonb_to_recordset($1::jsonb) as s (
       person_id uuid, email text, slack_member_id text, booking_url text, video_url text,
       directory_choice text
     )`,
    [
      JSON.stringify(
        settings.map((row) => ({
          person_id: row.personId,
          email: row.email,
          slack_member_id: row.slackMemberId,
          booking_url: row.bookingUrl,
          video_url: row.videoUrl,
          directory_choice: row.directoryChoice,
        })),
      ),
    ],
  );
}

/** Inserts been-there history: records with no blocker behind them (J4; E7 rule 5). */
export async function insertBeenThereHistory(
  sql: SqlExecutor,
  records: readonly SeedBeenThere[],
): Promise<void> {
  await sql.query(
    `insert into network.been_there
       (id, person_id, topic_id, source, source_blocker_id, happened_at)
     select r.id, r.person_id, r.topic_id, r.source, null, r.happened_at
     from jsonb_to_recordset($1::jsonb) as r (
       id uuid, person_id uuid, topic_id text, source text, happened_at timestamptz
     )`,
    [
      JSON.stringify(
        records.map((record) => ({
          id: record.id,
          person_id: record.personId,
          topic_id: record.topicId,
          source: record.source,
          happened_at: record.happenedAt.toISOString(),
        })),
      ),
    ],
  );
}

/**
 * Inserts asks as the weekly job would have (E9): the database refuses one for a blocker that is
 * Only Volta or closed, and counts each on its blocker.
 */
export async function insertAsks(sql: SqlExecutor, asks: readonly SeedAsk[]): Promise<void> {
  await sql.query(
    `insert into network.asks (id, blocker_id, helper_id, week, asked_at)
     select a.id, a.blocker_id, a.helper_id, a.week, a.asked_at
     from jsonb_to_recordset($1::jsonb) as a (
       id uuid, blocker_id uuid, helper_id uuid, week text, asked_at timestamptz
     )`,
    [
      JSON.stringify(
        asks.map((ask) => ({
          id: ask.id,
          blocker_id: ask.blockerId,
          helper_id: ask.helperId,
          week: ask.week,
          asked_at: ask.askedAt.toISOString(),
        })),
      ),
    ],
  );
}

// ---------------------------------------------------------------------------------------------
// What a founder does (run as that founder)
// ---------------------------------------------------------------------------------------------

/**
 * Posts one blocker through `network.post_blocker`, with its past date as `p_now`. The shared
 * row and the sharing-log row are written by the database, as in the app.
 *
 * A clean row has nothing taken out, so `removed_items` is empty and there is no "Would help"
 * line (B3). The marks are the ones the prototype's own stand-in would leave (CONTRACTS,
 * position 27; C11): placed by "the AI", anonymity not checked.
 *
 * A blocker with a new topic is posted as the app posts one (D2, D4): the payload carries the
 * names, and the database adds the topic, gives it its id and puts it last in the list.
 */
export async function postSeedBlocker(sql: SqlExecutor, blocker: SeedBlocker): Promise<void> {
  const { topic } = blocker;
  const payload = {
    id: blocker.id,
    original_text: blocker.originalText,
    headline: blocker.headline,
    wording: blocker.wording,
    removed_items: [],
    would_help: null,
    ...(topic.kind === 'listed'
      ? { topic_id: topic.topicId }
      : {
          new_topic: {
            broad_name: topic.broadName,
            specific_name: topic.specificName,
            example: topic.example,
          },
        }),
    topic_set_by: 'ai',
    topic_certainty: 'placed',
    anonymity: 'not_checked',
    is_personal: false,
    sharing_choice: blocker.sharingChoice,
  };
  await sql.query(`select network.post_blocker($1::jsonb, $2::timestamptz) as saved`, [
    JSON.stringify(payload),
    blocker.postedAt.toISOString(),
  ]);
}

/**
 * Closes one blocker as solved through `network.set_blocker_status`, sharing its "What helped?"
 * line. The outcome, the shared answer and the been-there record follow in the database.
 */
export async function closeSeedBlocker(sql: SqlExecutor, close: SeedClose): Promise<void> {
  const tap = {
    blocker_id: close.blockerId,
    status: 'solved',
    outcome: { helped_by_person_id: null, what_helped: close.whatHelped, share_what_helped: true },
  };
  await sql.query(`select network.set_blocker_status($1::jsonb, $2::timestamptz) as changed`, [
    JSON.stringify(tap),
    close.closedAt.toISOString(),
  ]);
}

/**
 * Sends one reply as the helper: the settings row, the fact and the words, in the order the app
 * uses (`docs/database.md`, section 12). The words are plain text (G3; Laura 20 Nov, L2): the
 * row rule on `network.reply_texts` is what keeps them to the two founders and Volta staff
 * (privacy rule 4).
 */
export async function insertSeedReply(sql: SqlExecutor, reply: SeedReply): Promise<void> {
  await sql.query(`select s.person_id from network.ensure_my_settings() s`);
  await sql.query(
    `insert into network.replies (id, blocker_id, helper_id, sent_at) values ($1, $2, $3, $4)`,
    [reply.id, reply.blockerId, reply.helperId, reply.sentAt.toISOString()],
  );
  await sql.query(`insert into network.reply_texts (reply_id, text) values ($1, $2)`, [
    reply.id,
    reply.text,
  ]);
}

/**
 * Sends one call offer as the helper: the settings row, the fact and its details. With a booking
 * link the offer carries no typed times (spec 04 G15). The optional line is plain text, read by
 * the same people as a reply's words (G7; Laura 20 Nov, L2).
 */
export async function insertSeedCallOffer(sql: SqlExecutor, offer: SeedCallOffer): Promise<void> {
  await sql.query(`select s.person_id from network.ensure_my_settings() s`);
  await sql.query(
    `insert into network.call_offers (id, blocker_id, helper_id, sent_at) values ($1, $2, $3, $4)`,
    [offer.id, offer.blockerId, offer.helperId, offer.sentAt.toISOString()],
  );
  await sql.query(
    `insert into network.call_offer_details
       (call_offer_id, booking_url, typed_times, video_url, note)
     values ($1, $2, $3::text[], $4, $5)`,
    [offer.id, offer.bookingUrl, [], offer.videoUrl, offer.note],
  );
}
