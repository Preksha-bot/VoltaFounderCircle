# Founders Circle: handoff (version 1)

12 December 2026. For the Founder OS's maintainer.

Founders Circle lets a founder share a blocker in the monthly update (or at any time), check a
tidied card, choose who sees it, and get help from a founder who has been through the same
thing. This folder holds the working code, built on the Founder OS's stack and run against a
stand-in Founder OS with made-up data. In the code and the database it is called "Founder
network" (schema `network`, address `/network`).

- `founder-network/`: the code. `test-*.csv`: the made-up dataset the local run and the
  dataset tests read.
- `CODE-DOCUMENTATION.md`: every folder and file. `RISKS.md`: the four risks.
- `CODE-REVIEW.md`: the code review of 12 December: what was found, what was fixed, and what
  is left for a decision or for integration.

**Launch companies.** Founders Circle starts with ten companies: Blyyss, Auto Agent Cloud,
Pricing for Profit (Katy), Axondigi, SurfMatch, WorkCore AI, Linden, Wordsworth, AetherStack and
Inspired Creative Group. We know them by name only: we hold nothing about what each does, its
logo or its CEO. Section 6 says what that means for go-live.

## What is in `founder-network/`

The folder is laid out so that what gets integrated is the main thing, and everything else is
easy to tell apart.

| Part | Where | At integration |
| --- | --- | --- |
| The feature itself | `src/features/`, `src/app-context/`, `src/connections/`, `src/db/`, `src/lib/`, `src/ui/`; the pages under `src/app/(os)/network/`, `src/app/(os)/staff/`, `src/app/email/`, `src/app/api/jobs/`; `supabase/migrations/`; `scripts/run-job.ts`, `scripts/switch-on-launch-companies.ts`, `scripts/load-starting-topics.ts` with `supabase/starting-topics.csv` | Copied into the OS |
| Stand-ins, so it runs on its own | `src/shell/`, `src/prototype/`, `src/app/prototype/`, `src/app/sign-in/`, the three stand-in OS pages (`dashboard`, `monthly-update`, `settings`), every `standin-*.ts`, `supabase/standins/`, `public/directory/`, `scripts/db-reset.ts` | Removed, in the order of section 10 |
| Tests | `tests/` only: `unit/` (mirrors `src/`, no database), `integration/` (in-memory Postgres), `dataset/` (scores the made-up dataset), `support/` (helpers) | Kept beside the code, or run from here |

No test file sits under `src/`. The AI service test of 26 November (its runner, and the
keys template) is not in this folder: it chose the AI service and is not needed to integrate.

## 1. What it is built with

| Part | Used | Version |
| --- | --- | --- |
| Languages | TypeScript (app and tests), SQL with PL/pgSQL (database), CSS Modules (styles) | TypeScript 5.9.3 |
| Runtime | Node.js | 24 or later (checked on 24.19.0, npm 11.17.0) |
| Framework | Next.js, App Router, with React | Next.js 16.4.6, React 19.3.0 |
| Database | Postgres, written for Supabase (row-level security, views, functions, triggers) | Postgres 15 or later |
| Local database | PGlite: Postgres running inside the Node process, so no Docker is needed | 0.5.17 |
| Input checks | Zod | 4.6.7 |
| AI service | Claude Sonnet 5.5 (`claude-sonnet-5-5`) on Claude's own API, through `@anthropic-ai/sdk` | SDK 1.8.0 |
| Tests and tools | Vitest, ESLint, Prettier, tsx | 5.1.1, 9.39.5, 3.10.1, 4.23.15 |

Exact versions of every package are in `package-lock.json`. No other outside service is called:
emails are kept in a local outbox, and Slack, email and calendars are only ever opened as links.

## 2. Run it

From `founder-network/`:

```bash
npm ci
npm run dev        # http://localhost:4330
npm run check      # types, lint, format, all tests, production build
npm run launch-topics      # go-live only: load the starting topic list into the database
npm run launch-companies   # go-live only: switch on the founders of the ten launch companies
```

- Nothing needs setting up. The first visit fills the database with the made-up data, and
  sign-in is a list of made-up people (no passwords).
