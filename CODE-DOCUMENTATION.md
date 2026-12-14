# Founders Circle: code documentation

Version 1 handoff, 12 December 2026.

This file describes every folder and file of the code in `founder-network/`. The one-line
description of each file is taken from the comment at the top of that file, so the two agree.
For versions, set-up and the steps to connect the code to the Founder OS, read `HANDOFF.md`.

On screen the feature is called "Founders Circle". In the code, the database and the folder name
it is "Founder network" (schema `network`, address `/network`). They are the same thing.

## 1. What is in this folder

```
version 1 handoff/
  HANDOFF.md               versions, set-up, steps to connect to the Founder OS
  CODE-DOCUMENTATION.md    this file
  RISKS.md                 the four risks and how each is reduced
  CODE-REVIEW.md           the code review of 12 December: findings, fixes, open points
  test-founders.csv        the made-up dataset: 25 founders at 22 companies
  test-topics.csv          39 topics (the starting list of 26, 12 reference answers, "Something else")
  test-been-there.csv      40 records of what a founder has been through
  test-blockers.csv        57 blockers as typed, with the expected results
  founder-network/         the code (867 files)
    src/                   the application, with no test in it (554 files)
    supabase/              the database as SQL files, and the topic list (30 files)
    tests/                 every test: unit, integration, dataset (254 files)
    scripts/               four command-line scripts
    public/                made-up logos and photos for the directory (14 files)
    package.json and the other set-up files
```

The four CSV files sit one level above the code because the code reads them from there
(setting `DATASET_DIRECTORY`, default `..`). They fill the local database and are scored by the
dataset tests. Every person and company in them is made up.

Left out on purpose, because each is made again by a command or must not be shared:
`node_modules/` (installed by `npm ci`), `.next/` (build output), `.data/` (the local
database), `tsconfig.tsbuildinfo` and `next-env.d.ts` (generated), `.env.local`
(real keys), `.git/`, the AI service test of 26 November (its runner, its keys template and its
saved results: it chose the AI service and is not needed to integrate), and the prototype's own
working documents.

## 2. How the code is organised

### Layers

Imports only point down this list. ESLint enforces it (`eslint.config.mjs`) and a test tries to
break it (`tests/integration/app-context/layer-rule.test.ts`).

| Layer | Holds | Goes into the Founder OS? |
| --- | --- | --- |
| `src/app/` | Routes and pages only. A page loads data through a feature and shows components | The pages under `(os)/network`, `(os)/staff`, `email` and `api/jobs`. The rest are stand-ins |
| `src/shell/` | A stand-in Founder OS: menu, sign-in, monthly form | No. Deleted at integration |
| `src/prototype/` | Tools for the local run: seed, email outbox, clock and reset | No. Deleted at integration |
| `src/features/<name>/` | One folder per feature, with all of its rules, SQL, screens and wording | Yes, unchanged |
| `src/app-context/` | Who is asking, and with which dependencies | Yes, except four local-run helpers |
| `src/connections/` | Every seam to the outside: an interface and what fills it | The interfaces yes. Each `standin-*` file is replaced |
| `src/db/` | The database client | Yes, with a Postgres adapter in place of PGlite |
| `src/ui/` | Shared screen parts, with no data access and no wording | Yes |
| `src/lib/` | Small helpers that import nothing else of ours | Yes |

### Inside a feature folder

Every feature has the same files, so a reader who knows one knows them all.

| File | Holds |
| --- | --- |
| `index.ts` | The feature's public surface. Other code imports from here and nowhere else |
| `types.ts` | Domain types |
| `schemas.ts` | Zod schemas that check every input |
| `repository.ts` | The SQL, and the mapping from rows to types. No rules |
| `service.ts` | The rules: one exported function per use case. No SQL, no React |
| `actions.ts` | Server Actions: the write entry points. Each is one `action(...)` call |
| `copy.ts` | Every on-screen string of the feature |
| `components/` | React components. No database access, no rules |

A large feature turns `service.ts` into a `service/` folder with the same role.

### How one request travels

- **Reading a page.** A page in `src/app/` asks a guard in `src/app-context/page.ts` who is
  signed in, calls one service function of a feature, and renders the feature's components.
  The service calls its repository, which runs SQL as that person, so the database's row rules
  decide what comes back.
- **Saving.** A component calls a Server Action from the feature's `actions.ts`. The `action()`
  helper (`src/app-context/action.ts`) finds the signed-in person again, checks the role, checks
  the input with a Zod schema, runs one service function and returns the result. A save that
  touches several tables is one database function, so it is all or nothing.
- **A scheduled job.** A scheduler calls `POST /api/jobs/<name>` with the job secret. The route
  hands over to the `jobs` feature, which runs the job with the service role.
- **The AI step.** The `tidy` feature calls the `TidyProvider` interface in
  `src/connections/types.ts`. Claude Sonnet 5.5 fills it (`src/connections/ai/claude.ts`).

### Rules the code keeps

- The database's row rules are the access control, not the screens. Every `network` table has
  row-level security switched on.
- A blocker reaches another founder only with a sharing choice on that blocker. One shared
  without a name never carries the founder's name or company.
- The words of a reply or a call offer are read by the two founders and Volta staff only.
- An unfinished blocker is stored nowhere. Logs hold ids and counts, never text, names or emails.
- Text sent to the AI service has known names and contact details taken out first.
- Time comes from the app's clock (`ctx.clock.now()`), which is why tests can fix the date.

Each of these has a test that tries to break it, in `tests/integration/schema/` and beside the
feature it belongs to.

### Reading the comments in the code

Comments cite the documents the prototype was built from. Those documents are not in this
folder; they stay in the prototype's workspace and can be added on request.

| In a comment | Means |
| --- | --- |
| `F1` to `F15` | A feature in the "what to build" draft |
| `C1` to `C7`, `C9`, `connection C11` | A connection to the Founder OS (listed in `HANDOFF.md`) |
| `ASSUMPTIONS B10`, or a bare `B10`, `G3`, `E14` | The position taken on an open point, in the build kit's `ASSUMPTIONS.md` |
| `CONTRACTS`, `ARCHITECTURE`, `spec 02` | The build kit's contract, architecture and behaviour files |
| `Laura 20 Nov, L1` to `L6` | A change from Laura's call of 20 November |
| `docs/database.md`, `docs/connections.md` | The prototype's long reference documents for the database and the connections |
| `STAND-IN`, `PROTOTYPE ONLY` | The file stands in for the Founder OS or an outside service and is replaced or deleted at integration |

## 3. Set-up files in `founder-network/`

| File | What it is for |
| --- | --- |
| `package.json` | The project's name, the commands (`dev`, `build`, `test`, `check`, `db:reset`, `job`, `launch-topics`, `launch-companies`) and the packages it needs. Node 24 or later |
| `package-lock.json` | The exact version of every package, so `npm ci` installs the same ones everywhere |
| `tsconfig.json` | TypeScript settings: strict mode, and `@/` as a short name for `src/` |
| `next.config.ts` | Next.js settings. Switches off Next.js's development log of Server Function arguments, which would print founders' words. That stays off |
| `eslint.config.mjs` | Lint rules, including the layer rule of section 2 |
| `vitest.config.mts` | Test settings. Every test runs with the local AI stand-in, so no test calls Claude |
| `.prettierrc.json`, `.prettierignore` | Code formatting, and what it skips |
| `.env.example` | Every setting and secret the app reads, with its default and what it does. Holds no real value |
| `.gitignore`, `.gitattributes` | What git leaves out (keys, packages, build output, local data), and line endings |

## 4. The database: `supabase/`

The Founders Circle's part of the database is the schema `network`. It never reads a Founder OS
table directly: only through the views and functions of `0002_os_connections.sql`. Files are
applied once each, in name order.

### `supabase/migrations/` (goes to the Founder OS's Supabase project)

| File | What it is for |
| --- | --- |
| `0001_network_schema.sql` | The network schema. Everything the Founder network adds to the Founder OS's database lives in one schema of its own, so the OS's maintainer can see at a glance what is ours and remove it in one go: "drop schema network cascade". |
| `0002_os_connections.sql` | Connections to the Founder OS. THE ONLY FILE OF OURS THAT NAMES AN os.* OBJECT. |
| `0003_pilot_access.sql` | The pilot list and the access check. The feature is switched on for a few founders first. |
| `0004_network_settings.sql` | A founder's settings, and the directory. network_settings holds, for each person: the digest switches, how they can be reached when they help someone, and their own choice about the Founder directory. |
| `0005_topics.sql` | Topics. One shared list: one row per specific topic, with its broad topic as a column, so the broad topic always follows from the specific one. |
| `0006_blockers.sql` | Blockers, what other founders may see of them, and their logs. |
| `0007_been_there_and_asks.sql` | Who has "been there", and the asks sent to them. |
| `0008_replies_and_call_offers.sql` | Help between two founders: the reply and the call offer. |
| `0009_outcomes_and_answers.sql` | How a blocker ended, and the answers founders chose to share. |
| `0010_digests_flags_and_job_runs.sql` | What the scheduled jobs keep: digests sent, flags sent, job runs. |
| `0011_save_functions.sql` | The save functions: one database call per use case. |
| `0012_help_text_cleanup.sql` | The daily clean-up: deleting help texts 30 days after a blocker closes. Spec 08 P2 and D2, spec 07 A4.6 and D6: the words of a reply are deleted 30 days after their blocker closes; the fact that the reply happened stays. |
| `0013_topic_changes.sql` | Volta staff keep, rename or merge a topic that was added. A blocker that fits no topic adds one to the list straight away. |
| `0014_call_offer_times.sql` | A call offer's times are picked, not typed, and one is enough. |
| `0015_topic_main_list.sql` | Laura's main list: a topic a founder or the AI adds waits for Volta staff. |
| `0016_directory_profiles.sql` | The directory card: what each company chose to show, and each founder's photo. Preksha, 30 Nov 2026: pressing a company in the Founder directory opens a card with its logo, what it does, its website and its listed founders' photos, each only when it was given. |
| `0017_answer_helped_marks.sql` | "This helped" on a shared answer. |
| `0018_help_given.sql` | "Help you've given": which blockers name the caller as the founder who helped. Preksha, 30 Nov: beside "Past blockers", a founder can open the list of the replies and call offers THEY sent to other founders, each with a short outcome line. |
| `0019_optional_contact_details.sql` | Sharing an email address or a Slack member ID with an answer is the helper's choice. The product owner's change of 11 Dec: "Sharing your email and Slack while answering a blocker should not be compulsory. |
| `0020_blocker_removal_and_staff_close.sql` | Taking a blocker down, Volta staff closing one, and how long a closed blocker is kept. The product owner's decisions of 11 Dec. |
| `0021_staff_ask_requests.sql` | Volta staff name whom to ask about a blocker. The product owner's decision of 11 Dec. |
| `0022_staff_weekly_summary.sql` | The weekly summary for Volta staff: sent once a week. The product owner's decision of 11 Dec: once a week one email goes to Volta with the blockers open 30 days or more, what happened in the week, the dashboard's main numbers and the new topics waiting. |
| `0023_review_corrections.sql` | Four corrections from the code review of 12 Dec 2026: a name is tidied fully whatever white space surrounds it, the "We took out" list has a size, `asker_has_network()` answers for open blockers only, and an outcome's id is made by the database. |
| `0024_asks_outlive_their_blocker.sql` | An ask outlives its blocker, so the cap of 2 asks a month still counts it. When a blocker is deleted (taken down, or cleaned up after six months) the ask stays and only its link to the blocker is emptied. The product owner's decision of 12 Dec. |

### `supabase/standins/` (local only, never applied to a real project)

These stand in for what Supabase and the Founder OS already have.

| File | What it is for |
| --- | --- |
| `0001_supabase_platform.sql` | Local stand-in. What Supabase itself provides and the migrations rely on: the three Postgres roles every request runs as, and `auth.uid()`. |
| `0002_founder_os.sql` | Local stand-in. A made-up Founder OS (schema `os`): the people, companies, team members, monthly updates and consent list that sit on the other side of the connections. Only `0002_os_connections.sql` reads it. |
| `0003_prototype.sql` | Local stand-in. Three things only the local run needs: the email outbox, the clock offset, and what "Reset data" uses. |
| `0004_directory_profiles.sql` | Local stand-in. A made-up shape for what each company shows in the directory and each founder's photo. Only `0016_directory_profiles.sql` reads it. |

### Other

| File | What it is for |
| --- | --- |
| `starting-topics.csv` | Volta's starting topic list: 26 subtopics under their topics, and "Something else". Loaded once into a new database by `npm run launch-topics`. Laura can correct it in a spreadsheet; she has not yet confirmed it as the list to launch with. |
| `scheduled-jobs.example.sql` | An example of how the five jobs would be scheduled with Supabase Cron. Never applied, locally or anywhere else. |

## 5. Routes and pages: `src/app/`

Pages stay thin: no rule lives here. Folder names are Next.js routes (`(os)` is a group that
shares one layout and adds nothing to the address; `[blockerId]` is a value in the address).

| File | What it is for |
| --- | --- |
| `(os)/dashboard/page.tsx` | STAND-IN. `/dashboard`: a stand-in for the Founder OS dashboard, carrying the Founder network's one card. The page is the OS's own, so it opens for any signed-in person, with the off switch set or not. |
| `(os)/error.tsx` | STAND-IN. What a page inside the shell shows when rendering it failed unexpectedly. Next.js requires an error file to be a Client Component, so it imports the shell's message by path: `@/shell` itself is server-only. |
| `(os)/layout.tsx` | STAND-IN. The layout of the `(os)` route group: the stand-in Founder OS shell around every page behind sign-in. |
| `(os)/monthly-update/page.tsx` | STAND-IN. `/monthly-update`: a stand-in for the Founder OS's monthly update form, carrying the Founders Circle's blocker section. |
| `(os)/network/blockers/[blockerId]/page.tsx` | `/network/blockers/[blockerId]`: one of the founder's own company's blockers. An open blocker shows the blocker as posted, its replies and call offers (the help feature's `RepliesAndOffersPanel`), the four status buttons and "Take down". |
| `(os)/network/blockers/new/page.tsx` | `/network/blockers/new`: add a blocker during the month. The same box and the same preview cards as the monthly update, with no update around them: "Next" opens the cards on this page, "Submit" under them is the last button, and the founder then lands on the network page. |
| `(os)/network/board/[blockerId]/page.tsx` | `/network/board/[blockerId]`: someone else's shared blocker, where a founder writes the one short reply or offers a short call. |
| `(os)/network/help-given/page.tsx` | `/network/help-given`: the replies and call offers the signed-in founder sent to other founders, newest first, each with where it stands. |
| `(os)/network/network-page-request.ts` | Reads the network page's own address: which tab is open and, for Find help, what to search for. |
| `(os)/network/page.tsx` | `/network`: the Founders Circle page. Top to bottom: the title; the founder's own open blocker cards with "+ Add a blocker" and "Past blockers" (the blockers feature's `MyOpenBlockersSection`, shown whichever tab is open); the three tabs; the open tab's panel. |
| `(os)/network/past/page.tsx` | `/network/past`: the founder's company's ended blockers, for 6 months after each closed. Each entry shows only the headline and topic, the final status, when it closed, who helped (if the founder said) and the "What helped?" line. |
| `(os)/not-found.tsx` | STAND-IN. What a page inside the shell shows after `notFound()`: a blocker that was taken down, or one that is not this person's to open. |
| `(os)/settings/page.tsx` | STAND-IN. `/settings`: a stand-in for the Founder OS settings page, carrying the Founder network's section. The page is the OS's own, so it opens for any signed-in person. |
| `(os)/staff/blockers/[blockerId]/page.tsx` | `/staff/blockers/<blockerId>`: one blocker with its reply and call offer in full, for the staff role only. It sits in the `(os)` route group, so it gets the stand-in shell. |
| `(os)/staff/dashboard/page.tsx` | `/staff/dashboard`: the one read-only dashboard for Volta staff and coaches, with, for the staff role, the "New topics" and "Subtopic pile" sections and the pilot list. |
| `api/jobs/[job]/route.ts` | `POST /api/jobs/[job]`: the address a scheduler calls to run one job. `[job]` is `weekly_digest`, `reply_text_cleanup`, `flag_check`, `blocker_cleanup` or `staff_weekly_summary`. |
| `email/[action]/[token]/one-click/route.ts` | `POST /email/stop/[token]/one-click`: where a mail app's own Unsubscribe button posts. Every weekly email carries two headers, `List-Unsubscribe` with this address and `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (RFC 8058). |
| `email/[action]/[token]/page.tsx` | `/email/[action]/[token]`: the Confirm page of the weekly email's three no-login links. Outside the `(os)` group: no shell, no menu, and nobody is signed in. |
| `error.tsx` | STAND-IN. What a page OUTSIDE the shell shows when rendering it failed unexpectedly: the no-login Confirm pages (`/email/...`), `/sign-in` and the two `/prototype/...` pages. |
| `favicon.ico` | The browser tab icon. |
| `globals.css` | Design tokens, reset and base element styles for the Founders Circle prototype. The values follow the look of the earlier stand-in Founder OS: neutral greys, hairline borders, black primary buttons, small type. |
| `layout.tsx` | The root layout: the `<html>` and `<body>` of every page, the design tokens, and the browser tab's title. STAND-IN in one respect: the title says "Founder OS", which is the stand-in shell's name for the product around us. |
| `not-found.tsx` | STAND-IN. What an address that matches no page shows. It sits outside the `(os)` group, so it has no shell around it and renders its own `<main>`. |
| `page.tsx` | STAND-IN. The address `/` of the stand-in Founder OS: it has no page of its own and goes to the dashboard, which sends anybody who is not signed in on to `/sign-in`. |
| `prototype/controls/page.tsx` | PROTOTYPE ONLY. `/prototype/controls`: the clock, the five scheduled jobs run by hand, "Reset data", and who is signed in. |
| `prototype/emails/page.tsx` | PROTOTYPE ONLY. `/prototype/emails`: the outbox of the stand-in email sender. Outside the `(os)` group, so it renders its own `<main>`. |
| `sign-in/page.tsx` | STAND-IN. `/sign-in`: pick a made-up person. It stands in for the Founder OS's own sign-in and goes when that is connected. |