- Without a Claude key a local stand-in tidies the cards. To use Claude, put
  `ANTHROPIC_API_KEY=<key>` in `founder-network/.env.local`.
- Local tools: `/prototype/controls` (move the clock, run the jobs, reset the data) and
  `/prototype/emails` (every email that would have been sent).
- The local database allows one process at a time: stop `npm run dev` before
  `npm run db:reset` or `npm run job -- <name>`.
- If Windows PowerShell blocks scripts, use `npm.cmd` in place of `npm`.
- The made-up sign-in and the two local tools work under `npm run dev`. In a production build
  (`npm run build`, `npm start`) they answer "not found" unless `ALLOW_STANDINS=true` is set,
  so a deployed copy cannot be signed in to as anybody.

## 3. Where it stands

Checked on 12 December in this folder, after the restructure and the code review, with
`npm run check`:

- Types, lint and format: clean. Tests: 4,243 passed in 233 files. Production build: clean.
- `npm audit`: nothing in the packages that run in production. Two findings in development
  tools (`cross-spawn`, critical; `minimatch`, low), both with a fix through `npm audit fix`.
  The fix has not been applied.
- The code was reviewed as a pull request would be, and the findings were fixed where a fix
  needed no decision: `CODE-REVIEW.md` lists every finding with its status. Two of its ten
  major findings are open, for the real host (B2) and real volumes (P1).
- This code now differs from the prototype it was copied from on 11 December: the fixes were
  made here only.
- The main screens were then opened in a browser on the local run (sign-in, adding a blocker,
  a blocker's page, the network page, the staff dashboard and pilot list): no error.
- Not done: no run against the real Founder OS, its Supabase project or real founders.

## 4. Where it meets the Founder OS

The code touches the OS in nine named places and nowhere else. Each is filled by a stand-in
today. Swapping one never changes a file under `src/features/`.

| # | Connection | Our side | What changes at integration |
| --- | --- | --- | --- |
| C1 | Who is signed in | `SessionConnection`; view `network.current_person` | One adapter, one line |
| C2 | Company and people | Views `network.company_profiles`, `network.company_people` | Redefine the views |
| C3 | The monthly update | `BlockersFormSection`; `network.submit_update_with_blockers` | Place the component; redefine one function |
| C4 | Menu and dashboard | `NetworkMenuItem`, `NetworkDashboardCard` | Place the two components |
| C5 | Send one email | `EmailConnection` | One adapter, one line |
| C6 | Run a job | `POST /api/jobs/<name>` | Schedule five calls |
| C7 | Staff or coach | `network.my_role()`, `network.is_staff_or_coach()`, `network.staff_people` | Redefine the functions and the view |
| C9 | Settings page | `NetworkSettingsSection` | Place the component |
| C11 | Volta's consent list | View `network.directory_consents` | Redefine the view |

Two more seams sit behind interfaces: the AI service (`TidyProvider`, already filled by Claude)
and the database (`Database`, filled by PGlite locally).

## 5. Steps to integrate

Keep the off switch (`NETWORK_ENABLED`) and the pilot list on through all of it, so nothing
reaches a real founder until both say so.

1. **Copy the code in.** `src/features/`, `src/app-context/`, `src/lib/`, `src/ui/`,
   `src/connections/` and `src/db/` (without their stand-ins), the pages under
   `src/app/(os)/network/`, `src/app/(os)/staff/`, `src/app/email/` and `src/app/api/jobs/`,
   `scripts/run-job.ts`, the two launch scripts (`scripts/load-starting-topics.ts`,
   `scripts/switch-on-launch-companies.ts`), `supabase/starting-topics.csv`, and
   `supabase/migrations/`.
2. **Database.** Rewrite `0002_os_connections.sql` and the connection views of
   `0016_directory_profiles.sql` over the OS's real tables, then apply `supabase/migrations/`
   to a Supabase branch. Never apply `supabase/standins/`.
   Check: the tests in `tests/integration/schema/` pass.
3. **Database client and sign-in.** Write a Postgres adapter for the `Database` interface (the
   comment at the top of `src/db/index.ts` gives the three steps) and a session adapter that
   returns the signed-in person's id from Supabase Auth. Set it on the `session:` line of
   `src/connections/index.ts` and point `SIGN_IN_PATH` (`src/app-context/return-to.ts`) at the
   OS's sign-in. Check: the app runs on the OS's data.
4. **Screens.** Place the four components in the OS's own pages: `BlockersFormSection` (with
   `BlockerQuestion` and `BlockersNextButton`) in the monthly update form, `NetworkMenuItem`,
   `NetworkDashboardCard` and `NetworkSettingsSection`. Point `network.mark_update_submitted`
   at the OS's own "update submitted" write, so the update and its blockers save together.
   `src/app/(os)/monthly-update/page.tsx` is the working example.
5. **Email, then schedules.** Write an adapter for `EmailConnection` over the OS's sender (the
   `email:` line). Schedule the five jobs as `POST /api/jobs/<name>` with the job secret;
   `supabase/scheduled-jobs.example.sql` shows it with Supabase Cron.
6. **AI.** Already wired. Set `ANTHROPIC_API_KEY` in the hosting environment.
7. **Remove the stand-ins.** Follow the checklist in section 10: it names every stand-in,
   what takes its place, which tests go with it, and what the tests still need afterwards.
8. **Go live small.** Run `npm run check` and Supabase's Security Advisor. Then follow the
   launch plan in section 6: the topic list is loaded with `npm run launch-topics`, the ten
   launch companies go on the pilot list (`network.pilot_list`) with
   `npm run launch-companies`, and the feature is switched on.

## 6. Launch plan: the ten launch companies

Founders Circle is switched on for these ten companies first, and for nobody else:

1. Blyyss
2. Auto Agent Cloud
3. Pricing for Profit (Katy)
4. Axondigi
5. SurfMatch
6. WorkCore AI
7. Linden
8. Wordsworth
9. AetherStack
10. Inspired Creative Group

**What we have, and what we do not.** We have the ten names and nothing else. We do not have
what each company does, its logo, its CEO or any founder's name, so none of that is in the code
or in the made-up dataset. The names are in one file,
`src/features/staff/launch-companies.ts`, and are the only real names in the code. The demo
data stays made up: the ten companies do not appear on any screen of the local run.

**What that means at go-live.**

- Everything a screen shows about a company (description, logo, website, people, photos) comes
  from the Founder OS's own records through the connection views (C2, C11). Where the OS holds
  none of it, the directory card shows the company's name alone. Nothing needs filling in for
  launch, and nothing is made up.
- A company is found by its name. The match ignores capitals and extra spaces and nothing more,
  so each name must be checked against the OS's company records first. "Pricing for Profit
  (Katy)" is kept as it was given, and "Pricing for Profit" is accepted too: what "(Katy)"
  refers to is not confirmed.
- Whether each of the ten is in the Founder OS today, and under which spelling, is not checked.
  Nothing here has been run against the real OS.

### How the ten companies connect to the Founder OS

The ten companies are not created by this code, and nothing about them is stored in it beyond
the names. They are joined to the feature through the Founder OS's own records, in three places.

| What the feature needs | Where it reads it | What the maintainer does |
| --- | --- | --- |
| Each company exists, under a name | `network.company_profiles` (`company_id`, `name`, `description`): connection C2, rewritten over the OS's company table in step 2 of section 5 | Nothing more, if the ten are in the OS's company table. A company that is not there is added in the OS, never here |
| Each company's founders can sign in and belong to it | `network.company_people` (`person_id`, `company_id`, `full_name`) and `network.current_person` (`role` is `founder`): connections C1 and C2. `person_id` is the id the OS's sign-in gives the person | Nothing more, if the founders have accounts. A founder with no account cannot be switched on |
| The founders are switched on | `network.pilot_list`, one row per founder | Run `npm run launch-companies` (the steps below) |

Three more things come from the OS when it holds them, and are simply absent when it does not:

- What the company does: `description` in `network.company_profiles`. Empty or missing is
  fine; the code reads it as empty.
- Logo, website and the description on the directory card: `network.company_directory_profiles`.
  A company with no row there shows its name alone.
- A founder in the Founder directory: only when they said yes on Volta's consent form
  (`network.directory_consents`, connection C11), with their photo from
  `network.founder_photos` when there is one. Until the consent form exists the directory is
  empty, which is correct.