Unit tests: 1 file under `tests/unit/app/`, each named after the file it tests.

`src/instrumentation.ts`: Next.js's instrumentation file: what the server does with an error it caught itself. `action()` and `route()` catch and log their own failures. Its one function is merged into the Founder OS's own file at integration.

## 6. The features: `src/features/`

Ten features, 317 files. All of this goes into the Founder OS unchanged.

### `src/features/topics/`

The topic list every blocker is filed under: a broad topic and a subtopic. Holds the main list Volta keeps, and the rule for a topic a founder types that is not on it yet (it becomes the blocker's heading at once and waits for Volta staff to add it to the main list).

| File | What it is for |
| --- | --- |
| `index.ts` | The topics feature's public surface. Other features and pages import from here and from nowhere else in this folder. |
| `main-list.ts` | Laura's main list: which rows wait off it, and which of those are NEW topics and which are subtopics of the pile. |
| `repository.ts` | SQL for the topic list, and the mapping from rows to `Topic` (`network.topics`). |
| `schemas.ts` | Zod schemas for the topic list's inputs. The naming limits are the database's own (`topics_broad_name_length`, `topics_specific_name_length`, `topics_example_length`), taken from `src/lib/limits.ts`. |
| `service.ts` | The topic list's use cases: reading it. Every founder who has the network reads the same list. |
| `starting-list.ts` | The starting topic list as a file, and how it is read into rows for `network.topics`. |
| `topic-groups.ts` | The order of the topic list as a founder sees it behind "Change". Pure, with type-only imports: safe in any layer of the feature, and in a Client Component. |
| `topic-names.ts` | How topic names are tidied and compared. These mirror three database functions in `supabase/migrations/0005_topics.sql`, so the server can say "that topic already exists" or show a tidy name before a save. |
| `types.ts` | The topic list's domain types. There is one shared list: a row per SPECIFIC topic, carrying the name of the BROAD topic it sits under. |

Unit tests: 4 files under `tests/unit/features/topics/`, each named after the file it tests.

### `src/features/tidy/`

The tidy step behind the "Next" button. It takes what a founder typed, takes known names and contact details out, sends the rest to the AI service once, checks the answer and returns the preview card. If the AI service is slow or fails, the card falls back to the founder's own words. It saves nothing.

| File | What it is for |
| --- | --- |
| `answer-check.ts` | Layer 3 of the tidy step: every check on what the AI seam gave back, and the card made from an answer that passes. |
| `copy.ts` | Every string of the tidy step that can reach a screen. The tidy feature has no screen of its own: the preview card is the blockers feature's. |
| `everyday-words.ts` | Names that are also everyday words. The "mixed" rule treats a known name in one of two ways. |
| `fallback.ts` | The fallback card of the tidy step. It is what the founder sees when the AI seam was slow, was down, or gave an answer that failed a check. |
| `guardrails.ts` | The tidy step's guardrails on text: layer 1 (before anything leaves) and the text half of layer 3 (on what comes back). |
| `index.ts` | The tidy feature's public surface. Other features import from here and from nowhere else in this folder. |
| `new-topic-offer.ts` | The signed offer of a new topic. Nothing of a preview is stored, so the open page holds the tidy step's result and sends it back with the final save. |
| `repository.ts` | What the tidy step reads from the database: the names the Founder OS holds for the founder who is asking. Read-only, and through the connection's own functions (`src/connections/os/os-data.ts`): no statement here names an OS table or view. |
| `request.ts` | Layer 2 of the tidy step: the one request to the AI seam. Our code writes the whole request, so it is the same whichever provider fills the seam: the instructions, the blocker marked off as data, the topic list and the answer's JSON Schema. |
| `schemas.ts` | Zod schemas of the tidy step: its inputs, the answer it asks the AI seam for, and the signed offer of a new topic. |
| `service.ts` | The tidy step's use cases. The tidy step runs when the founder presses "Next" on the form, the button that opens the preview cards. |
| `types.ts` | The tidy step's domain types. The tidy step reads one typed blocker once, when the founder presses "Next" on the form, and gives back what the preview card shows. |

Unit tests: 5 files under `tests/unit/features/tidy/`, each named after the file it tests.

### `src/features/blockers/`

A founder's own blockers: the blocker box in the monthly update and on its own page, the preview cards, the sharing choice (with name, without name, Only Volta), the save together with the monthly update, the cap of 4 open blockers per company, the four status buttons, taking a blocker down and the Past blockers page.

| File | What it is for |
| --- | --- |
| `actions.ts` | The blockers feature's Server Actions: the preview, the two final saves, a status at any time and taking a blocker down. |
| `addresses.ts` | The addresses the blockers feature links and redirects to. Pure and without imports: safe in a Server Component, a Client Component and a Server Action alike. |
| `card-state.ts` | The preview cards as the open page holds them between "Next" and the last "Submit". Pure, with type-only imports from other features: safe in a Client Component. |
| `copy.ts` | Every on-screen string of the blockers feature. |
| `errors.ts` | The expected failures of the blockers feature, and how a refusal by the database becomes one. Every error here is safe to show as it is: a stable code, a stable reason and a plain message with no blocker text, no name and no id in it. |
| `form-state.ts` | What the open page holds BEFORE the cards: the "Anything new?" boxes and the status a founder has picked on each open blocker. |
| `index.ts` | The blockers feature's public surface. Other features and pages import from here and from nowhere else in this folder. |
| `own-blocker-lines.ts` | The small lines on a founder's own open blocker: where it stands, when it was shared, and whether its answers are folded. |
| `page-metadata.ts` | The browser-tab titles of the blockers feature's own three pages. A title is the same for everyone who opens the page: it never holds a headline or a name, because a tab's title is kept in the browser's history. |
| `repository.ts` | SQL for the blockers feature, and the mapping from rows to plain records (`network.blockers`, `network.blocker_status_log`, `network.outcomes`, `network.topics`, the three save functions of `supabase/migrations/0011_save_functions.sql`, and the three functions of `0020_blocker_removal_and_staff_close.sql`). |
| `save-payload.ts` | Turns a finished preview card and a status tap into the payloads the database's save functions take. |
| `schemas.ts` | Zod schemas for the blockers feature's inputs: one for each input type in `./types.ts`, with the same shape. |
| `slots.ts` | The arithmetic of the cap of 4 open blockers per company. |
| `standing.ts` | "Where it stands": the line under a founder's own open blocker, and who can be named as having helped on it. |
| `status-taps.ts` | Which open blockers still need a status: at the monthly update and in part 4 of the weekly email. |
| `topic-options.ts` | The two lists behind "Change" on a preview card: the TOPIC, then the SUBTOPIC under it. |
| `types.ts` | The blockers feature's domain types. A blocker belongs to a company and is posted by one of its founders. |
| `words.ts` | The closed sets of a blocker's life, as lists: the order the buttons are shown in, and the one test for "does this status close the blocker". |

**`src/features/blockers/components/`** (screens and screen parts)

| File | What it is for |
| --- | --- |
| `AddBlockerForm.tsx` | Adding a blocker during the month: the box, "Next", the cards and the last "Submit". |
| `AddBlockerPanel.tsx` | The add-a-blocker page, `/network/blockers/new`. WHERE IT GOES: this feature's own page only. |
| `BlockerQuestion.module.css` | The blocker question's own line. It reads as one of the host form's field labels, so it takes the same size and weight as a label in the UI kit's Field. |
| `BlockerQuestion.tsx` | The blocker question of the monthly form: "What is the biggest thing standing in your way?", with "Still open from before" and its status buttons, and "Anything new?". |
| `blockers-form-context.ts` | What the monthly form's wrapper (`UpdateWithBlockersForm`) hands the two parts the host places inside its own layout: the blocker question (`BlockerQuestion`) and the form's one button (`BlockersNextButton`). |
| `BlockersFormSection.tsx` | The blocker section of the monthly update, and the whole of its Submit. B1, B2: SUBMIT IS THE LAST BUTTON, AND THERE IS NO POP-UP. |
| `BlockersNextButton.tsx` | The monthly form's one button, "Next", in place of the host's own Submit. It is the form's submit button, so the browser's own checks on the host's controls run when it is pressed. |
| `BlockerStatusButtons.tsx` | The four status buttons and "Take down", as the founder's own open blocker shows them before any card is open. |
| `BlockerStatusPanel.tsx` | The status buttons and "Take down" on the founder's own open blocker. |
| `CardTopicLine.tsx` | The topic of a preview card, with "Change". |
| `CardTopicPicker.tsx` | The two lists behind "Change" on a preview card, and the boxes "Something else" opens. |
| `EditableText.module.css` | One part of a preview card that is edited in place: it reads as text until the founder taps it. |
| `EditableText.tsx` | One part of a preview card, edited in place. It reads as text until the founder taps it: there is no input box before the tap, and nothing has to be edited. |
| `FeedbackCard.tsx` | The feedback card on the blocker's own page: how it ended, and "What helped?". |
| `FoldedAnswers.tsx` | The answers on a founder's own blocker card, folded to one line. With three or four cards the top of the network page grows tall, so on all but the newest card the answers show as one line, "2 answers on this topic · Show". |
| `MyBlockerPanel.tsx` | The founder's own blocker, `/network/blockers/[blockerId]`. WHERE IT GOES: this feature's own page only. |
| `MyOpenBlockersSection.tsx` | The top of the network page: the founder's company's open blockers, the add link and the "Past blockers" button. |
| `NetworkDashboardCard.tsx` | The Founders Circle's one card on the OS dashboard. WHERE IT GOES: the dashboard, `src/app/(os)/dashboard/page.tsx` (the shell's stand-in). |
| `NewBlockerBoxes.tsx` | "Anything new?": the box a founder types a new blocker in. |
| `OpenBlockerStatusItem.tsx` | One blocker "Still open from before" on the monthly form. The blocker is not retyped: its headline and "(since Oct)", then the four status buttons, one tap each. |
| `OutcomeFields.tsx` | What the feedback card asks once a blocker has a final status. |
| `OutcomeSummary.tsx` | How a blocker ended, as its own company sees it. What spec 01 P-5 lists: the final status, when it closed, who helped (only if the founder said) and the "What helped?" line (only if one was written), with whether that line was shared with founders. |
| `OwnBlocker.module.css` | A founder's own blocker: its topic, its subtopic and who sees it are the top of the card, so they are written at the body size, bold and italic, in the main text colour, not as a small grey meta line. |
| `OwnBlockerAnswers.tsx` | The best two answers on a founder's own blocker card. Under the label "Founders who solved this said:", each "What helped?" line bulleted with "·" and in quotation marks, then "See all answers on this topic": a link that opens Find help with the card's topic already filled in. |
| `OwnBlockerCard.tsx` | One of the founder's company's open blockers, as a card at the top of the network page. Top to bottom, as the wireframe has it: "Your blocker · Broad › Specific"; who sees it, with "Open" at the right; the headline; where it stands; when it was shared. |
| `page-ids.ts` | Ids made in the open page. A new blocker and a status tap get their id in the page, before the save, so a second press of the same button sends the same id and the database skips what it already has. |
| `PastBlockersPanel.tsx` | The Past blockers page, `/network/past`. WHERE IT GOES: this feature's own page only. |
| `PreviewCardItem.tsx` | One preview card: the card a founder checks, edits and chooses an audience on before a new blocker is posted. |
| `PreviewStep.tsx` | The cards step: one preview card per new blocker, then "Back" and the last "Submit". It opens on the same page as the form that "Next" was pressed on: never a pop-up, a modal, a new window or an address of its own. |
| `send-action.ts` | How the blockers feature's Client Components send a Server Action. `action()` never throws for anything the server decided: a refusal comes back as a value. |
| `status-options.ts` | The four status buttons as a `ChoiceGroup` takes them. One list for the two places that show the buttons: an open blocker on the monthly form (`OpenBlockerStatusItem`) and the founder's own blocker page (`BlockerStatusButtons`). |
| `TakeDownWarning.tsx` | The warning "Take down" opens on the founder's own open blocker, in the page, before anything is removed. Taking a blocker down removes it from everywhere and cannot be undone, so this is the one place in the feature where a press is asked for twice. |
| `UpdateWithBlockersForm.tsx` | The monthly form with the blocker section in it: the one `<form>`, the state its parts read, the cards and the last Submit. |
| `use-blocker-cards.ts` | The state both forms share between typing a new blocker and the last Submit: the "Anything new?" boxes and the preview cards made from them. |
| `use-update-submit.ts` | What the monthly form's two buttons do: the form's ONE button, "Next", and the last "Submit" under the cards. Used by `UpdateWithBlockersForm` and by nothing else. |

**`src/features/blockers/service/`** (the rules, split by use case)

| File | What it is for |
| --- | --- |
| `for-jobs.ts` | What the jobs ask of the blockers feature: the two reads of the weekly digest, and the daily clean-up of closed blockers. |
| `index.ts` | The blockers feature's use cases. |
| `own-blockers.ts` | What a founder sees of their own company's blockers: the top of the network page, one blocker's page, the Past blockers list and the dashboard's card. |
| `preview.ts` | Before Submit: the blocker section of the monthly form, the add-a-blocker page, and "Next", which turns the typed boxes into preview cards. |
| `saves.ts` | The saves: the monthly update's one final save, posting blockers during the month, a status at any time, taking a blocker down, and Volta staff closing one. |
| `shared.ts` | The small private helpers more than one file of the blockers service needs: who has the network, checking an input against its schema, what the help feature reports by blocker, and the one cut-off for closed blockers. |
| `topics-of-save.ts` | Checking the topic of every card of one save. |

Unit tests: 10 files under `tests/unit/features/blockers/`, each named after the file it tests.

### `src/features/board/`

What a founder sees of other founders on the Founders Circle page: the "How can I help?" board, Find help (answers that closed earlier blockers, with "This helped"), and the Founder directory. Reads shared blockers only.

| File | What it is for |
| --- | --- |
| `actions.ts` | The board's Server Actions: its three writes, two on `network.been_there` and "This helped" on `network.answer_helpful_marks`. |
| `been-there-list.ts` | Turns a founder's been-there records into the list Settings shows: one entry per topic. The database keeps one record per founder, topic AND source, because a founder can have been through a topic by several routes and matching orders helpers by their strongest one. |
| `card-lines.ts` | The small lines under a board card's headline. Kept apart from the component so the one place that decides whether a name is written can be tested by itself. |
| `copy.ts` | Every on-screen string of the board feature. Wording the specs give is used verbatim, with the spec row beside it. |
| `directory-display.ts` | Small display helpers for the Founder directory's company card (Preksha, 30 Nov): the initials drawn where a logo or a photo was not given, and the bare host a website link shows. |
| `directory-entries.ts` | Turns the Founder directory's rows (one per listed founder) into one entry per company, and keeps out any detail that cannot be shown safely. |
| `directory-search.ts` | The Founder directory's search, run in the browser as the founder types (Preksha, 30 Nov: "search by company name, founder name"; 11 Dec: also by the words of what the company does, and with related words, not only the exact name). |
| `index.ts` | The board feature's public surface. Other features and pages import from here and from nowhere else in this folder. |
| `network-addresses.ts` | The addresses the board feature links to. Pure, with a type-only import: safe in a Server Component, a Client Component and a Server Action alike. |
| `page-metadata.ts` | The browser-tab titles of the network page. Each page file exports one of these as its `metadata`, so the wording stays in `copy.ts` and a page holds none. |
| `repository.ts` | SQL for the board, and the mapping from rows to the board's types. |
| `schemas.ts` | Zod schemas for the board's inputs: one for each input type in `types.ts`, with the same shape. |
| `service.ts` | The board's use cases. |
| `shared-day.ts` | "How long ago was this shared", for a board card. What another founder may know of when a blocker was shared is a DAY, never an instant. |
| `this-helped.ts` | What the "This helped" button on an answer in Find help shows while a press is being saved, and once it is. The button changes at once, before the save comes back, and goes back if the save fails (`useOptimistic`). |
| `topic-search.ts` | Searching in the browser, as the founder types: Find help's answers and the "How can I help?" board (Preksha, 30 Nov: the search took too long and did not show its results right; the board gets a search by topic and subtopic). |
| `types.ts` | The board's domain types. The board is what a founder sees of OTHER founders: their shared blockers ("How can I help?"), the "What helped?" lines they chose to share ("Find help"), and the founders who are listed with their consent ("Founder directory"). |