**Check the names first.** Once the views of step 2 read the OS's real tables, this query shows
which of the ten the OS holds and how many founders of each can sign in. It compares names the
way the launch command does: capitals and extra spaces ignored.

```sql
select c.company_id, c.name, count(p.person_id) as founders_who_can_sign_in
from network.company_profiles c
left join network.company_people p
  on p.company_id = c.company_id and p.person_id is not null
where lower(btrim(regexp_replace(c.name, '\s+', ' ', 'g'))) in (
  'blyyss', 'auto agent cloud', 'pricing for profit (katy)', 'pricing for profit', 'axondigi',
  'surfmatch', 'workcore ai', 'linden', 'wordsworth', 'aetherstack', 'inspired creative group'
)
group by c.company_id, c.name
order by c.name;
```

Ten rows with at least one founder each means the launch command will switch all ten on. A
missing row is a company the OS does not hold under that spelling. Two rows for one name are two
companies that share it: the command would switch both on, so one of them has to be renamed in
the OS, or the list narrowed, first.

### Steps

1. Laura confirms the ten names, and the spelling the OS stores each under. Correct
   `launch-companies.ts` where they differ (`alsoKnownAs` takes a second spelling).
2. After the integration steps of section 5, with `NETWORK_ENABLED` still `false`, load the
   topic list: `npm run launch-topics` (the next part says what it does). Then run
   `npm run launch-companies`. It puts every founder of the ten companies who can sign in on
   the pilot list, in one transaction, and prints one line per company: how many founders were
   switched on, or "not found in the Founder OS", or "no founder who can sign in". When two
   companies in the OS share a launch name it switches both on and says so, to be checked by
   hand. It exits with code 2 when a company was not found or has no founder yet.
3. Fix what it reports (a spelling, or a founder missing from the OS) and run it again. It is
   safe to repeat: founders already on the list are skipped, and nobody is taken off.
4. Check the pilot list on the staff dashboard (`/staff/dashboard`). Staff can take a founder
   off there, and put back one they took off.
5. Set `NETWORK_ENABLED=true`. The feature is now visible to the founders of the ten
   companies, to Volta staff and to coaches, and to nobody else.
6. A founder who joins a launch company later is not switched on by itself: run the command
   again.

To open Founders Circle to every founder later, change the inside of
`network.person_has_network()` (`0003_pilot_access.sql`) and nothing else.

### Also needed before the first founder signs in: the topic list

Every blocker is filed under a topic from Volta's main list, and the tidy step places it on that
list. The list lives in `network.topics`, and a new database starts with it empty: no migration
fills it. On the local run the seed does; on a real database one command does.

```bash
npm run launch-topics                     # loads supabase/starting-topics.csv
npm run launch-topics -- another-file.csv # or a list kept somewhere else
```

- **The list.** `supabase/starting-topics.csv` holds 26 subtopics under their topics, and
  "Something else". It is the list the feature was built and tested with. **Laura has not
  confirmed it as the list to launch with.** She can correct the file in a spreadsheet: one row
  per subtopic, with the topic, an id (a lower-case slug such as `first-customer`), the name,
  and one plain line saying what belongs there, which the AI step reads to place a blocker.
- **What the command does.** It checks the file first (a missing column, an id that is not a
  slug, a repeated id or name, no "Something else" row or more than one) and names the line at
  fault. Then it adds every topic to the main list in the file's order, in one transaction.
- **Safe to repeat.** A topic the database already holds, by id or by name, is left exactly as
  it is. Nothing is ever renamed or removed by a load: those are staff's, on the dashboard. So a
  second run adds nothing, and a run after the file has grown adds only the new rows.
- **Not tried:** the screens with an empty topic list. Load the list before anyone signs in.

## 7. Settings to set in production

Every setting is described in `founder-network/.env.example`.