**`src/features/board/components/`** (screens and screen parts)

| File | What it is for |
| --- | --- |
| `BeenThroughThisButton.tsx` | "I've been through this" on one board card. A Client Component because it shows that the tap is being saved and, when it fails, why. |
| `BoardCardGroup.tsx` | One labelled group of board cards: "You've been there", or "Newest first". The cards arrive already ordered and are rendered in that order. |
| `BoardCardItem.tsx` | One other founder's shared blocker, as a card on "How can I help?". |
| `Directory.module.css` | The Founder directory (Preksha, 30 Nov): one row per company that opens its card in place, and the logos, photos and initials marks inside them. |
| `DirectoryAvatar.tsx` | A listed founder's photo on the Founder directory's company card, or, when they gave none, a neutral circle with their initials (Preksha, 30 Nov: the company card). |
| `DirectoryCompanyCard.tsx` | The card a company opens in the Founder directory. |
| `DirectoryCompanyItem.tsx` | One company in the Founder directory: its logo (or initials), its name and its listed founders' names, as one button that opens the company's card in place under it (Preksha, 30 Nov). |
| `DirectoryList.tsx` | The Founder directory's search and its companies, filtered in the browser as the founder types (Preksha, 30 Nov: "search by company name, founder name"; the company card; 11 Dec: also by what the company does, with related words). |
| `DirectoryLogo.tsx` | A company's logo in the Founder directory, or, when the company gave none, a neutral square with its initials (Preksha, 30 Nov: the company card). |
| `FindHelpPanel.tsx` | The "Find help" tab of the network page: a search over the "What helped?" lines founders chose to share, with a Topic and a Subtopic filter. |
| `FindHelpSearch.tsx` | Find help's search and its answers, filtered in the browser as the founder types. Until 30 Nov every search loaded the whole network page again from the server, and the form was rebuilt when the answers came back, so a search felt slow and words typed meanwhile were lost; it also matched whole words of the answer only. |
| `FounderDirectoryPanel.tsx` | The "Founder directory" tab of the network page: the companies whose founders are listed with their consent, each with a card that opens in place. |
| `HelpBoardPanel.tsx` | The "How can I help?" tab of the network page: other founders' shared blockers, in two groups. WHERE IT GOES: `src/app/(os)/network/page.tsx`, under the tabs, when `?tab=help` (or no tab) is open. |
| `HelpBoardSearch.tsx` | The "How can I help?" board with its search. |
| `HelpfulCountLine.tsx` | How many founders found an answer helpful, as a line of text: what an answer from the founder's own company shows in place of the "This helped" button. |
| `MyBeenThereList.tsx` | The founder's own list of topics they have been through, with a way to take one off. WHERE IT GOES: inside the settings feature's `NetworkSettingsSection`, which passes the list it loaded with `listMyBeenThere(ctx)`. |
| `NetworkMenuItem.tsx` | The "Founders Circle" menu item. WHERE IT GOES: the shell's menu (`src/app/(os)/layout.tsx`), between the host's own items. |
| `NetworkPageHeader.tsx` | The top of the network page: its title and the one line under it. WHERE IT GOES: `src/app/(os)/network/page.tsx`, first on the page, above the founder's own blocker cards. |
| `NetworkTabs.tsx` | The three tabs of the network page: "How can I help?", "Find help", "Founder directory". WHERE IT GOES: `src/app/(os)/network/page.tsx`, under the founder's own blocker cards and above the open tab's panel. |
| `RemoveBeenThereButton.tsx` | The control that takes one topic off the founder's own been-there list. A Client Component because it shows that the removal is being saved and, when it fails, why. |
| `SharedAnswerItem.tsx` | One shared "What helped?" line, as a card in Find help. WHAT IT SHOWS: the line as the founder wrote it, the topic it is about ("Broad › Specific", bigger and bold: Preksha 30 Nov), how long ago it was shared, and "This helped" with the number of founders who pressed it. |
| `ThisHelpedButton.module.css` | ThisHelpedButton: the size and outline of a small secondary button, with the number of founders in a badge after the words. |
| `ThisHelpedButton.tsx` | "This helped" on one answer in Find help, with the number of founders who pressed it. |
| `TopicSearchControls.module.css` | TopicSearchControls: the search box and the Topic and Subtopic lists. |
| `TopicSearchControls.tsx` | The search box and the Topic and Subtopic lists above Find help's answers and the "How can I help?" board (Preksha, 30 Nov). |
| `use-find-help-search.ts` | What Find help's search holds and works out: the words typed, the topic and subtopic picked, the answers they leave, and the address kept in step with them. |

Unit tests: 13 files under `tests/unit/features/board/`, each named after the file it tests.

### `src/features/help/`

Helping on one blocker: "I can help", one short reply or one call offer, which contact details the helper shares, "Talk more", the outcome ("This helped", "What helped?") and the "Help you've given" page. This is the only feature that reads the words of a reply.

| File | What it is for |
| --- | --- |
| `actions.ts` | The help feature's Server Actions: its six writes a person makes by pressing a button. Each is one `action()` call (`src/app-context/action.ts`): the helper resolves the signed-in person again, checks the off switch and that they are a founder with the network, validates the argument, and only then runs the handler. |
| `addresses.ts` | The addresses the help feature links to and refreshes. These are the help feature's own copies of the words in that table. |
| `author-line.ts` | Who posted a shared blocker, as the help feature's screens write it: the helper's page and the "Help you've given" list. |
| `copy.ts` | Every on-screen string of the help feature, and the ready-written messages a founder sends from their own tool. |
| `errors.ts` | The help feature's expected failures, and how a database refusal becomes one of them. Every failure a founder can cause is an `AppError` with a stable `reason`. |
| `form-state.ts` | What the reply and call-offer forms work out in the browser before and after they call a Server Action: which contact details the helper changed, which of them this answer shares, and which field a refusal is about. |
| `hand-off.ts` | Builds the hand-off: how the asker carries on with a helper outside the OS. Two links and the same details as text. |
| `help-given-outcome.ts` | Where one reply or call offer a founder sent stands, for the "Help you've given" list. Kept apart from the service so the one rule can be tested by itself. |
| `index.ts` | The help feature's public surface. Other features and pages import from here and from nowhere else in this folder. |
| `input-rules.ts` | The rules a reply and a call offer must pass before they are saved, each with a reason of its own. Pure: no database, no clock ("today" is passed in). |
| `offered-times.ts` | The times a helper offers on a call, worked out with no clock and no database. |
| `page-metadata.ts` | The browser-tab titles of the help feature's own pages. Each page file exports one of these as its `metadata`, so the wording stays in `copy.ts` and a page holds none. |
| `schemas.ts` | Zod schemas for the help feature's inputs: one for each input type in `types.ts`, with the same shape. These check SHAPE: ids are uuids, text is text and not absurdly long, an answer is one of the four. |
| `types.ts` | The help feature's domain types. Help between two founders is built up to the first connection and no further: one short reply or one call offer inside the OS, then a hand-off to Slack, email or a call on their own tools. |

**`src/features/help/components/`** (screens and screen parts)

| File | What it is for |
| --- | --- |
| `browser-helpers.ts` | What the help feature's Client Components do in the browser besides rendering: send a Server Action, copy a message, and open a founder's own tool. |
| `CallOfferBooking.tsx` | How the asker takes a call offer up. |
| `CallOfferBookingFields.tsx` | "How to book", the first part of the call-offer form. |
| `CallOfferContentBlock.tsx` | What a call offer says, as the helper who sent it reads it again: on the helper's page under "Your call offer", and on their "Help you've given" list. |
| `CallOfferDetailsGone.tsx` | The one line shown in place of a call offer's details when there are none to show: when the clean-up deleted them, or that they are missing (an offer on record with no details although none were deleted, which should not happen). |
| `CallOfferForm.tsx` | The one call offer, "about 30 minutes". |
| `CallOfferQuestion.tsx` | "Did you and … talk?" under a call offer the asker tapped to book on. While the question is open (no answer yet, or "Not yet") it is the public `DidYouTalkPrompt`, built from the offer and the blocker's headline. |
| `ContactRow.tsx` | "How they can reach you" on the reply and call-offer forms. Filled in from the helper's own name, company and the contact details in their Settings: name, company and email. |
| `CopyableDetail.tsx` | One detail of the hand-off as plain text, under its small label, with its own "Copy". The button's three wordings (its label, and what it answers with once pressed) all come from this feature's `copy.ts`: nothing is left to the UI kit's defaults. |
| `DidYouTalkButtons.tsx` | The one question "Did you and … talk?" and its four one-tap answers. One tap saves; there is no confirm. |
| `DidYouTalkPrompt.tsx` | "Did you and … talk?" with its four one-tap answers. WHERE IT GOES: the blockers feature's `NetworkDashboardCard` renders one for each question in its view, and the help feature's own `RepliesAndOffersPanel` uses it under a call offer. |
| `HandOffPanel.tsx` | The one hand-off panel: how the asker carries on with a helper outside the OS. |
| `HelpFactList.tsx` | What a co-founder of the asker is shown about the help on a blocker: who replied or offered a call, and when. The fact, never the words, and no button: only the founder who posted the blocker reads a reply and makes the taps. |
| `HelpForms.tsx` | The two ways to help on someone else's blocker, side by side, and the form of the one that was picked. "Write a short reply" and "Offer a short call" are one choice group of two equal buttons, so the call is as easy to pick as the reply. |
| `HelpGivenItem.tsx` | One reply or call offer the signed-in founder sent, as an entry of "Help you've given". |
| `HelpGivenPanel.tsx` | The "Help you've given" page, `/network/help-given`. WHERE IT GOES: the help feature's own page only. |
| `HelpPage.tsx` | The helper's page for someone else's shared blocker, `/network/board/[blockerId]`. WHERE IT GOES: the help feature's own page, `src/app/(os)/network/board/[blockerId]/page.tsx`, which loads `getHelpPage(ctx, { blockerId })` and passes the view when the result is ok. |
| `HelpTextBlock.tsx` | A reply's text, or a call offer's optional line, as a reader who may have the words is shown it. Three states: the words, which are plain text; a line saying when they were deleted (30 days after the blocker closed); or a line saying they are missing. |
| `MonthCalendar.module.css` | The month calendar of the time picker: a caption between two arrow buttons, then a grid of seven equal columns, Monday first. |
| `MonthCalendar.tsx` | The month calendar of the time picker, for "A date". One month at a time, Monday first, with buttons for the month before and after. |
| `OfferedTimeField.module.css` | One time box of the call-offer form. It looks like the UI kit's text controls (`src/ui/Field.module.css`), but it is a button: a time is picked, not typed. |
| `OfferedTimeField.tsx` | One time box of the call-offer form, "Time 1" to "Time 3". The box is a button, not a text field. |
| `OfferedTimePicker.module.css` | The picker under a time box of the call-offer form. It sits in the page's flow, under its box, and pushes what follows down: no pop-up, no floating position. |
| `OfferedTimePicker.tsx` | The picker that opens under a time box of the call-offer form. |
| `ReceivedCallOfferItem.tsx` | One call offer as the founder who posted the blocker reads it. |
| `ReceivedReplyItem.tsx` | One reply as the founder who posted the blocker reads it. Top to bottom: the helper's name and company ("Mei Tanaka, Lumen Health"), the reply's text with its line breaks, when it was sent, then the two buttons and what "Talk more" opens (`./ReplyActions.tsx`). |
| `RepliesAndOffersPanel.tsx` | The replies and call offers a founder received on one of their open blockers. WHERE IT GOES: the founder's own blocker page, `/network/blockers/[blockerId]`, which the blockers feature owns. |
| `ReplyActions.tsx` | The two buttons under a reply the asker received, "This helped" and "Talk more", and what "Talk more" opens. |
| `ReplyForm.tsx` | The one short reply. Top to bottom: the hint, which stays above the box at all times; the box, sized for about five lines and limited to 600 characters; the line on the box itself, "Seen by the founder who asked and by Volta's team. |
| `SentCallOfferCard.tsx` | The helper's own call offer on a blocker, as they see it again after sending. It takes the place of the call-offer form: one offer per helper per blocker. |
| `SentReplyCard.tsx` | The helper's own reply on a blocker, as they see it again after sending. It takes the place of the reply form: one reply per helper per blocker. |
| `SharedBlockerCard.tsx` | Someone else's shared blocker, as the helper reads it before replying. Top to bottom: the headline; the wording as it was shared; the "Would help" line when the blocker has one; the topic and who posted it; and, once the asker tapped "Talk more" or tapped to book on this helper's reply or offer, "Asked by: …". |
| `SlackHandOffButton.tsx` | "Message on Slack" in the hand-off panel. A Slack link cannot carry the message, so one tap does two things, in this order: it copies the ready-written message, then opens the direct message with the helper. |
| `TimeSpanSelects.tsx` | "From" and "To" in the time picker: the span of an offered time. Both lists hold the half hours from 7:00 am to 9:00 pm, on a 12-hour clock. |
| `use-help-send.ts` | How the reply form and the call-offer form send: the one piece of machinery `ReplyForm` and `CallOfferForm` share. |
| `WeekdayButtons.tsx` | The seven day buttons of the time picker, for "A day of the week", Monday to Sunday. The picked day is marked `aria-pressed` and carries a check mark, so the state is not colour alone. |

**`src/features/help/service/`** (the rules, split by use case)

| File | What it is for |
| --- | --- |
| `asker-side.ts` | The asker's side of help: the replies and call offers on one of the viewer's company's blockers, the asker's taps, and "Did you and … talk?". |
| `facts.ts` | What the help feature gives other features, the weekly email and the jobs: facts, counts and one answer, never a word of a reply. |
| `help-given.ts` | The helper's own list: every reply and call offer the signed-in founder sent to other founders, newest first, with where each stands. |
| `helper-side.ts` | The helper's side of help: the page for someone else's shared blocker, the one short reply and the one call offer. |
| `index.ts` | The help feature's use cases, one exported function per use case. |
| `shared.ts` | What the help feature's use cases share: who may use them, how a stored text becomes what a reader is shown, how names are read, and how a database refusal becomes a `Result`. |
| `staff-side.ts` | Volta staff's side of help: the replies and call offers on one blocker, with their words, for the blocker's page of the staff dashboard. |

**`src/features/help/repository/`** (the SQL, split by who reads or writes)

| File | What it is for |
| --- | --- |
| `asker-side.ts` | SQL for the asker's side of help: the viewer's own company's blocker, the replies and call offers on it with their words (for the founder who posted it) or as facts only, how to reach a helper, and the asker's three taps. |
| `did-you-talk.ts` | SQL for "Did you and … talk?": the questions waiting for one asker, the call offer an answer is about, and saving the answer. |
| `digest-facts.ts` | SQL for what the weekly email and the daily clean-up need from the help feature: help received and thank-yous since an instant, the "Did you and … talk?" questions that are due, the askers who became known to a helper, the count of emails a question went out in, and the database's own clean-up of expired words. |
| `helper-side.ts` | SQL for the helper's side of help: the shared blocker a helper opens, their own reply and call offer on it, their own list of everything they sent, who asked once the database says they may know, and the inserts of a reply and of a call offer. |
| `index.ts` | SQL for the help feature, and the mapping from rows to what the service works with. |
| `rows.ts` | What the help feature's repository hands the service, and the row shapes and mappers that more than one of its files uses. |
| `staff-side.ts` | SQL for Volta staff's side of help: whether a blocker exists for the caller, and every reply and call offer on it with its words. |

Unit tests: 15 files under `tests/unit/features/help/`, each named after the file it tests.

### `src/features/matching/`

Who is asked about which blocker in the weekly email: founders who have been through the same subtopic or topic, one founder per blocker per week, the caps per blocker and per helper, and the founder Volta staff named for the next email.

| File | What it is for |
| --- | --- |
| `calendar.ts` | The two calendar units matching counts in. |
| `copy.ts` | Matching's wording. Matching has no screen of its own: an ask is shown in the weekly email (the digest feature) and answered there or by sending help (the help feature). |
| `index.ts` | The matching feature's public surface. Other features import from here and from nowhere else in this folder. |
| `repository.ts` | SQL for matching, and the mapping from rows to its domain types. This feature is the only writer of `network.asks`. |
| `rule.ts` | THE MATCHING RULE. Which founder is asked about which shared blocker in one weekly run, worked out from plain data. |
| `schemas.ts` | Zod schemas for matching's inputs, one per input type of `types.ts`, with the same shape. Every value that reaches SQL as a uuid is checked here first, so a made-up id is "no such ask" and never a database error. |
| `service.ts` | Matching's use cases. The rule itself is `planAsksForWeek` in `./rule.ts`, a pure function. |
| `staff-picks.ts` | Volta staff name whom to ask about a blocker: the staff side of matching's use cases. A second service file of this feature, beside `./service.ts`: that one holds the weekly run and a helper's answer, this one what a member of Volta staff does from a blocker's own page. |
| `types.ts` | Matching's domain types. Matching decides, once a week, which founders are asked about which shared blocker. |

Unit tests: 3 files under `tests/unit/features/matching/`, each named after the file it tests.

### `src/features/digest/`

The weekly email: what goes in it for each founder, sending it through the email connection once a week, and the three actions that work from the email without signing in (each opens a Confirm page).

| File | What it is for |
| --- | --- |
| `actions.ts` | The digest feature's Server Action: what the "Confirm" button of a no-login Confirm page does. Nobody is signed in on a Confirm page. |
| `confirm-display.ts` | What a no-login Confirm page puts on screen, worked out from its view. Pure: a view in, the title, the one line and "is there a button" out, so the three states of the three links can be tested without rendering anything. |
| `confirm-form.ts` | The two hidden fields of a Confirm page's form, and how the Server Action reads them back. The form is a plain `<form>` that works with no script, so what it sends arrives as a `FormData`. |
| `content.ts` | What one founder's weekly email says, worked out from the facts of one run. Pure: no database, no clock, no email. |
| `copy.ts` | Every string of the digest feature: the weekly email and the three no-login Confirm pages. Where a spec gives the wording it is used verbatim. |
| `digest-facts.ts` | Gathers everything one run of the weekly job knows, each fact from the feature that owns it. This file holds no SQL of its own and reads no table of another feature. |
| `email.ts` | Turns what one founder's weekly email says into the email itself: a subject, a plain-text body and the same content as HTML, plus the two one-click unsubscribe headers. |
| `index.ts` | The digest feature's public surface. Other features and pages import from here and from nowhere else in this folder. |
| `link-addresses.ts` | The paths the digest feature writes: the pages its emails link to, the Confirm page of a no-login link, and the address a mail app's own Unsubscribe button posts to. |
| `links.ts` | The addresses the weekly email links to, and the signed codes of its three no-login links. |
| `repository.ts` | SQL for `network.digests_sent`, the one table the digest feature writes. Every statement here runs as the service (`asService`): no signed-in person can read or write the table. |
| `schedule.ts` | When the weekly digest is due. Pure: no clock and no database. |
| `schemas.ts` | Zod schemas of the digest feature: what a no-login link's signed token may carry, and what the two Confirm actions accept. |
| `types.ts` | The digest feature's domain types. The digest is the one weekly email a founder gets, and the three things that can be answered from it with no login: stopping the email, "Not this time" on an ask, and "Did you and … talk?". |

**`src/features/digest/components/`** (screens and screen parts)

| File | What it is for |
| --- | --- |
| `EmailConfirmPanel.tsx` | The whole of a no-login Confirm page, `/email/[action]/[token]`: stopping the weekly email, "Not this time" on an ask, and "Did you and … talk?". |
| `EmailLinkNotAvailable.tsx` | What a no-login Confirm page shows while the Founders Circle is switched off. WHERE IT GOES: `src/app/email/[action]/[token]/page.tsx`, for "Not this time" and "Did you and … talk?" when the off switch is set. |

**`src/features/digest/service/`** (the rules, split by use case)

| File | What it is for |
| --- | --- |
| `email-links.ts` | The three no-login links of the weekly email, "Stop these emails", "Not this time" and "Did you and … talk?": loading a Confirm page, and recording the answer when "Confirm" is pressed. |
| `index.ts` | The digest feature's use cases. |
| `shared.ts` | What both halves of the digest service need: the switches of a person who has no settings row. |
| `weekly-job.ts` | THE WEEKLY JOB: decides who is asked about what, then sends each founder at most one email about everything that applies to them. |

Unit tests: 5 files under `tests/unit/features/digest/`, each named after the file it tests.

### `src/features/settings/`

The Founders Circle section of the settings page: the weekly email switches, the contact details a helper can share (email, Slack member ID) and the directory switch.

| File | What it is for |
| --- | --- |
| `actions.ts` | The settings feature's Server Actions: the three writes a founder makes from the Founder network's section of the Settings page. |
| `addresses.ts` | Where the Founders Circle's settings are found. |
| `contact-fields.ts` | The four contact details a founder keeps in Settings, as plain data: their order on the form, their limits, and the reason token each one is refused with. |
| `contact-validation.ts` | Turns a refused contact detail into an error a founder can act on. Two things can refuse a contact detail: our own schema, before anything is saved, and the database's constraints, as the backstop. |
| `copy.ts` | Every on-screen string of the Founders Circle's section of the Settings page, and the messages its services return. |
| `digest-switches.ts` | The five switches of the weekly email as plain data: their names, the field each one sets, and what a founder with no settings row has. |
| `directory-listing.ts` | The Founder directory switch as plain data: its three saved states, and how they combine with Volta's consent list. |
| `index.ts` | The settings feature's public surface. Other features and pages import from here and from nowhere else in this folder. |
| `repository.ts` | SQL for `network.network_settings`, and the mapping from its rows to the settings types. This feature is the table's only writer. |
| `schemas.ts` | Zod schemas for the settings feature's inputs. The limits are the database's own (`network_settings_…` constraints in `supabase/migrations/0004_network_settings.sql`), so the server and the database never disagree. |
| `service.ts` | The settings feature's use cases. This feature is the ONLY writer of `network.network_settings`. |
| `types.ts` | The settings feature's domain types. One row of `network.network_settings` per person: the weekly email's switches, how a founder they helped can reach them, and their own choice about the directory. |

**`src/features/settings/components/`** (screens and screen parts)

| File | What it is for |
| --- | --- |
| `ContactDetailsForm.tsx` | The contact details form: how a founder this person helped can reach them. Four text fields and ONE Save: the email address (from the OS, changeable, never empty), the Slack member ID the founder pastes in once, with a hint on where to find it, the booking link and the video link. |
| `DigestSwitchList.tsx` | The weekly email's five switches: one for the whole email, then one for each of its four parts in the email's own order. |
| `DirectorySwitch.tsx` | The Founder directory switch. The switch starts where Volta's consent list puts it: on for a founder who said yes on the consent form, off for one who did not. |
| `NetworkSettingsSection.module.css` | The Founders Circle's section of the Settings page. The section is the target of `/settings#founder-network`, the address the weekly email's "Choose what's in this email" link opens. |
| `NetworkSettingsSection.tsx` | The Founders Circle's section of the Settings page. WHERE IT GOES: the stand-in Settings page (`src/app/(os)/settings/page.tsx`, the shell's). |
| `save-request.ts` | How the section's controls send a save from the browser, and what they remember about it. Client-safe: no `server-only` line, and nothing here but plain data and one small function. |
| `SaveStatusLine.tsx` | The one small line under a control that says its last change is saved, or why it was not. It has no directive of its own: it is rendered only by the section's Client Components. |
| `use-contact-details-form.ts` | What the contact details form holds and does: the text of its four boxes, its ONE Save, and what the last Save came back with. |

Unit tests: 6 files under `tests/unit/features/settings/`, each named after the file it tests.

### `src/features/staff/`

What Volta staff and coaches see and do: the staff dashboard with its numbers, filter and searches, a blocker's own page with the reply in full (staff only), closing or taking down a blocker, naming whom to ask next, new topics and the subtopic pile, the pilot list, the daily flag check and the weekly summary email.

| File | What it is for |
| --- | --- |
| `actions.ts` | The staff feature's Server Actions: a change to the pilot list; adding a waiting topic to the main list, renaming it and merging it; and, on a blocker's own page, closing the blocker and taking it down, and naming a founder to ask about it or clearing that name. |
| `ask-next.ts` | Puts the "Who to ask next" part of a blocker's page together. Pure: ids and names in, the view out, with no database and no clock. |
| `blocker-categories.ts` | The categories the staff dashboard counts blockers by, and shows them by. |
| `blocker-search.ts` | The search above the staff dashboard's table of blockers, run in the browser as a member of staff or a coach picks and types. |
| `copy.ts` | Every string of Volta's side: the dashboard at `/staff/dashboard` with its "New topics" and "Subtopic pile" sections and pilot list, a blocker's page at `/staff/blockers/<blockerId>`, the flag email, and the messages the staff services return. |
| `dashboard-numbers.ts` | The numbers the dashboard shows beside the contract's totals, worked out from the rows of the same view. Pure: the `StaffDashboardView` in, numbers out, with no database and no clock. |
| `dashboard-view.ts` | Puts the dashboard together from what the database holds. Pure: plain facts and names in, the `StaffDashboardView` out, with no database and no clock. |
| `days.ts` | Counting whole days between two instants: "days open" on the dashboard and in the flag email. |
| `deleted-words.ts` | The line a blocker's own page shows in place of words the 30-day clean-up removed. |
| `flag-email.ts` | The flag email: what Volta staff are told, as a subject, a plain-text body and the same content as HTML. Pure: plain facts in, three strings out. |
| `founder-order.ts` | The one order the staff pages list founders in: by company name, then by name. Pure. |
| `help-taps.ts` | What the asker tapped after a reply or a call offer, as the short labels Volta's pages show beside it. |
| `index.ts` | The staff feature's public surface. Other features and pages import from here and from nowhere else in this folder. |
| `launch-companies.ts` | The launch companies: the ten companies Founders Circle is switched on for first. |
| `page-metadata.ts` | The browser-tab titles of the staff feature's own two pages. A title is the same for everyone who opens the page: it never holds a headline or a name, because a tab's title is kept in the browser's history. |
| `pilot-list.ts` | The pilot list as the dashboard shows it: who is on it, in which order, and which founders the dashboard already names who are not. |
| `pilot-offers.ts` | Which founders the pilot list's editor offers to put on the list. Pure, and free of anything server-only: the editor is a Client Component and imports this file. |
| `pilot-search.ts` | The search above the pilot list, run in the browser as a member of staff types. One box narrows both lists of the section, the founders on the pilot list and the founders named on the page who are off it, by the founder's name or their company. |
| `repository.ts` | SQL for Volta's side: the dashboard's facts, one blocker's facts, the review of the topics that wait off the main list, what the flag check has to tell staff, and the pilot list. |
| `schemas.ts` | Zod schemas for the staff feature's inputs. One schema per input type of `./types.ts`, with the same shape. |
| `staff-addresses.ts` | The two addresses of Volta's side, as CONTRACTS section 4 gives them. |
| `staff-email.ts` | What the two emails to Volta staff share: the daily flag email and the weekly summary. Pure: plain facts in, strings out. |
| `stored-day.ts` | Writing out a stored day, such as the day a topic joined the list. |
| `topics-review.ts` | Puts the dashboard's two topic sections together from what the database holds: "New topics" and "Subtopic pile", each row with the blocker it came from, and the changes already made under them. |
| `types.ts` | The staff feature's domain types. |
| `weekly-summary-email.ts` | The weekly summary for Volta: one email a week, as a subject, a plain-text body and the same content as HTML. Pure: plain facts in, three strings out. |
| `weekly-summary-numbers.ts` | What the weekly summary for Volta says about blockers as they stand now, worked out from the dashboard's own rows. |

**`src/features/staff/components/`** (screens and screen parts)

| File | What it is for |
| --- | --- |
| `AddedTopicCard.tsx` | One topic or subtopic waiting off the main list, in the dashboard's "New topics" or "Subtopic pile" section: its name, the day it was added, how many blockers use it, the blocker it came from, and its three actions: "Add to the list", rename, and merge into a subtopic of the main list. |
| `HelpTapBadges.tsx` | The asker's taps on one reply or call offer, as a row of small badges. |
| `ListTopicButton.tsx` | "Add to the list" for one waiting topic or subtopic, in the dashboard's "New topics" and "Subtopic pile" sections. |
| `MergeTopicForm.tsx` | The merge form of one waiting topic or subtopic, in the dashboard's "New topics" or "Subtopic pile" section: the subtopic of the main list to merge it into and "Merge". |
| `NewTopicsSection.tsx` | The "New topics" section of `/staff/dashboard`, for the staff role only: every waiting row whose topic is not a topic of Laura's main list, oldest first, each with the blocker it came from and its three actions: "Add to the list", rename, merge. |
| `PilotFounderList.tsx` | One of the pilot section's two lists: founders, each with the one button that changes whether the network is on for them. |
| `PilotFounderRow.tsx` | One founder in the pilot list's editor: their name, a small line under it, and the one button that changes whether the network is on for them. |
| `PilotListEditor.tsx` | The two lists of the dashboard's pilot section, their buttons and the search above them: "Remove" beside a founder who is on the pilot list, "Put on the list" beside one who is not. |
| `PilotListSection.tsx` | The pilot list on the staff dashboard: who the Founders Circle is switched on for. |
| `RenameTopicForm.tsx` | The rename form of one waiting topic or subtopic, in the dashboard's "New topics" or "Subtopic pile" section: both of its names and "Rename". |
| `save-message.ts` | The one line a control of the "New topics" and "Subtopic pile" sections shows after a save: that it worked, or why it did not. |
| `send-staff-action.ts` | How the staff controls on a blocker's own page send a Server Action. `action()` never throws for anything the server decided: a refusal comes back as a value. |
| `StaffAddedTopics.tsx` | The topics and subtopics waiting off Laura's main list, as a coach's dashboard lists them. |
| `StaffAskNext.tsx` | "Who to ask next" on a blocker's own page, for the staff role only: the founder Volta staff named to be asked about this blocker in the next weekly email, why the last weekly run could not ask them if it could not, and the list to name a founder from. |
| `StaffAskNextForm.tsx` | The controls of "Who to ask next" on a blocker's own page: the list of founders with "Ask in the next weekly email", and "Clear" for the name that is waiting. |
| `StaffBlockerControlButtons.tsx` | The two staff controls at the foot of a blocker's own page as they stand before either is pressed: the three final statuses under "Mark as closed", while the blocker is open, and "Take down". |
| `StaffBlockerControls.tsx` | "Mark as closed" and "Take down" at the foot of a blocker's own page, for the staff role only. |
| `StaffBlockerDetail.tsx` | The whole of `/staff/blockers/<blockerId>`: one blocker as Volta staff read it, with each reply's words and each call offer's details. |
| `StaffBlockerFacts.tsx` | The facts of one blocker at the top of its own page: who posted it, the topic, who sees it, the status, how long it has been open, how many founders were asked and how it ended. |
| `StaffBlockersSearch.tsx` | The staff dashboard's table of blockers with the search above it, narrowed in the browser as a member of staff or a coach picks and types. |
| `StaffBlockersSection.tsx` | The "Every blocker" section of the staff dashboard: its heading, and under it the table of blockers with its search. |
| `StaffBlockersTable.tsx` | The table of blockers on the staff dashboard. |
| `StaffCallOfferList.tsx` | Every call offer on one blocker with what it says, on the blocker's own page. STAFF ONLY: the page gives this view to the staff role and to nobody else. |
| `StaffDashboard.tsx` | The whole of `/staff/dashboard`: the one read-only dashboard for Volta staff and coaches, with, for the staff role only, the "New topics" and "Subtopic pile" sections and the record of changes to topics and the pilot list under it. |
| `StaffHelpList.tsx` | The "Replies and call offers" cell of one dashboard row: who helped, when, and the taps that followed. Privacy rule 4: reply and call-offer words are readable by the two founders and Volta staff only. |
| `StaffHelpWords.tsx` | The words of one reply, or the optional line of one call offer, as Volta staff read them on a blocker's own page. |
| `StaffNamedFounderLines.tsx` | The lines about the founder Volta staff named for a blocker, under "Who to ask next". |
| `StaffOutcomeCell.tsx` | The "How it ended" cell of one dashboard row: when the blocker closed, who the asker named as having helped, and the optional "What helped?" line. |
| `StaffReplyList.tsx` | Every reply on one blocker with its words, on the blocker's own page. STAFF ONLY: the page gives this view to the staff role and to nobody else. |
| `StaffTileRow.tsx` | One labelled row of tiles among the numbers at the top of the staff dashboard: a small heading and the tiles under it, side by side. |
| `StaffTotalsSection.tsx` | The numbers at the top of the staff dashboard. Four rows of tiles: what is open, how closed blockers ended, the help between founders, and how long it took. |
| `StaffWarningCard.tsx` | The warning Volta staff see in the page before a blocker is closed or taken down. Neither can be undone, so these are the two places on Volta's side where a press is asked for twice. |
| `SubtopicPileSection.tsx` | The "Subtopic pile" section of `/staff/dashboard`, for the staff role only: the subtopics founders typed, or kept from the AI step, under a topic of Laura's main list, grouped under that topic, each with the blocker it came from and its three actions: "Add to the list", rename, merge. |
| `TopicChangesList.tsx` | The changes already made to topics, under the dashboard's "New topics" and "Subtopic pile" sections: what was added to the main list, renamed or merged, who did it and when. |
| `use-ask-next-form.ts` | What the controls of "Who to ask next" hold and do: the founder picked in the list, whether a save or a clear is running, the one line shown once it came back, and the two requests themselves, "Ask in the next weekly email" and "Clear". |
| `use-blocker-controls.ts` | What the staff controls at the foot of a blocker's own page hold and do: which warning is open, whether a request is running, why the last one failed, and the two requests themselves, "Close blocker" and "Take down". |