| Setting | What it is |
| --- | --- |
| `ANTHROPIC_API_KEY` | Secret. Without it the app does not start in production |
| `LINK_SIGNING_SECRET`, `JOB_SECRET` | Secrets. The first signs the no-login links in the weekly email; the second is what the scheduler sends to run a job |
| `SESSION_SECRET` | Secret for the stand-in sign-in cookie. Goes away with the stand-in sign-in |
| `APP_BASE_URL` | Where the app is reached. Links in emails start with it |
| `EMAIL_FROM`, `POSTAL_ADDRESS` | The sender address and the postal line of the weekly email. Made up today |
| `STAFF_SUMMARY_EMAIL` | The one address the weekly summary for Volta goes to. Empty means every staff member |
| `SLACK_TEAM_ID` | Volta's Slack workspace id. Without it the "Message on Slack" button is not shown |
| `NETWORK_ENABLED` | The off switch. `false` hides the whole feature from everyone |
| `ALLOW_STANDINS` | Leave unset. `true` switches the made-up sign-in and the local tools on in production, for a demo with made-up data only. Goes away with the stand-ins |
| `AI_TIMEOUT_MS`, `BACKUP_RETENTION_DAYS` | Wait for the AI before the fallback card (5000); the days named in the deletion wording (7) |

## 8. What needs the maintainer's decision

- How the OS reads the signed-in person on the server, and how company and role are stored.
- Whether a founder can read other companies' names and descriptions today (assumed yes).
- Approval of the owner's-rights (`security definer`) functions a signed-in person can call.
- The scheduler (Supabase Cron is assumed) and the job secret's home.
- The backup setting behind "Backup copies are gone within 7 days".
- The open points of the code review (`CODE-REVIEW.md`), above all two: how the weekly job
  runs on the real host (B2), and paging for the staff dashboard before it holds real volumes
  (P1).
- How long an ask is kept once its blocker is gone. Since migration `0024` it stays, without
  its link to the blocker, so the cap of 2 asks a month holds; nothing deletes it yet.
- AI data: requests to Claude are processed in the United States or worldwide and kept up to 30
  days unless a zero-retention agreement is signed. Known names and contact details are taken
  out before anything is sent.

## 9. Not in version 1

- Real email sending and real scheduling (both stop at the connection).
- Anything inside Slack, Gmail or a calendar: they are links only.
- A link in an email that signs the founder in.
- Adding one founder to the pilot list from the dashboard when they have never posted or
  helped. `npm run launch-companies` adds every founder of the ten launch companies; the
  dashboard can take a founder off and put them back.
- Languages other than English, a mobile app, event features.

## 10. Removing the stand-ins: the checklist

The stand-ins are in this folder on purpose: they are what lets the code run and be tested with
no Founder OS. They come out at integration, in this order. The order has not been carried out
here. After each step run `npm run typecheck`: it names every file that still imports
something that was removed.

Until the last of them is gone, production is protected by a gate: the made-up sign-in and the
two local tools answer "not found" on a production build unless `ALLOW_STANDINS=true`
(`src/app-context/standins-gate.ts`). Do not set it on a deployment that holds real data.

### A. Replace: what a real part takes the place of

| # | Stand-in | Replace it with | Where the swap is made |
| --- | --- | --- | --- |
| 1 | Sign-in: `src/connections/os/standin-session.ts`, `src/app/sign-in/`, and `listPeopleForSignIn` in `src/connections/os/os-data.ts` | A session adapter that returns the signed-in person's id from Supabase Auth | The `session:` line of `src/connections/index.ts`; `SIGN_IN_PATH` in `src/app-context/return-to.ts` |
| 2 | Email: `src/connections/email/standin-outbox.ts`, `src/app/prototype/emails/`, `src/prototype/emails/` | An adapter for `EmailConnection` over the OS's sender | The `email:` line of `src/connections/index.ts` |
| 3 | Database: PGlite in `src/db/index.ts` (`openDatabase`), with `src/db/data-folder-lock.ts` | A Postgres adapter for the `Database` interface (three steps at the top of `src/db/index.ts`) | `openDatabase` |
| 4 | The made-up Founder OS in SQL: `supabase/standins/` | The real project. Never apply this folder to it | Step 2 of section 5 rewrites the connection views instead |
| 5 | Clock: `src/app-context/adjustable-clock.ts`, `src/app/prototype/controls/`, `src/prototype/controls/` | The system clock (`src/lib/clock.ts`) | `buildComposition` in `src/app-context/index.ts` |
| 6 | The OS's pages: `src/app/(os)/dashboard/`, `monthly-update/`, `settings/`, `src/app/(os)/layout.tsx`, the error and not-found files, `src/app/layout.tsx`, `src/app/page.tsx`, and all of `src/shell/` | The OS's own pages, with the four components placed in them (step 4 of section 5) | The OS's pages. Keep the design tokens of `src/app/globals.css`: `src/ui/` is styled with them |
| 7 | Made-up data: `src/prototype/seed/`, `scripts/db-reset.ts` (and `db:reset` in `package.json`), `public/directory/`, the four `test-*.csv` | The OS's own data, the ten launch companies and the topic list, each loaded by its own command (section 6) | Nothing to wire |