**`src/features/staff/service/`** (the rules, split by use case)

| File | What it is for |
| --- | --- |
| `added-topics.ts` | Topics and subtopics that wait off Laura's main list: add to the list, rename or merge, for the staff role only. |
| `ask-requests.ts` | "Who to ask next" on a blocker's own page: Volta staff name one founder to ask about the blocker in the next weekly email. |
| `blocker-controls.ts` | The two things Volta staff can do to a blocker from its own page: take it down, and mark an open one as closed. |
| `dashboard.ts` | The one read-only dashboard for Volta staff and coaches: `/staff/dashboard`. Privacy rule 4: the dashboard is built from facts. |
| `flag-check.ts` | The daily flag check: one email to each member of Volta staff about what needs them. This feature is the ONLY writer of `network.flags_sent`. |
| `index.ts` | The staff feature's use cases. |
| `pilot-list.ts` | The pilot list: which founders the network is switched on for. This feature is the ONLY writer of `network.pilot_list`. |
| `shared.ts` | What the staff feature's use cases share: the names of people and companies with their fallbacks, and how a refusal by the database's row rules is recognised. |
| `staff-blocker.ts` | A blocker's own page, for the staff role only: `/staff/blockers/<blockerId>`. Privacy rule 4: the words come from the help feature's ONE function for the staff role (`help.getHelpInFullForStaff`), which checks the role and reads as the person, so the row rules refuse a coach in the database as well. |
| `waiting-topics.ts` | The new topics that wait for Volta staff, as the two emails to staff list them: the daily flag email and the weekly summary. |
| `weekly-summary.ts` | The weekly summary for Volta: once a week, ONE email with what needs attention, what happened in the last 7 days, the dashboard's main numbers, the new topics waiting, and a link to the staff dashboard. |

Unit tests: 21 files under `tests/unit/features/staff/`, each named after the file it tests.

### `src/features/jobs/`

The five scheduled jobs (weekly email, reply text clean-up, flag check, closed blocker clean-up, weekly staff summary): one entry point that runs a job by name and records each run.

| File | What it is for |
| --- | --- |
| `copy.ts` | Every string the jobs feature hands to a caller. The feature has no screen. |
| `index.ts` | The jobs feature's public surface. Other features and pages import from here and from nowhere else in this folder. |
| `repository.ts` | SQL for `network.job_runs`, and the mapping from its rows to `JobRun`. This feature is the only writer of the table. |
| `schemas.ts` | Zod schemas for the jobs feature's inputs. One schema per input type of `./types.ts`, with the same shape. |
| `service.ts` | The jobs feature's use cases. THE REGISTRY: which function a job runs. |
| `types.ts` | The jobs feature's domain types. Five jobs run on a timetable: the weekly digest (which also does the matching), the daily clean-up of reply text, the daily flag check, and since 11 Dec the daily clean-up of closed blockers and the weekly summary for Volta staff. |

## 7. The supporting layers

### `src/app-context/`

Puts the app together and answers, for every request, who is asking and with which dependencies. Services get everything through the context object built here, which is what makes them testable.

| File | What it is for |
| --- | --- |
| `access.ts` | The one access check behind every page guard and every Server Action. "Hiding a menu is not security: the routes AND the row rules must refuse too". |
| `action.ts` | The `action()` helper: how every Server Action of the app is built. A Server Action is a public endpoint. |
| `adjustable-clock.ts` | PROTOTYPE ONLY: a clock that can be moved forward. The weekly digest, the cap of two asks a month and the 30-day rules cannot be shown in one sitting on the real clock. |
| `command-line.ts` | What a command-line script calls FIRST, before it imports anything else of the app. A script is run by `tsx` in plain Node, not by Next.js, and three things Next.js does for the app are missing there. |
| `current-person.ts` | Resolves who a request is made by. Two steps, always in this order: 1. the session connection says whose request it is (an id, or nobody); 2. that person is read from the database AS that person, through `network.current_person`. |
| `database.ts` | How a service opens database work: as the person asking, or as the service itself. Both run `work` in ONE transaction and are thin wrappers over `runAs` (`src/db/actor.ts`), which sets the Postgres role and the sign-in claims exactly as Supabase does for a request. |
| `dev-secrets.ts` | Development secrets: made once, kept on this machine, never used in production. A fresh clone has no `.env`. |
| `dev-settings.ts` | Development settings: values for settings that have no honest default, used outside production only. |
| `index.ts` | The composition root: the one place where the app is put together. `getAppContext()` reads the configuration, opens the database, and wires every stand-in. |
| `page.ts` | What a page (a Server Component) calls to find out who is asking and whether they may be here. |
| `return-to.ts` | Where to send a person after they sign in. A link from the weekly email that needs sign-in goes to `/sign-in?returnTo=<path>`, and after sign-in the founder lands on the page the link named. |
| `route.ts` | The `route()` helper: how every route handler of the app answers. The app has two route handlers, both for callers that are not a person pressing a button: the address a scheduler calls to run a job and the address a mail app's own Unsubscribe button posts to. |
| `standins-gate.ts` | Whether the stand-in pages may be used: the "pick a person" sign-in and the two local tools under `/prototype/`. PROTOTYPE ONLY, like `./dev-secrets.ts` beside it: it goes with the stand-ins at integration. |
| `types.ts` | The context every service function receives. Dependencies arrive through this object and never through a module-level singleton imported deep in the tree. |
| `unexpected-failure.ts` | What `action()`, `route()` and a page that fails to render do with a failure nobody expected: a bug, or the database down. |

Unit tests: 5 files under `tests/unit/app-context/`, each named after the file it tests.

### `src/connections/`

Every seam to the outside. `types.ts` holds the interfaces the features depend on; the sub-folders hold what fills each one. A file named `standin-*` is replaced at integration; `ai/claude.ts` is the real AI adapter and stays.

| File | What it is for |
| --- | --- |
| `index.ts` | Builds what fills every outside seam. This is where the prototype says "there is no real Founder OS or email sender here". |
| `types.ts` | The ports: every seam between the Founders Circle and something outside it. A feature depends on these interfaces and nothing else in this folder. |

**`src/connections/ai/`** (the AI service behind the tidy step)

| File | What it is for |
| --- | --- |
| `claude.ts` | The AI service behind the tidy step: Claude Sonnet 5.5, on Claude's own API. Chosen by Preksha on 27 Nov 2026 from the AI service test of 26 Nov: 19 of the 24 marks a script can count, no fallback card, the slowest card 3.6 s, about US$0.013 a blocker. |
| `index.ts` | What fills the AI seam. `src/connections/index.ts` calls `createTidyProvider(config)` and nothing else from this folder, so the wiring of the AI seam is changed here by whoever owns this folder. |
| `request-text.ts` | The words the AI service is sent for one blocker, besides the instructions. The tidy step builds the request (`src/features/tidy/request.ts`): the instructions, the blocker already marked off as data, the topic list and the answer's JSON Schema. |
| `standin-new-topics.ts` | STAND-IN ONLY. The short, made-up list of new topics the rule-based stand-in can suggest. A real AI service names a new topic itself, one step broader than the blocker that prompts it. |
| `standin-rules.ts` | STAND-IN for the AI service behind the tidy step: local, rule-based, no network call. |
| `standin-unavailable.ts` | STAND-IN for an AI service that is down. It answers every request with "unavailable", so the tidy step's fallback can be shown on purpose in the running prototype. |
| `topic-keywords.ts` | The trigger words of the 26 starting topics. |
| `word-rules.ts` | The word rules of the tidy step. NOT a stand-in: this file stays when the stand-ins are removed. |

**`src/connections/email/`** (the email sender)

| File | What it is for |
| --- | --- |
| `standin-outbox.ts` | STAND-IN for the Founder OS's email sender. |

**`src/connections/os/`** (the signed-in person, and the one reader of the connection views)

| File | What it is for |
| --- | --- |
| `os-data.ts` | Every read of Founder OS data, in one file. |
| `standin-session.ts` | STAND-IN for the Founder OS's sign-in. The prototype has no accounts and no passwords: a person is picked from a list on `/sign-in`, and this file remembers the pick in a signed cookie. |

Unit tests: 3 files under `tests/unit/connections/`, each named after the file it tests.

### `src/db/`

The database client. Features see the `Database` interface in `types.ts`. Locally it is filled by PGlite (Postgres running inside the Node process); at integration a Postgres adapter for the Founder OS's Supabase project takes its place.

| File | What it is for |
| --- | --- |
| `actor.ts` | Who a piece of database work runs as. Supabase runs every request as a Postgres role and puts the signed-in person's id where `auth.uid()` can read it; row-level security policies do the rest. |
| `data-folder-lock.ts` | One process at a time on the local database folder. |
| `index.ts` | Opens the app's database. In the prototype that is Postgres running in-process (PGlite), kept on disk under `<dataDirectory>/pgdata`, with every SQL file of `supabase/` applied before it is handed out. |
| `migrate.ts` | Applies the SQL files in `supabase/` to a database, once each, in file-name order. |
| `pglite.ts` | The prototype's database: Postgres running in-process through PGlite. This machine has no Docker, so a local Supabase stack is not available. |
| `types.ts` | The database port. Repositories are written against `SqlExecutor`, so the same code runs on the in-process Postgres used by the prototype (PGlite) and on a Supabase project's Postgres. |

### `src/lib/`

Small helpers used everywhere. They import nothing else of ours, and nothing from Next.js or React.

| File | What it is for |
| --- | --- |
| `action-result.ts` | What a Server Action hands back to the page that called it. A Server Action's return value crosses to the browser, so it has to be plain data. |
| `clock.ts` | The clock port. Every business date (the week an ask belongs to, when a blocker closed, when reply text is due for deletion) is read from a `Clock`, never from `new Date()` or SQL `now()`. |
| `config.ts` | The app's configuration: read once from the environment and checked before anything starts. |
| `csv.ts` | Reads a CSV file's text into rows. One reader for everything that uses the dataset: the prototype's seed (`src/prototype`) and the dataset tests (`tests/dataset/`). |
| `dataset.ts` | Reads one file of the made-up dataset. The files are read in place, from the folder in `config.datasetDirectory`. |
| `errors.ts` | Application errors: the expected failures a founder or staff member can run into. `code` is a small closed set that maps one-to-one to an HTTP status (`HTTP_STATUS_BY_ERROR_CODE` below, applied by `route()` in `src/app-context/route.ts`). |
| `format.ts` | Small display helpers: dates, months, "how long ago", plurals and first names. |
| `headline.ts` | How a blocker's headline is cut from its text. A headline is what the help board and the weekly email show of a blocker. |
| `limits.ts` | Every length limit and cap of the Founders Circle, in one place. The drafts state the caps but no length limits, so the limits are the positions taken in `phase2-build-kit/ASSUMPTIONS.md`. |
| `logger.ts` | Structured logging. One JSON object per line, so the host's log viewer can filter by event. |
| `result.ts` | Result type for expected failures. Services return a `Result` for anything a person can cause (a fifth blocker, a blocker that is already locked, a page they may not open). |
| `signed-token.ts` | Signed codes that carry their own meaning and expiry. Used for the three no-login links of the weekly email and for the stand-in sign-in cookie. |
| `word-search.ts` | How every search of the app compares what is typed with what an item says: Find help, the "How can I help?" board, the Founder directory and the staff dashboard. Any typed word matches, related forms included ("pricing" finds "price"), fullest matches first. |

Unit tests: 9 files under `tests/unit/lib/`, each named after the file it tests.

### `src/ui/`

Shared screen parts (buttons, cards, fields, lists). They hold no data access and no wording of their own: text arrives from a feature's `copy.ts`. `README.md` in this folder shows each part and how to use it.

| File | What it is for |
| --- | --- |
| `BackLink.module.css` | BackLink: 13px, muted, no underline until hovered. |
| `BackLink.tsx` | The small "back to where you came from" link above a page title, as on a blocker's own page or the past-blockers list. |
| `Badge.module.css` | Badge: the Founder OS's 20px pill in 11px semibold. |
| `Badge.tsx` | A small pill for a state or a count: how a past blocker ended, "new", a number beside a title. The tone adds colour, but the words inside carry the meaning: never rely on the tone alone. |
| `button-style.ts` | The looks a button can take, shared by `Button` (a real `<button>`) and `LinkButton` (a link drawn as a button), so the two cannot drift apart. |
| `Button.module.css` | Button and LinkButton. Heights are the Founder OS's on a mouse-driven screen and at least 44px on touch (see --target-min in globals.css). |
| `Button.tsx` | The button every screen uses for an action. Renders a real `<button>`. |
| `Card.module.css` | Card: white with a hairline and a soft shadow. Padding tightens on a narrow screen. |
| `Card.tsx` | The bordered container most content sits in. Three looks from the stand-in Founder OS: the padded section card, the tighter list-item card (a blocker, an answer, a directory entry), and the quiet grey panel the founder's own blockers sit in. |
| `ChoiceGroup.module.css` | ChoiceGroup: the Founder OS's choice card. Options share the width equally; the selected one gets a black border, a second 1px ring, a grey fill and a filled dot. |
| `ChoiceGroup.tsx` | A set of equal-width buttons of which one can be selected, and none is selected to start with. Used for the three "who sees this" buttons on the preview card, the four status buttons on a blocker, the reply-or-call choice, and the share-or-keep choice on a "What helped?" line. |
| `class-names.ts` | Joins CSS Module class names. Shared by every component in `src/ui`. |
| `ConfirmLayout.module.css` | ConfirmLayout: one white panel in the middle of an otherwise empty page. |
| `ConfirmLayout.tsx` | The bare, centred page behind the three no-login email actions: stopping the email, "Not this time", and "Did you and … talk?". |
| `CopyableText.module.css` | CopyableText: a quiet box holding the text, the button under it. |
| `CopyableText.tsx` | A piece of text shown in a box with a Copy button under it. Used for the ready-made message a founder pastes into their own tool after picking a call time. |
| `CopyButton.module.css` | CopyButton: the button, then its result message on the same line when there is room. |
| `CopyButton.tsx` | A button that copies a piece of text to the clipboard and says so. Used where the OS hands over to the founders' own tools. |
| `DefinitionList.module.css` | DefinitionList: rows separated by hairlines. The name column is a fixed share on a wide screen and sits above the value on a narrow one. |
| `DefinitionList.tsx` | Rows of "name: value", such as "How they can reach you" and "How to book" on the help screens, or the facts about one blocker on the staff dashboard. |
| `Divider.module.css` | Divider: one hairline, full width. |
| `Divider.tsx` | A hairline between two parts of a card or a page, such as the line between a preview card's wording and its "who sees this" choice. |
| `EmptyState.module.css` | EmptyState: the Founder OS's dashed, centred box. |
| `EmptyState.tsx` | What a list shows when it has nothing in it: no blockers to help with, no answers found, no past blockers yet. |
| `field-ids.ts` | The ids that tie a form control to its hint and its error message. `Field` renders the hint and the error with these ids; the control lists them in `aria-describedby`, so a screen reader reads both when the control takes focus. |
| `Field.module.css` | Field, and the shared look of the three text controls (TextInput, TextArea, Select), which use the `.control` class below. |
| `Field.tsx` | The frame around one form control: its label, an always-visible hint, and its error. `TextInput`, `TextArea` and `Select` already include it. |
| `Icon.module.css` | Icon: never shrinks inside a flex row, and sits on the text line. |
| `Icon.tsx` | The small set of line icons the shared components use. Drawn the way the stand-in Founder OS draws its icons: inline SVG on a 24-unit grid, stroked in the current text colour, round caps and joins, 16px by default. |
| `index.ts` | The shared presentational components: the public surface of `src/ui`. Features and pages import from `@/ui` only. |
| `Inline.module.css` | Inline: a row. Children may shrink, so text beside a button wraps instead of overflowing. |
| `Inline.tsx` | Horizontal layout primitive: children side by side with an even gap, wrapping onto a new line when a narrow screen runs out of room. |
| `InlineMessage.module.css` | InlineMessage: 12px, muted unless a tone says otherwise. |
| `InlineMessage.tsx` | One small line of supporting text beside or under something: who can read a reply, what happens after sharing, "Saved", or why a button did nothing. |
| `LinkButton.tsx` | A link drawn as a button. For anything that takes the founder somewhere: another page of ours, or an outside tool opened as a link (Slack, an email draft, a booking page). |
| `NotAvailableNotice.tsx` | The whole of a page for a person who may not use it: one notice in the page's column, and nothing of the feature. |
| `Notice.module.css` | Notice: the Founder OS's note. Grey for information, green, amber and red for the rest. |
| `Notice.tsx` | A boxed message about the screen it sits on: something saved, something to be aware of, something that went wrong. |
| `PageContainer.module.css` | PageContainer: centred, with the Founder OS's page padding (tighter on a narrow screen). |
| `PageContainer.tsx` | The centred column a page's content sits in, inside the app shell. Widths are the stand-in Founder OS's: 880px by default, 688px for a form or a single blocker, 1080px for the staff dashboard's table. |
| `PageHeader.module.css` | PageHeader: 24px bold title, muted lead. Actions drop under the title on a narrow screen. |
| `PageHeader.tsx` | The top of a page: its one `<h1>`, an optional lead line, and optional actions. Every page inside the shell starts with one, so each has exactly one first-level heading. |
| `README.md` | Every screen of the Founders Circle prototype is built from these parts. ```tsx import { Button, Card, Stack, Text } from '@/ui'; ``` |
| `SectionHeading.module.css` | SectionHeading: 15px semibold, or the 11px upper-case label. |
| `SectionHeading.tsx` | A heading inside a page: the title of a section, or the small upper-case label over a group of cards ("You've been there", "Newest first"). |
| `Select.tsx` | A drop-down list with its label, hint and error. Used for the topic filter in Find help and for changing a blocker's topic: the list of specific topics, grouped under their broad topic. |
| `space.module.css` | Gap classes shared by Stack and Inline: one per step of the spacing scale. |
| `space.ts` | The spacing steps a layout primitive (`Stack`, `Inline`) may use as its gap. Each step is one of the `--space-*` tokens in `src/app/globals.css`. |
| `Stack.module.css` | Stack: a column. `min-width: 0` on children lets long text wrap instead of widening the page. |
| `Stack.tsx` | Vertical layout primitive: children one under another with an even gap. Screens are built by nesting `Stack` and `Inline`, so no feature needs its own spacing rules. |
| `StatTile.module.css` | StatTile: hairline tile, 26px bold tabular value. Grows to share a wrapping row evenly. |
| `StatTile.tsx` | One number with its label, for the row of counts at the top of the staff dashboard. |
| `Switch.module.css` | Switch: the Founder OS's 36 by 20 pill. Off is grey with the knob on the left; on is black with the knob on the right. |
| `Switch.tsx` | An on/off switch with its label. Used in the settings section: one switch for each part of the weekly email, one for the whole email, and the directory switch. |
| `Table.module.css` | Table: the Founder OS's staff table. 13px cells, a muted 12px header on grey, hairline rows, a rounded frame. |
| `Table.tsx` | A simple read-only table, for the staff dashboard. Columns are described once and each says how to draw its cell, so the dashboard passes plain rows. |
| `Tabs.module.css` | Tabs: the Founder OS's segmented strip. Grey track, the current tab white with a shadow and heavier type. |
| `Tabs.tsx` | Tabs that are links. The network page's three tabs are driven by the `?tab=` search parameter, so each tab is a link to the same page and the page decides which panel to render. |
| `Tag.module.css` | Tag: the Founder OS's topic pill. 26px high, hairline, 12px medium. |
| `Tag.tsx` | A label pill, a little larger than a `Badge`, for what something is about: most often a topic on a blocker, an answer or a preview card (wrap a `TopicLabel` in it). |
| `Text.module.css` | Text: size, tone and weight by class. |
| `Text.tsx` | A run of text in one of the product's sizes and tones. Covers the lines every card is made of (a blocker's headline, its wording, the muted meta line under it), so features do not each write their own font rules. |
| `TextArea.tsx` | A multi-line text field with its label, hint, error and an optional character counter. Used for the blocker box, the short reply and the "What helped?" line. |
| `TextInput.tsx` | A one-line text field with its label, hint and error. Used for the search box in Find help, a contact detail in settings, and the optional one-line fields on the help screens. |
| `TopicLabel.module.css` | TopicLabel: inherits the surrounding text style; only the separator is toned down. |
| `TopicLabel.tsx` | A topic written the one way the drafts write it: "Broad › Specific". The pattern is spec 02, B2 ("Sales › First paying customer") and spec 03, B5. |
| `VisuallyHidden.module.css` | VisuallyHidden: the standard off-screen clip. The 1px box is the technique, not a design value, so it has no token. |
| `VisuallyHidden.tsx` | Text that only a screen reader gets. Used where the screen shows meaning by position or shape alone (a count badge, an icon) and the words still need to be there for someone who cannot see it. |

## 8. Stand-ins that do not go into the Founder OS

How to take them out, in which order, which tests go with each, and what the tests still need
afterwards: `HANDOFF.md`, section 10.

### `src/shell/`