### B. Delete: what only served the stand-ins

- `src/app-context/dev-secrets.ts` and `dev-settings.ts`: in production every secret and
  setting comes from the environment. `loadAppConfig` in `src/app-context/index.ts` then calls
  `loadConfig(env)` alone.
- `src/app-context/standins-gate.ts`, with `getPrototypeStandins` and `PrototypeStandins` in
  `src/app-context/index.ts`, once nothing imports them.
- The settings that only they read, in `src/lib/config.ts` and `.env.example`:
  `SESSION_SECRET`, `AI_STANDIN`, `DATA_DIRECTORY`, `DATASET_DIRECTORY`, `ALLOW_STANDINS`.
- The layers `shell` and `prototype` in `eslint.config.mjs`.
- Merge the one function of `src/instrumentation.ts` and the `logging` block of
  `next.config.ts` into the OS's own files.

### C. Tests that go with them

| Stand-in removed | Tests to remove with it |
| --- | --- |
| `src/shell/` and the OS's stand-in pages | `tests/integration/shell/`, `tests/unit/shell/`, `tests/integration/journey/screens.test.ts` |
| `src/prototype/` and `src/app/prototype/` | `tests/integration/prototype/`, `tests/unit/prototype/`, `tests/integration/journey/seeded-prototype.test.ts` |
| The local-run helpers of `src/app-context/` | `tests/integration/app-context/composition.test.ts`, `data-folder-lock.test.ts`, `standins.test.ts`; `tests/unit/app-context/dev-settings.test.ts`, `standins-gate.test.ts` |

Two tests need one change each and then stay: `tests/integration/staff/weekly-summary.test.ts`
reads the email it checks through the stand-in outbox, and
`tests/integration/app-context/layer-rule.test.ts` lists the `shell` and `prototype` layers.

### D. Keep, for the tests only

The rest of the test suite (about 200 files) never touches the real OS, and that is by design:
no test calls a real service. It needs these, which are stand-ins by name and must stay in the
repository, unconnected to the running app:

- `src/db/pglite.ts` and `src/db/migrate.ts`: each database test builds its own in-memory
  Postgres from them (`tests/support/database.ts`).
- `supabase/standins/`: the roles, `auth.uid()` and a made-up `os` schema for that in-memory
  database. This is why the schema tests of step 2 keep passing after the views are rewritten
  only if the rewritten views still read tables the stand-in schema has. If they do not, point
  those tests at a Supabase branch instead.
- The three AI stand-ins in `src/connections/ai/` (`standin-rules.ts`, `standin-new-topics.ts`,
  `standin-unavailable.ts`): the tests run with `AI_SERVICE=standin`, so none calls Claude.
- `findRecipientInStandinOs`, which `tests/support/context.ts` imports from
  `standin-outbox.ts`: move it into `tests/support/` when that file is deleted.
- The four `test-*.csv`, for as long as the dataset tests (`tests/dataset/`) are kept.

`src/connections/ai/word-rules.ts` and `topic-keywords.ts` are not stand-ins. The tidy step's
own fallback card uses them. They stay.

### When it is done

- `npm run check` passes.
- No file under `src/` is named `standin-*` except the three AI ones, and none imports
  `@/shell` or `@/prototype`.
- `/sign-in` is the OS's own page, and `/prototype/controls` and `/prototype/emails` do not
  exist.