A stand-in Founder OS so the feature can be run and shown on its own: the menu, the sign-in list of made-up people, the dashboard and the monthly update form (a copy of the real form's layout). Deleted at integration.

| File | What it is for |
| --- | --- |
| `actions.ts` | STAND-IN. The Server Actions of the stand-in Founder OS: pick a person on `/sign-in`, sign out, and the monthly form's Save and its own Submit. |
| `addresses.ts` | STAND-IN. The addresses of the stand-in sign-in page, and what its query says. |
| `copy.ts` | STAND-IN. Every on-screen string of the stand-in Founder OS: the shell and menu, the sign-in page, the dashboard, the monthly form's own questions, the settings page, and the not-found and error messages. |
| `index.ts` | STAND-IN. The public surface of the stand-in Founder OS: what the shell's own pages under `src/app` import. Everything here stands in for something the real Founder OS already has: its layout and menu, its sign-in, its dashboard, its monthly form and its settings page. |
| `menu.ts` | STAND-IN. The stand-in Founder OS's menu and page names, as pure functions. The real Founder OS has its own menu. |
| `page-metadata.ts` | STAND-IN. The browser-tab titles of the stand-in Founder OS's pages. |
| `repository.ts` | STAND-IN. SQL for the stand-in Founder OS's own monthly form: is this month's update in, and the draft its Save button keeps. |
| `schemas.ts` | STAND-IN. Zod schemas for what crosses into the stand-in Founder OS's own actions: picking a person on `/sign-in`, signing out, and the monthly form's Save. |
| `service.ts` | STAND-IN. The use cases of the stand-in Founder OS: its menu, its sign-in, and its monthly form's own state and Save. |
| `sign-in-groups.ts` | STAND-IN. Groups the made-up people for the sign-in page: founders by company, then Volta staff, then coaches. |
| `types.ts` | STAND-IN. The types of the stand-in Founder OS: its menu, its sign-in page and its monthly form. |
| `update-answers.ts` | STAND-IN. What the stand-in monthly form's "Save" button reads from the form it sits in. The button sits among the host's own questions, inside the ONE `<form>` that the blocker section renders around them. |

**`src/shell/components/`**

| File | What it is for |
| --- | --- |
| `AccountCard.tsx` | STAND-IN. The stand-in settings page's own section: who is signed in, as the Founder OS knows them. It shows the signed-in person their OWN name and email address, and nobody else's. |
| `AccountLink.module.css` | STAND-IN. The account control at the right of the stand-in top bar. |
| `AccountLink.tsx` | STAND-IN. The account control at the right of the stand-in Founder OS's top bar. In the earlier stand-in it opened a menu of made-up accounts. |
| `CheckInField.module.css` | STAND-IN. One question of the monthly form as the Founder OS draws it: a semibold label, a plain white box with a grey placeholder, and a small grey hint under the box. |
| `CheckInField.tsx` | STAND-IN. The frame of one question on the monthly form, as the Founder OS draws it today (Preksha's screenshot, 27 Nov): the label, the box, and the hint UNDER the box. |
| `CheckInTextArea.tsx` | STAND-IN. A free-text question of the monthly form ("Where are you seeing traction?" and the like), as the Founder OS draws it: label, a two-line box with a placeholder, no counter. |
| `CheckInTextInput.tsx` | STAND-IN. A one-line question of the monthly form (the two numbers of the "Residency Check-In"), as the Founder OS draws it: label, box with a placeholder, hint under the box. |
| `DashboardUpdateCard.tsx` | STAND-IN. The stand-in dashboard's own card: is this month's update in. It stands for whatever the real Founder OS dashboard already shows. |
| `ErrorMessage.tsx` | STAND-IN. What a page shows when rendering it failed unexpectedly (a bug, or the database not answering). It shows a plain sentence and "Try again", and nothing about the failure itself: an error's message can quote what a founder typed, so it is neither shown nor logged from the browser. |
| `join-class-names.ts` | STAND-IN. Joins CSS Module class names for the stand-in shell's own components. The shared kit has the same helper, but only `@/ui`'s index may be imported from outside it (`src/ui/README.md`), and the helper is not part of that surface. |
| `MonthlyUpdateForm.module.css` | STAND-IN. The monthly update form as the Founder OS draws it today (Preksha's screenshot, 27 Nov): one white card with the title, a pale yellow line with an amber bar at its left, the "Residency Check-In" panel with its questions, the yellow line again, and the buttons. |
| `MonthlyUpdateForm.tsx` | STAND-IN. The monthly update form, laid out as the Founder OS has it today. |
| `NotFoundMessage.tsx` | STAND-IN. What a page that does not exist shows. The message gives no reason and no detail: it must read the same whether the thing never existed or is simply not this person's to see. |
| `NoUpdateToWrite.tsx` | STAND-IN. What the stand-in monthly form shows a member of Volta staff or a coach: they have no company, so there is no update to write. |
| `OsShell.tsx` | STAND-IN. The whole stand-in Founder OS shell around a page: the frame, with the menu in its sidebar and the account control in its top bar. |
| `OwnQuestionsForm.tsx` | STAND-IN. The `<form>` around the stand-in monthly form's own questions when the Founder network is not on for the person. |
| `ProfileNotice.tsx` | STAND-IN. The monthly form's yellow line, "Changes to your team or funding? Add them to your company profile.", shown above and below the questions as the Founder OS shows it today (Preksha's screenshot, 27 Nov). |
| `ShellFrame.module.css` | STAND-IN. The frame of the stand-in Founder OS: a 208px sidebar beside the page, a 48px top bar, and a content pane that is the only part that scrolls. |
| `ShellFrame.tsx` | STAND-IN. The frame of the stand-in Founder OS: the sidebar, the top bar and the content pane. A Client Component for two reasons only: the menu can be shown and hidden, and the top bar names the page that is open. |
| `ShellIcon.tsx` | STAND-IN. The line icons of the stand-in Founder OS's menu and top bar. Drawn the way the shared kit draws its own (`src/ui/Icon.tsx`): inline SVG on a 24-unit grid, stroked in the current text colour, round caps and joins, 16px. |
| `ShellMenu.module.css` | STAND-IN. The inside of the stand-in Founder OS's sidebar: the "OS" head, menu rows 32px high with an icon and a label, the current row on a grey ground in medium weight, and the foot with "Sign out". |
| `ShellMenu.tsx` | STAND-IN. What the stand-in Founder OS's sidebar holds: the head, the OS's own menu with the Founders Circle's item at the end, and the foot with who is signed in and "Sign out". |
| `ShellMenuLink.tsx` | STAND-IN. One link of the stand-in Founder OS's menu, marked as the current page when it is. A Client Component only because the current address is known in the browser. |
| `ShellMenuRow.tsx` | STAND-IN. One row of the stand-in Founder OS's menu: a link to a page of the prototype, the Founders Circle's own item, or an inert stand-in for a page the real Founder OS has and the prototype does not. |
| `SignInForm.tsx` | STAND-IN. The form of the stand-in sign-in page: every made-up person as a button, founders under their company, then Volta staff, then the coaches. |
| `SignInPanel.module.css` | STAND-IN. The stand-in sign-in page: one centred column with no shell around it, and the made-up people as rows of small buttons under their company. |
| `SignInPanel.tsx` | STAND-IN. The stand-in sign-in page: pick a made-up person from a list grouped by role. The real Founder OS has its own sign-in. |
| `SignInPeople.tsx` | STAND-IN. One group of made-up people on the stand-in sign-in page, each as a button that signs in as that person. |
| `StandinPage.tsx` | STAND-IN. The column and heading of each of the stand-in Founder OS's own pages: the dashboard, the monthly form and the settings page. |
| `SubmittedUpdate.tsx` | STAND-IN. The stand-in monthly form once this month's update is in. Nothing of the blocker section is shown here. |
| `UpdateFormActions.tsx` | STAND-IN. The monthly form's buttons, at its foot as in the Founder OS today: "Save", then the button that moves the update on. |

Unit tests: 2 files under `tests/unit/shell/`, each named after the file it tests.

### `src/prototype/`

Tools for the local run only: the seed that fills an empty database from the CSV files, the page that shows emails instead of sending them (`/prototype/emails`), and the controls for the clock, the jobs and the reset (`/prototype/controls`). Deleted at integration.

**`src/prototype/controls/`** (clock, jobs, reset)

| File | What it is for |
| --- | --- |
| `actions.ts` | PROTOTYPE ONLY. The Server Actions of the controls page: move the clock, put it back, run a job, reset the data. |
| `components/ClockCard.tsx` | PROTOTYPE ONLY. The clock control: the prototype's "now", how far ahead of the real time it runs, three buttons that move it forward and one that puts it back. |
| `components/ControlsNoticeBanner.tsx` | PROTOTYPE ONLY. The message at the top of the controls page about the control that was just used: the clock moved, a job ran (with what it counted), the data was reset or could not be, or it did not work. |
| `components/ControlsPage.tsx` | PROTOTYPE ONLY. The controls page, `/prototype/controls`: the message about the control that was just used, then the clock, the scheduled jobs, "Reset data" and who is signed in. |
| `components/JobCounts.tsx` | PROTOTYPE ONLY. The counts one job run returned, each as "name: number". |
| `components/JobsCard.tsx` | PROTOTYPE ONLY. The five scheduled jobs, each with a "Run now" button, and their recent runs. |
| `components/RecentRunsTable.tsx` | PROTOTYPE ONLY. The most recent runs of the five jobs, newest first: which job, when it started on the prototype's clock, how it ended and what it counted. |
| `components/ResetDataCard.tsx` | PROTOTYPE ONLY. "Reset data": how much the prototype's database holds, and the button that empties it and seeds the made-up dataset again. |
| `components/SignedInCard.tsx` | PROTOTYPE ONLY. Who is signed in: the made-up person's name, role and company, whether the Founders Circle is on for them, and a link to the stand-in sign-in page to become someone else. |
| `components/SubmitButton.tsx` | PROTOTYPE ONLY. The submit button of one control's form on the controls page. The one Client Component of the page, and only for this: while its form's Server Action runs (a job or a reset takes a moment) the button is disabled and says so, which is what stops a second press. |
| `controls-query.ts` | PROTOTYPE ONLY. What a control tells the page after its redirect, and how the page reads it back from its own address (`/prototype/controls?done=job_ran&run=<id>`). |
| `copy.ts` | PROTOTYPE ONLY. Every on-screen string of the controls page, `/prototype/controls`. None of this goes to the real Founder OS, which has no such page: its jobs run on a timetable and its clock is the real one. |
| `count-names.ts` | PROTOTYPE ONLY. Writes the name of a job's count in words, for the controls page. A job returns its counts by name (`emailsSent`, `reply_texts_deleted`): the names belong to the feature that owns the job, and this page must not hold a copy of each. |
| `index.ts` | PROTOTYPE ONLY. The controls page's public surface: what `src/app/prototype/controls/page.tsx` imports. The page gets its wording and its Server Actions through `ControlsPage`. |
| `page-metadata.ts` | PROTOTYPE ONLY. The browser-tab title of the controls page. The page file exports it as its `metadata`, so the wording stays in `copy.ts` and the page holds none. |
| `schemas.ts` | PROTOTYPE ONLY. Zod schemas for the inputs of the controls page's Server Actions. |
| `service.ts` | PROTOTYPE ONLY. The controls page's use cases: show and move the prototype's clock, run each scheduled job by hand, reset the made-up data, and say who is signed in. |
| `types.ts` | PROTOTYPE ONLY. The types of the controls page, `/prototype/controls`: the prototype's clock, the five jobs run by hand, "Reset data", and who is signed in. |

**`src/prototype/emails/`** (the outbox page)

| File | What it is for |
| --- | --- |
| `actions.ts` | PROTOTYPE ONLY. The outbox page's one Server Action: "Clear". One `action()` call (`src/app-context/action.ts`), `allow: 'signed_in'`: the prototype's own pages need a signed-in person and no role, and exist whether or not the Founders Circle is switched on. |
| `components/EmailHtmlFrame.module.css` | PROTOTYPE ONLY. The locked frame an email's HTML body is shown in: as wide as its card and tall enough to read an email without the page growing with it. |
| `components/EmailHtmlFrame.tsx` | PROTOTYPE ONLY. Shows an email's HTML body without trusting it. The HTML is whatever was handed to the sender. |
| `components/EmailLinkList.module.css` | PROTOTYPE ONLY. A link written out in full. An address with a signed token in it is one long word, so it may break anywhere rather than push the page sideways. |
| `components/EmailLinkList.tsx` | PROTOTYPE ONLY. The links of an opened email, as real links, so the no-login Confirm pages ("Stop these emails", "Not this time", "Did you and … talk?") and the pages behind sign-in can be opened from the outbox as a founder would open them from their inbox. |
| `components/OpenedEmail.tsx` | PROTOTYPE ONLY. One kept email, in full: who it was for, its headers, its links as real links, its plain-text body, and its HTML body in a locked frame. |
| `components/OutboxEmailList.tsx` | PROTOTYPE ONLY. The list of kept emails, newest first. Each row is a link that opens the email on the same page (`?email=<id>`), so an open email has an address of its own and the list works with no script. |
| `components/OutboxPage.tsx` | PROTOTYPE ONLY. The outbox page, `/prototype/emails`: the "Clear" button, the opened email if the address names one, and every kept email, newest first. |
| `copy.ts` | PROTOTYPE ONLY. Every on-screen string of the outbox page, `/prototype/emails`. None of this goes to the real Founder OS. |
| `email-links.ts` | PROTOTYPE ONLY. Finds the web links an email carries, so the outbox page can list them as real links beside the bodies (the HTML body is shown in a locked frame, where a link or a Confirm button does nothing). |
| `index.ts` | PROTOTYPE ONLY. The outbox page's public surface: what `src/app/prototype/emails/page.tsx` imports. The page gets its wording and its one Server Action ("Clear") through `OutboxPage`. |
| `outbox-query.ts` | PROTOTYPE ONLY. What the outbox page reads from its own address (`?email=<id>`), and the address it hands its guard to come back to after sign-in. |
| `page-metadata.ts` | PROTOTYPE ONLY. The browser-tab title of the outbox page. The page file exports it as its `metadata`, so the wording stays in `copy.ts` and the page holds none. |
| `schemas.ts` | PROTOTYPE ONLY. Zod schemas for what crosses into the outbox page and its one action. |
| `service.ts` | PROTOTYPE ONLY. The outbox page's use cases: show what the stand-in sender kept, and empty it. WHO: any signed-in person, whatever their role (`/prototype/emails`; its action is built with `allow: 'signed_in'`). |
| `types.ts` | PROTOTYPE ONLY. The types of the outbox page, `/prototype/emails`. The page shows every kept email to whoever is signed in, names and addresses included. |

**`src/prototype/frame/`** (the frame the two tool pages share)

| File | What it is for |
| --- | --- |
| `addresses.ts` | PROTOTYPE ONLY. The addresses of the prototype's two own pages. |
| `copy.ts` | PROTOTYPE ONLY. The wording the prototype's two own pages share: the strip that says "this is not part of the Founder OS" and the links between the pages. |
| `format-date-time.ts` | PROTOTYPE ONLY. Shows an instant as a date and a time of day, for the prototype's clock, a job's run and an email in the outbox. |
| `PrototypeFrame.module.css` | PROTOTYPE ONLY. The frame of the prototype's two own pages. They sit outside the stand-in OS shell, so each renders its own <main>: one white column on the page's quiet background. |
| `PrototypeFrame.tsx` | PROTOTYPE ONLY. The frame both prototype pages are drawn in (`/prototype/emails`, `/prototype/controls`): a label saying these are prototype tools, a link back to the stand-in Founder OS, the page's title, and links between the two pages. |

**`src/prototype/seed/`** (fills the database with the made-up data)

| File | What it is for |
| --- | --- |
| `answer-helpful-marks.ts` | PROTOTYPE ONLY. "This helped" marks on the three seeded answers, so Find help shows a count from the start. |
| `dataset-plan.ts` | PROTOTYPE ONLY. Turns the rows of the made-up dataset into what the seed writes. |
| `directory-profiles.ts` | PROTOTYPE ONLY. What each made-up company shows on its Founder directory card, and which made-up founders gave a photo (Preksha, 30 Nov 2026). |
| `headline.ts` | PROTOTYPE ONLY. The one-line headline of a seeded blocker. The dataset holds a blocker's text as typed and no headline. |
| `help-given-samples.ts` | PROTOTYPE ONLY. Help one made-up founder has given, so "Help you've given" has something on it for the founder people sign in as: Desmond Achebe, whose seeded history otherwise holds no reply or offer. |
| `ids.ts` | PROTOTYPE ONLY. Fixed ids for seeded rows. The seed is deterministic: the same dataset gives the same ids on every machine and after every reset, so a sign-in cookie, a bookmarked blocker page and a test all keep pointing at the same made-up row. |
| `index.ts` | PROTOTYPE ONLY. The seed's public surface: fills an empty database from the made-up dataset. The stand-in sign-in page (`src/shell`), the controls page and `scripts/db-reset.ts` import from here and from nowhere else in this folder. |
| `plan.ts` | PROTOTYPE ONLY. What the seed adds to the dataset so every screen has something on it. EVERYTHING HERE IS MADE UP: the two Volta people, the contact details, the answers on the consent form, the reply, the call offer and the "What helped?" lines. |
| `repository.ts` | PROTOTYPE ONLY. SQL for the seed and the reset. SQL only: what is written, and when, is decided in `./service.ts`. |
| `schemas.ts` | PROTOTYPE ONLY. Zod schemas for the rows of the made-up dataset the seed reads. Only the columns the seed uses are named. |
| `service.ts` | PROTOTYPE ONLY. The seed and the reset. This folder goes when the stand-ins go. What is written, and as whom: 1. |
| `types.ts` | PROTOTYPE ONLY. The seed's own types: what the made-up dataset becomes before it is written to the database. Everything here is made up. |

Unit tests: 11 files under `tests/unit/prototype/`, each named after the file it tests.

## 9. Tests

Three kinds, all under `tests/` and all run by `npm test` with no service and no network. No
test file sits under `src/`. Each database test file
builds its own in-memory Postgres with every SQL file applied, on a fixed clock.

| Where | Files | What is tested |
| --- | --- | --- |
| `tests/unit/` | 113 | Pure rules and rendered components, with no database. The folders mirror `src/`: the test of `src/lib/format.ts` is `tests/unit/lib/format.test.ts` |
| `tests/integration/` | 112 | Services, Server Actions, pages and row rules on a real database |
| `tests/dataset/` | 8 | The tidy step and the matching rule, scored against the made-up dataset |

### `tests/support/`

| File | What it is for |
| --- | --- |
| `command-line-probe.ts` | A tiny command-line script, run through `tsx` by `tests/integration/app-context/command-line.test.ts`. It does what `scripts/run-job.ts` and `scripts/db-reset.ts` do before anything else: call `prepareCommandLineScript()`, then import the app. |
| `context.ts` | A complete `AppContext` for one test file, with nothing real behind it. |
| `database.ts` | A fresh database for one test file. Every database test builds its own in-memory Postgres with all stand-ins and migrations applied, so tests never share state and never depend on the order they run in. |
| `dataset.ts` | The made-up dataset for tests. `readTestDataset(ctx, 'blockers')` gives a dataset file as rows, read by the same reader the prototype's seed uses (`src/lib/dataset.ts`). |
| `factories.ts` | Made-up companies, people, topics and blockers for tests, each in one line. |
| `server-only.ts` | Stand-in for the `server-only` package under Vitest. The real package throws unless it is loaded by Next.js's server bundler. |

### `tests/dataset/`

| File | What it is for |
| --- | --- |
| `matching/ask-policy.test.ts` | Why a blocker is asked about ONE founder a week: a simulation of the weekly email on the made-up dataset, comparing the rule as built ("one at a time": one ask per blocker per weekly run) with "two at a time" (two asks per blocker per run), the alternative Preksha asked to be weighed. |
| `matching/matching-dataset.ts` | The made-up dataset as the matching rule sees it. |
| `matching/person-picks.test.ts` | The matching rule against the made-up dataset: does it ask who a PERSON would pick. |
| `matching/pick-scores.ts` | Scores the matching rule against who a person would pick. For every blocker the dataset lists who a person would choose as helper (`person_would_pick`) and who would be fine (`person_would_accept`). |
| `matching/scarce-helpers.test.ts` | The matching rule against the made-up dataset: a whole month of blockers at once, where the same few founders match many of them. |
| `matching/topic-rule-lists.test.ts` | The matching rule against the made-up dataset: WHO it offers. |
| `tidy/accept-new-topic.test.ts` | The dataset run accepts any new topic a provider may offer, by the app's own rules. A real provider names topics freely. |
| `tidy/guardrails.test.ts` | The tidy step's guardrails against the made-up dataset. These are HARD rules: they hold whichever provider fills the AI seam, so they are asserted in full and a failure fails the gate. |
| `tidy/pass-marks.test.ts` | Tests of two rules of the pass marks that the dataset tests cannot reach with the stand-in (`./pass-marks.ts`): a word that is both a name and a word to keep, and a second run that words a new topic differently. |
| `tidy/pass-marks.ts` | The tidy step's pass marks, scored on a run of the made-up dataset. ONE PLACE FOR EVERY MEASURE. |
| `tidy/tidy-dataset.ts` | The made-up dataset as the tidy step sees it. |
| `tidy/topics.test.ts` | The topic the tidy step shows, against the made-up dataset. WHAT THESE NUMBERS ARE, AND ARE NOT. |

### `tests/integration/`

**`tests/integration/app-context/`**

| File | What it checks |
| --- | --- |
| `action.test.ts` | The `action()` helper, end to end without Next.js: who is let through, what an invalid argument and a failure come back as, and what is (and is not) written to the log. |
| `command-line.test.ts` | A command-line script can load the app. The scripts are run by `tsx` in plain Node, where `server-only` throws, a `.css` import is a syntax error and React's server-components build has no `createContext`. |
| `composition.test.ts` | The composition root, started for real on a throwaway data folder: it wires every part, gives one instance per process, does not keep a failed start, and makes its own development secrets. |
| `data-folder-lock.test.ts` | One process at a time on the local database folder. The database is opened for real on a throwaway folder: a second open is refused before anything is touched, a lock left by a process that has ended is taken over, and the folder cannot be deleted while it is open. |
| `dataset.test.ts` | The made-up dataset as tests and the seed read it: the four files parse to the row counts their README gives, awkward fields come through whole, and the starting topic list goes into a database in file order with "Something else" last. |
| `layer-rule.test.ts` | The layer rule, as ESLint enforces it. AGENTS.md tells the maintainer that "ESLint refuses the rest". |
| `page-guards.test.ts` | Who a request is made by, and the page guards built on it: a signed-out person is sent to sign-in and comes back to the page they asked for; a signed-in person who may not be there gets a result the page can render. |
| `route.test.ts` | The `route()` helper: every route handler maps a service's `Result` to an HTTP answer in one place, and an unexpected failure is logged by kind and never by message. |
| `standins.test.ts` | The stand-ins behind the ports, one by one: the sign-in cookie, the email outbox, the placeholder AI provider, the movable clock, the one file of OS reads and the development secrets. |
| `test-support.test.ts` | The test support itself: the test context's doubles do what they say, and the factories leave the database in the state the app would have produced. |

**`tests/integration/blockers/`**

| File | What it checks |
| --- | --- |
| `actions.test.ts` | The blockers feature's five Server Actions, end to end without Next.js: who is let through, what a wrong argument comes back as, where a save redirects, and that a refused save keeps the founder on the open page with nothing saved. |
| `blockers-fixtures.ts` | Small helpers for the blockers feature's database tests, on top of `tests/support`. What a founder does goes through the feature's own service, as that founder, so the row rules apply. |
| `nothing-unfinished-is-stored.test.ts` | Privacy rule 5, read off the source: an unfinished blocker is stored nowhere. The database half of the rule is tested by running the preview and counting rows (`preview-and-post.test.ts`). |
| `pages.test.ts` | The blockers feature's three pages against a real (in-memory) database: who gets each one, and what it shows. Each page is called as Next.js calls it and its result is rendered to markup. |
| `preview-and-post.test.ts` | "Next" (the preview, which saves nothing) and the add-a-blocker page's final Submit. The tidy step is replaced by plain data of its contract's types: these tests are about what the blockers feature does with a tidy result, not about the tidy step. |
| `status-and-own-blockers.test.ts` | A status at any time, and the founder's own open and past blockers. Each privacy rule the feature touches is tried as the wrong person: another company's founder, a founder who is not on the pilot list, and staff. |
| `submit-update.test.ts` | The monthly update's ONE final save. Runs `submitUpdateWithBlockers` on a real (in-memory) database as the founder, so the save function, its triggers and the row rules all apply. |
| `take-down-and-keeping.test.ts` | Taking a blocker down, Volta staff closing one, the 6 months a closed blocker is kept, and the clean-up, at the blockers feature's own service functions. |
| `typed-topics.test.ts` | A topic or subtopic a founder types on a preview card: it is the blocker's heading at once, it waits off Laura's main list, it names nobody, and a typed subtopic under a main topic is filed under that topic. |

**`tests/integration/board/`**

| File | What it checks |
| --- | --- |
| `actions.test.ts` | The board's two Server Actions, end to end without Next.js: who is let through, what a wrong argument comes back as, and which page is rendered again after a save. |
| `been-there.test.ts` | A founder's own been-there list against a real (in-memory) database: what Settings lists, and taking a topic off it. |
| `board-fixtures.ts` | Small helpers for the board's database tests, on top of `tests/support`. What a founder does goes through the same statements the app uses, as that founder, so the row rules apply. |
| `closed-blockers.test.ts` | A blocker that has closed, as the founder who helped on it sees the board. For everyone else the row rule hides a closed shared row, so the board could not show it whatever its statement said. |
| `directory-menu-and-job.test.ts` | The Founder directory, the menu item and the read the weekly email uses, against a real (in-memory) database. The directory starts from Volta's consent list. |
| `directory-profiles.test.ts` | The Founder directory's company card against a real (in-memory) database. |
| `help-board.test.ts` | "How can I help?" against a real (in-memory) database: which cards a founder sees, in which group and order, what a card can and cannot carry, the tab's number, and "I've been through this". |
| `merged-topics.test.ts` | The board after Volta staff merged a topic into another, against a real (in-memory) database. A merge moves a topic's blockers, shared answers and been-there records to the topic it was merged into, and the merged topic holds nothing afterwards. |
| `network-page.test.ts` | The network page itself, `/network`, against a real (in-memory) database: who gets it, what sits where, and what each address opens. |
| `shared-answers.test.ts` | Find help and the best two answers against a real (in-memory) database: which "What helped?" lines a founder finds, in which order, and what an answer can and cannot carry. |
| `this-helped-row-rules.test.ts` | The row rules of "This helped", tried straight in SQL as each person. The people: two founders of other companies who mark answers, Mei and her co-founder (whose company wrote one of the answers), a founder off the pilot list, a coach and Volta staff. |
| `this-helped.test.ts` | "This helped" on an answer in Find help, against a real (in-memory) database: marking, taking the mark back, pressing twice, the count across founders, the founder's own company's answers, who is refused, and that the count never names anyone. |

**`tests/integration/digest/`**

| File | What it checks |
| --- | --- |
| `confirm-action.test.ts` | The "Confirm" button of a no-login Confirm page, end to end without Next.js: the plain form's Server Action, with nobody signed in. |
| `confirm-page.test.ts` | The Confirm page itself, `/email/[action]/[token]`, rendered to HTML without Next.js: what a person (or a mail scanner) gets when a no-login link is opened. |
| `digest-fixtures.ts` | Stand-ins for the features the digest calls, for the digest's own database tests. The digest gathers every fact through another feature's job function and writes one table of its own. |
| `digests-sent.test.ts` | The digest feature's own table, `network.digests_sent`, through its repository: one row per founder per week, the claim that inserts nothing the second time, the row removed after a failed hand-over, and that no signed-in person can read or write it. |
| `email-links.test.ts` | The three no-login links of the weekly email, at the service: what a Confirm page shows, that opening one changes nothing, what "Confirm" records, and what a code that was changed, left too long or made for something else is taken for. |
| `one-click-route.test.ts` | `POST /email/stop/[token]/one-click`: what a mail app's own Unsubscribe button reaches, with no cookies and no sign-in. |
| `weekly-digest.test.ts` | The weekly digest job against a real (in-memory) database: who is written to, what the email holds, the one row per founder per week, and what happens when a hand-over fails. |
| `whole-run.test.ts` | The weekly job and the email's no-login links with NOTHING replaced: the real matching, help, blockers, board, settings and topics features on a real (in-memory) database. |

**`tests/integration/help/`**

| File | What it checks |
| --- | --- |
| `actions.test.ts` | The help feature's six Server Actions, end to end without Next.js: who is let through, what a wrong argument comes back as, and which pages are rendered again after a save. |
| `asker-side.test.ts` | The asker's side of help, against the real database: what the founder who posted a blocker is shown, the taps only they can make, the hand-off, and "Did you and … talk?". |
| `broken-records.test.ts` | What every reader is shown when ONE record of help is broken: a call offer on record with no details row although none were deleted, and a reply whose helper the OS no longer knows as a founder with a company. |
| `database-refusals.test.ts` | What is left behind when the DATABASE refuses one of the help feature's saves with its own "not permitted", SQLSTATE 42501. |
| `facts.test.ts` | What the help feature gives the blockers feature, the weekly email, the email's Confirm page and the clean-up job, against the real database: facts, counts and one answer, never a word. |
| `help-fixtures.ts` | What the help feature's database tests start from: one made-up scene of people around one shared blocker, and the small reads a test uses to look at what was stored. |
| `help-given-page.test.ts` | The "Help you've given" page itself, `/network/help-given`, against a real (in-memory) database: who gets it, where everyone else is sent, and what it shows. |
| `help-given.test.ts` | "Help you've given", against the real database: the replies and call offers the signed-in founder sent, each with its blocker as shared and where it stands. |
| `helper-side.test.ts` | The helper's side of help, against the real database: the page for someone else's shared blocker, the one reply and the one call offer. |
| `optional-contact.test.ts` | Sharing an email address or a Slack member ID with an answer is the helper's choice, against the real database: "You can fill in your email or Slack ID, both, or even none, while answering a blocker." |
| `page.test.ts` | The helper's page itself, `/network/board/[blockerId]`, against a real (in-memory) database: who gets it, where everyone else is sent, and what it shows. |
| `privacy.test.ts` | The privacy rules the help feature must keep, each tried as the wrong person. Privacy rule 4 as it now stands: the words of a reply and of a call offer are read by the helper, the founder who posted the blocker and Volta staff; never by a coach, a co-founder or another founder. |
| `staff-side.test.ts` | Volta staff's side of help, against the real database: `getHelpInFullForStaff`, the one function that hands a reply's words to another feature. |

**`tests/integration/jobs/`**

| File | What it checks |
| --- | --- |
| `jobs.test.ts` | The jobs feature against a real (in-memory) database: the registry and runner, the record of every run, the off switch, the daily clean-up's 30 days, and the secret a scheduler must send. |
| `route.test.ts` | `POST /api/jobs/[job]`, the address a scheduler calls, against a real (in-memory) database: the secret it needs, the status it answers with, and what its body carries. |
| `weekly-email-run.test.ts` | A weekly email run whose hand-overs fail, with NOTHING replaced: the job runner, the real digest and the real flag check on a real (in-memory) database. |

**`tests/integration/journey/`**

| File | What it checks |
| --- | --- |
| `help-and-who-sees-it.test.ts` | The journey, steps 3 and 4: the helper comes from the email, replies; a second helper offers a call; then every kind of person looks at the same blocker. |
| `journey-fixtures.ts` | Helpers for the journey tests: the whole Founders Circle driven end to end, with EVERY feature real. Every other integration folder replaces the features around its own with `vi.mock`, so each rule can be tried on plain facts. |
| `new-topic.test.ts` | The journey, step 8: a founder adds a new subtopic with a blocker; it waits in the subtopic pile, off Laura's main list; Volta staff add it to the list, rename it and then merge it into a starting topic, and everything that hangs off the topic follows. |
| `off-the-pilot-list.test.ts` | The journey, step 9: a founder is taken off the pilot list mid-way. |
| `post-on-the-monthly-form.test.ts` | The journey, step 1: a founder writes two blockers on the monthly update, "Next", approves the cards, "Submit". |
| `scheduler-and-one-click.test.ts` | The journey as nobody signed in drives it: a scheduler calls the jobs' address, and a mail app presses its own Unsubscribe button. |
| `screens.test.ts` | The journey on screen: the pages under `src/app` rendered for each person at three moments of the journey, with EVERY feature real. |
| `seeded-prototype.test.ts` | The seeded prototype, left running: the made-up dataset as `npm run db:reset` leaves it, the five jobs run on their timetable for nine weeks, and every page opened by every made-up person, with EVERY feature real. |
| `settings-and-directory.test.ts` | The journey, step 7: what a founder sets in Settings is what the other features then do. |
| `solved-and-clean-up.test.ts` | The journey, steps 5 and 6: the asker says they talked and that it solved it, the answer is shared, and 30 days later the words are deleted while the facts stay. |
| `take-down-and-keeping.test.ts` | The journey after 11 Dec: a blocker is taken down, Volta staff close one, and closed blockers are kept as the owner decided. |
| `the-month-after.test.ts` | The journey, the weeks after help was given: the question "Did you and … talk?" as the weekly email and the dashboard card carry it, and the NEXT month's update form, where the open blockers come back for a status. |
| `weekly-asks.test.ts` | The journey, step 2: the weekly job asks founders who have been through a blocker's topic, one at a time. |

**`tests/integration/matching/`**

| File | What it checks |
| --- | --- |
| `answer-ask.test.ts` | A helper's answer to an ask, against a real (in-memory) database. |
| `asks-for-digest.test.ts` | The asks that go into a week's emails, against a real (in-memory) database: `listAsksForDigest`. Every test gets its own database: one of them runs the matching half of the job, which looks at every blocker there is, so a blocker another test left open would get an ask too. |
| `matching-fixtures.ts` | Small helpers for the matching tests: reading what the service saved in `network.asks`, and setting up the few facts `tests/support/factories.ts` has no helper for. |
| `record-asks.test.ts` | The matching half of the weekly job against a real (in-memory) database: `recordAsksForWeek` reads the facts, runs the rule and saves the asks. |
| `staff-picks.test.ts` | Volta staff name whom to ask about a blocker, against a real (in-memory) database: the four staff-side use cases of the matching feature, and what the weekly run (`recordAsksForWeek`) does with a name. |

**`tests/integration/prototype/`**

| File | What it checks |
| --- | --- |
| `controls.test.ts` | PROTOTYPE ONLY. The controls page's use cases and Server Actions, against a real (in-memory) database, the real movable clock and the real seed. |
| `db-reset.test.ts` | PROTOTYPE ONLY. `npm run db:reset`, run for real through `tsx` on a data folder of its own. No other test runs the script, and it is the one place where the seed meets the app's own composition: the real `getAppContext()`, the database on disk and the real matching feature. |
| `help-given-samples.test.ts` | PROTOTYPE ONLY. The help one made-up founder has given, so "Help you've given" has something on it: what a fresh seed leaves, and the top-up of a database seeded before the list existed. |
| `outbox.test.ts` | PROTOTYPE ONLY. The outbox page's use cases and its one Server Action, against a real (in-memory) database and the real stand-in sender. |
| `production-gate.test.ts` | The stand-ins on a deployed copy (`src/app-context/standins-gate.ts`): in production the made-up sign-in page and the prototype's two tools answer "not found", and the accessor every stand-in Server Action goes through refuses, unless the deployment says it is a demo. |
| `seed-helpful-marks.test.ts` | PROTOTYPE ONLY. The seed's "This helped" marks against a real (in-memory) database: Find help starts with counts of 5, 3 and 1, nobody of the walk-through has a mark of their own, and the top-up never adds to or undoes what founders pressed since. |
| `seed.test.ts` | PROTOTYPE ONLY. The seed against a real (in-memory) database. The seed reads the made-up dataset in place, so these tests count against the same four files. |

**`tests/integration/schema/`**

| File | What it checks |
| --- | --- |
| `access-control.test.ts` | Schema-wide access checks: none of these names a table, so a table or function added later is covered the day it is added. |
| `blocker-lock-and-cap.test.ts` | The two blocker rules the database enforces whatever the app does. B12 / privacy rule 3 once posted, a blocker's wording, headline, topic and audience never change, for anyone: not the founder, not the jobs, not the owner. |
| `blocker-removal.test.ts` | Migration 0020: taking a blocker down, Volta staff closing one, and the clean-up of closed blockers. |
| `help-and-jobs.test.ts` | The rules around help between two founders, and what the scheduled jobs keep. |
| `review-corrections.test.ts` | Migration 0023, the four corrections from the code review of 12 Dec 2026, against a real (in-memory) database: a name is tidied fully whatever white space surrounds it; the "We took out" list has a size; `network.asker_has_network` answers for an open blocker only; and an outcome's id is not the caller's to choose. |
| `save-functions.test.ts` | The three save functions. |
| `schema-fixtures.ts` | Helpers for the schema tests: made-up companies, people and topics, the payloads the save functions take, and a way to read the reason a database rule gave for refusing a write. |
| `staff-ask-requests.test.ts` | Migration 0021: Volta staff name whom to ask about a blocker. |
| `standin-update-drafts.test.ts` | The stand-in OS's draft store, `os.monthly_update_drafts`: what the stand-in monthly form's "Save" button keeps. |
| `topic-changes.test.ts` | Volta staff add a waiting topic to Laura's main list, rename or merge a topic that was added, and the lock on a posted blocker's topic that a merge is the one way through. |
| `who-can-read.test.ts` | One test per cell of the "who can read it" column of the feasibility draft's table list, and the privacy rules of phase2-code-standards section 7 that are row rules: each test signs in as someone who must not see a thing and tries to read it. |

**`tests/integration/settings/`**

| File | What it checks |
| --- | --- |
| `actions.test.ts` | The settings feature's three Server Actions, end to end without Next.js: who is let through, what a bad argument comes back as, and that the Settings page is rendered again after a save and only after a save. |
| `contact-backstop.test.ts` | The database as the backstop for contact details: a value that got past our own schema would be refused by a `network_settings_…` constraint, and emptying the email address by the row rule (`42501`). |
| `own-row-only.test.ts` | The privacy rule of the settings feature, tried as the wrong person: a person reads and writes their own settings row and no other. |
| `settings-rows.ts` | Small helpers for the settings tests: reading a `network.network_settings` row as the service, so a test can check exactly which columns a use case changed and which it left alone. |
| `settings.test.ts` | The settings feature against a real (in-memory) database, as the signed-in founder: the section of the Settings page, the weekly email's switches, the contact details for hand-offs and the directory switch, which starts from Volta's consent list. |
| `stop-digest.test.ts` | The two settings functions that run as the service, against a real (in-memory) database: "Stop these emails" and the read the weekly job uses to know who gets which part. |

**`tests/integration/shell/`**

| File | What it checks |
| --- | --- |
| `actions.test.ts` | STAND-IN. The stand-in Founder OS's Server Actions, called the way a browser calls them: picking a person works with nobody signed in and with the off switch set; Save and the form's own Submit need a signed-in founder and keep nothing of the blocker section. |
| `menu-and-sign-in.test.ts` | STAND-IN. The stand-in Founder OS's menu and sign-in against a real (in-memory) database: which rows the menu shows to whom, and picking a made-up person. |
| `monthly-update.test.ts` | STAND-IN. The stand-in monthly form's own state, its Save and its own Submit against a real (in-memory) database: one update per company per month, a draft that holds nothing of the Founders Circle, and the stand-in OS's row rules tried as the wrong person. |
| `pages.test.ts` | STAND-IN. The stand-in Founder OS's own pages and layout, called as Next.js calls them and rendered to markup, against a real (in-memory) database. |
| `real-parts.test.ts` | STAND-IN. The stand-in Founder OS's pages with the REAL parts of the Founders Circle placed in them, on the real seed. |

**`tests/integration/staff/`**

| File | What it checks |
| --- | --- |
| `actions.test.ts` | The pilot list's Server Action, end to end without Next.js: who is let through to the pilot list, what a wrong argument comes back as, and which page is rendered again after a change. |
| `added-topics.test.ts` | Topics and subtopics waiting off Laura's main list, through the staff service and against a real (in-memory) database: the review for staff ("New topics" and "Subtopic pile"), adding to the list, the rename and the merge. |
| `ask-next-actions.test.ts` | The two Server Actions of "Who to ask next" on a blocker's own page, end to end without Next.js: "Ask in the next weekly email" and "Clear". |
| `blocker-controls.test.ts` | The two Server Actions behind the staff controls on a blocker's own page, end to end without Next.js: "Close blocker" and "Take down". |
| `blocker-page.test.ts` | A blocker's own page, `/staff/blockers/<blockerId>`, against a real (in-memory) database: who gets it, what staff read on it, and what everyone else is shown instead, and, since 11 Dec, what staff can do from it: "Who to ask next", "Mark as closed" and "Take down", as the page shows them before anything is pressed. |
| `dashboard-page.test.ts` | The dashboard page itself, `/staff/dashboard`, against a real (in-memory) database: who gets it, who gets the "New topics" and "Subtopic pile" sections, the pilot list and the links to a blocker's page with it, and what it never shows. |
| `dashboard.test.ts` | The staff dashboard's service against a real (in-memory) database: what Volta can read of every blocker, who may read it, and what it must never carry. |
| `flag-check.test.ts` | The daily flag check against a real (in-memory) database: one flag per blocker open 30 days, new topics in the same email, a weekly digest that did not run, who the email goes to, what it may say, and that nothing is told twice. |
| `launch-companies.test.ts` | Switching the launch companies on, against a real (in-memory) database: the founders of every company the OS holds under a launch name go on the pilot list, a second run changes nothing, and nobody else is touched. |
| `pilot-list.test.ts` | The pilot list against a real (in-memory) database: who may read it, who may change it, and that a change takes effect at once and deletes nothing. |
| `staff-blocker.test.ts` | A blocker's own page for the staff role, through its service and against a real (in-memory) database: Volta staff read a reply's words and a call offer's details, and nobody else does. |
| `staff-fixtures.ts` | Small helpers for the staff feature's database tests: the asker's taps on a reply and on a call offer, a recorded run of the weekly digest, and reads of the two tables the feature writes. |
| `staff-rows.ts` | Made-up dashboard rows for the unit tests of the staff feature's pure files and of its dashboard component (`tests/unit/features/staff/`). |
| `topic-actions.test.ts` | The three Server Actions of the "New topics" and "Subtopic pile" sections, end to end without Next.js: who is let through to add a topic to the main list, rename it or merge it, what a wrong argument comes back as, and which page is rendered again after a save. |
| `weekly-summary.test.ts` | The weekly summary for Volta against a real (in-memory) database: who it goes to, that it is sent once a week, what it says, that its numbers are the dashboard's, and what it must never carry. |

**`tests/integration/tidy/`**

| File | What it checks |
| --- | --- |
| `new-topic-offer.test.ts` | `readNewTopicOffer`: the proof that the tidy step offered exactly this new topic to exactly this founder. A new topic is the one part of a card that every other founder will see, and nothing of a preview is stored, so the page sends the offer back with the save. |
| `standin-after-topic-changes.test.ts` | The tidy step with the rule-based stand-in after Volta staff renamed or merged a topic a founder added. A real provider reads the whole current list with every request, so a renamed topic is just a topic to it. |
| `tidy-blocker.test.ts` | The tidy step against a real (in-memory) database and a scripted AI seam. |
| `tidy-fixtures.ts` | What the tidy step's database tests share: one made-up company whose names layer 1 must take out, answers in the shape the AI seam is asked for, and a logger that keeps its lines so a test can read them. |

**`tests/integration/topics/`**

| File | What it checks |
| --- | --- |
| `starting-topics.test.ts` | Loading the starting topic list against a real (in-memory) database: the list that ships with the code goes onto Laura's main list in its order, a second load changes nothing, and a list founders have already added to is never overwritten. |
| `topics.test.ts` | The topics feature against a real (in-memory) database: what each founder can read of the one shared list, the order it comes in, and that the server compares names the way the database does. |

## 10. Scripts and pictures

### `scripts/`

| File | What it is for |
| --- | --- |
| `db-reset.ts` | PROTOTYPE ONLY. `npm run db:reset`: rebuilds the local database from `supabase/` and the made-up dataset. The sequence, as the contract gives it, with one check put before the delete: 1. |
| `load-starting-topics.ts` | `npm run launch-topics [-- <file>]`: loads Volta's starting topic list into the database, once, before the first founder posts. |
| `run-job.ts` | `npm run job -- <name>`: runs one scheduled job by hand, once, and prints what it counted. `<name>` is `weekly_digest`, `reply_text_cleanup`, `flag_check`, `blocker_cleanup` or `staff_weekly_summary`. |
| `switch-on-launch-companies.ts` | `npm run launch-companies`: switches Founders Circle on for every founder of the launch companies, once, and prints what it found for each company. |

### `public/directory/`

6 made-up company logos (`logos/`) and 8 made-up founder pictures (`photos/`), all
drawn SVG files, shown on the Founder directory's company cards. Local sample data only: real
logos and photos come from Volta once its consent form is in place.
