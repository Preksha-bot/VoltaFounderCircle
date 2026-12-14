# Founders Circle: code review (version 1 handoff)

12 December 2026. A pull-request style review of everything in `founder-network/`, followed by
the fixes. For the Founder OS's maintainer and for Preksha.

## How it was done

- The code was read area by area (seven areas, about 55,000 lines of TypeScript and 6,600 of SQL),
  each against the team's written standards.
- Every finding rated Critical or Major was checked against the callers and the tests before it
  was accepted. Where a finding could not be confirmed it says **unconfirmed**.
- A fix that changes what the code does is marked **behaviour change**. Everything else keeps the
  same outputs for valid inputs.

**Result.** No Critical finding. Ten Major findings: eight fixed, two left open because they
need the real host or real volumes (B2 and P1 below). The Minor findings are listed with what was done
about each.

**What "Status" means**

| Status | Meaning |
| --- | --- |
| Fixed | Changed in this folder, with a test where the finding was a bug |
| Open: decision | A product or privacy choice. Not changed. Who decides is named |
| Open: integration | Depends on the real Founder OS, its host or real volumes. For the maintainer |
| Left | Looked at and left as it is, with the reason |

## What the review did not find

Worth saying, because it is most of the code:

- Every page calls a guard before it loads data, and every Server Action checks the person, the
  role and the input again.
- All SQL is parameterised. Row-level security is on for all 18 tables, every view is
  `security_invoker`, and all 16 owner's-rights functions pin `search_path` and qualify names.
- Reply and call-offer words reach only the two founders and Volta staff. No log line holds
  blocker text, names or addresses.
- The cap of 4, one sharing choice, one weekly email per founder and one outcome are each backed
  by a lock or a constraint in the database.
- HTML in emails is escaped. Tokens and the job secret are compared in constant time.
- Every file has a header comment, and all but three exported functions and types had a doc
  comment (the three are fixed; the 16 `metadata` exports of Next.js pages are left).
- No service, rule or repository function was longer than 60 lines. Only screen components were.

---

## 1. Bugs and correctness

| # | Severity | Where | What is wrong, and why it matters | Status |
| --- | --- | --- | --- | --- |
| B1 | Major | `features/jobs/service.ts`, `features/digest/service/weekly-job.ts` | A weekly run in which every hand-over to the email sender fails was recorded as `succeeded`. The flag check only looks for a succeeded run, so a whole week's email could be lost with no "weekly email has not run" flag | Fixed (behaviour change): a run with failures and nothing sent is recorded as `failed`, counts kept |
| B2 | Major, unconfirmed | `app/api/jobs/[job]/route.ts` | The whole weekly run happens inside one HTTP request, one founder at a time. The example schedule waits 5 seconds, so its history shows a timeout for a real run; a serverless host may stop the run midway and leave it `running` | Open: integration. Time a real run on the real host, then choose: answer at once and run in the background, or raise the timeout |
| B3 | Major | `supabase/migrations/0007`, `0020` | Taking a blocker down deletes its asks (`on delete cascade`). The helper's cap of 2 asks a month is counted from those rows, so a helper can get a third ask in a month | Fixed (behaviour change), on Preksha's decision of 12 Dec: migration `0024` keeps the ask when its blocker is deleted and empties only its link to the blocker. The kept row holds who was asked, when, and the answer; no word of the blocker and nothing that says which one it was. Open: how long such a row is kept (nothing deletes it today) |
| B4 | Minor | `lib/headline.ts` `cutToLength` | A last word that fits exactly was dropped (`'aaaa bbbb cccc'` cut to 10 gave `'aaaa…'`), and a long run with no space could be cut through the middle of an emoji | Fixed (behaviour change: a cut headline can keep one more word) |
| B5 | Minor | `.env.example` | Copying the file to `.env.local`, as its first lines say, stopped the app: `AI_SERVICE=claude` was set with no key | Fixed: the line is commented out like the other optional ones |
| B6 | Minor | `features/staff/schemas.ts` | Ids were checked with `z.uuid()`, every other feature uses `z.guid()` on purpose. A blocker with a valid id that is not version 4 opened a 404 from the dashboard's own link, and could not be closed or taken down by staff | Fixed |
| B7 | Minor | `features/staff/service/pilot-list.ts` | A founder the OS no longer knows could not be removed from the pilot list: the "is this a founder" check ran before removing too | Fixed |
| B8 | Minor | `features/help/components/HelpFactList.tsx` | A reply and a call offer can share an id, which looked like two list rows with the same React key | Not a defect on a closer look: the two lists are separate arrays, so their keys never meet. The keys are prefixed by kind anyway, as the neighbouring list does |
| B9 | Minor | `features/digest/service/weekly-job.ts` | The founder's address was looked up after the weekly claim row was written. A failed release left the claim, so the founder counted as "already sent" and the original error was hidden | Fixed |
| B10 | Minor | `features/digest/service/weekly-job.ts`, `features/matching/service.ts` | Two reads of the clock decide one run's week. A run that crosses midnight on Sunday saves asks under one week and sends for another | Fixed: the run passes its one "now" down |
| B11 | Minor | `features/blockers/components/use-update-submit.ts` | A co-founder closing a blocker while the monthly form is open made that form impossible to submit without a reload, which loses everything typed | Fixed: taps are sent only for blockers still open, and the form is refreshed on that refusal. Not checked in a browser. Open: the mirror case, a co-founder ADDING a blocker that needs a status while the form is open, still needs a reload |
| B12 | Minor | `features/blockers/card-state.ts` | The saved "anonymity" mark stayed the AI step's verdict on its own wording after the founder rewrote the card | Fixed (behaviour change): a card the founder reworded is saved as `not_checked`, a value the database already allows |
| B13 | Minor | `features/blockers/actions.ts` | Status, post and take-down refreshed only one page. It worked only because of a Next.js behaviour its own docs call temporary | Fixed: the network page, dashboard, monthly update and past blockers are refreshed |
| B14 | Minor | `features/jobs/service.ts` | If recording a finished job failed, a job that had done its work stayed `running` and the scheduler got a 503 | Fixed: logged, and the report is still returned |
| B15 | Minor | `features/tidy/answer-check.ts` | A "we took out" entry the AI wrote with a placeholder (`[name]'s employer`) was shown raw on the card | Fixed |
| B16 | Minor | `features/tidy/service.ts` | The answer check ran outside the `try`. A throw there would lose every box of one press of "Next", against the rule that the tidy step never fails for anything the AI does | Fixed: falls back to the founder's own words |
| B17 | Minor | `features/topics/topic-names.ts`, `0005_topics.sql` | Names were trimmed before white space was collapsed, so a name starting with a tab kept a leading space and a second "Sales" topic could get past the unique index | Fixed in TypeScript and in migration `0023` |
| B18 | Minor | `features/matching/staff-picks.ts` | `token in ERROR_CODES` also accepts inherited keys such as `constructor` | Fixed (`Object.hasOwn`) |
| B19 | Minor | `ui/TextArea.tsx` | The character counter could read "0 / 2000" over a box the browser had restored text into | Open: unconfirmed. Reasoned from the code, not seen in a browser; the fix needs a browser to check |
| B20 | Minor | `features/help/service` | A call offer with no details row threw and took down four pages; the same state for a reply shows "no longer available" | Fixed (behaviour change: the page shows the existing "missing" line) |
| B21 | Minor | `features/help/service/asker-side.ts` | The asker's four taps (This helped, Talk more, booking, Did you talk) still work after the blocker closes, by a direct request or a page left open | Open: decision (Preksha). Decide whether taps stop at close; then enforce it in the service and the two row rules |
| B22 | Minor | `features/help/service/asker-side.ts` | "Talk more" is recorded, and shows the asker to the helper, even when the helper's contact detail has since been removed and nothing opens. A test pins this as intended | Open: decision (Preksha). It is the case the 11 Dec rule set out to prevent |
| B23 | Minor | `features/help/service/helper-side.ts` | A contact detail typed in the reply form is saved to Settings even when the reply itself is then refused (two transactions) | Open: decision. Say so on screen, or save both in one transaction |
| B24 | Minor | `features/staff/service/flag-check.ts` | The flag email says "the weekly email has not run" for the Tuesday before go-live, and after the off switch was on over a Tuesday | Open: decision (Preksha). A test asserts today's rule |
| B25 | Minor | `features/staff/service` | The flag and summary emails are claimed before they are sent. A crash between the two, or a bug while the email is being put together, loses that email for good (blockers come back in the weekly round-up; a missed-email flag does not) | Open: decision. At-most-once by design; a "delivered" stamp would make it retry |
| B26 | Minor, unconfirmed | `features/matching/service.ts` | Two weekly runs overlapping could each plan from different facts and both save, giving a helper a third ask. Nothing in the database enforces the ask caps | Open: integration. One transaction with an advisory lock; needs a two-run test |
| B27 | Minor, unconfirmed | `0008`, `0020`, `0021` | Three lock-order gaps since take-down deletes blockers (reply against take-down; staff naming a founder against the weekly run or a close). Postgres would abort one side; no bad data | Open: integration. Needs two connections on real Postgres to confirm, then one line in `check_help_is_allowed` and a blocker-first lock for staff |
| B28 | Minor | `features/board/repository.ts` | Find help loads the newest 500 answers and filters in the browser; past 500, older answers on a topic are silently missing | Open: integration (not reachable at pilot size) |
| B29 | Minor | `0006_blockers.sql` | `blockers.removed_items` had no size limit; every other founder-supplied text has one | Fixed in migration `0023` |
| B30 | Minor | `lib/signed-token.ts` | An invalid date as "now" let an expired link through; an invalid expiry made a token that can never be read | Fixed |
| B31 | Minor | launch companies (added today) | The name was compared differently in TypeScript and in SQL, and two OS companies sharing a launch name were merged silently | Fixed: one rule in both, and the run reports when two companies share a name |
| B32 | Minor | `features/staff` components | The "Added" and "Merged" lines after a topic change are probably never seen, because the card they sit on is removed by the same refresh | Open: unconfirmed, needs a look in the browser |
| B34 | Major | `supabase/migrations`, `src/prototype/seed` | Found on 12 Dec while writing the removal checklist. The starting topic list reaches a database only through the local seed, which is removed at integration. A real project starts with an empty `network.topics`, and every blocker is filed under a topic | Fixed, on Preksha's go-ahead of 12 Dec: `npm run launch-topics` loads `supabase/starting-topics.csv` (26 subtopics and "Something else") into the main list, checks the file first, and is safe to repeat. Open: Laura confirms the list to launch with (`HANDOFF.md`, section 6) |
| B33 | Minor | `shell/components/UpdateFormActions.tsx` (stand-in) | Save and Submit can run together | Left: stand-in page, removed at integration |

## 2. Performance

Nothing here is slow at pilot size (about 80 founders). Each entry gives the cost before and after.

| # | Severity | Where | What, with the cost | Status |
| --- | --- | --- | --- | --- |
| P1 | Major at scale | `features/staff` dashboard | The dashboard reads every blocker, outcome and help fact on each load and sends every row to the browser, where the search runs. O(all rows) per view, growing for ever, because solved blockers are kept | Open: integration. Counts in SQL, paging and a server-side search; or, as a first step, open blockers plus the last N days |
| P2 | Minor | `lib/format.ts` | A new `Intl` formatter was built on every call, the costly part. O(n) constructions for a list of n rows; now O(1), kept in a map per time zone and style | Fixed |
| P3 | Minor | `features/matching/rule.ts` | Each blocker scanned every been-there record and normalised two topic names per pair: O(B·R·L). Names are now normalised once per topic: O(T + B·R) | Fixed |
| P4 | Minor | `features/help/service/facts.ts` | All facts were rescanned for each blocker: O(B·(R+C)). Grouped once: O(B+R+C) | Fixed |
| P5 | Minor | `features/staff/service/flag-check.ts` | A list scan inside a filter, O(n·m), and the email rebuilt per recipient, O(S·n). A set and one build: O(n+m) and O(n) | Fixed |
| P6 | Minor | `features/staff/repository.ts` | The topics waiting for review aggregated the whole blockers table: O(B log B) per load. Lateral joins on the topic index: O(W·log B) | Fixed |
| P7 | Minor | `0012_help_text_cleanup.sql` | The daily clean-up joins long-closed replies again each day | Left: the delete is driven by the text rows that remain, which the clean-up itself removes, so the repeat work is small. Skipping stamped rows would also skip a text that somehow outlived its stamp |
| P8 | Minor | `features/tidy/guardrails.ts` | One regular expression compiled per taken-out value on every call: parts × values compilations per answer. Now one per unique value per answer | Fixed |
| P9 | Minor | `app/(os)` layout and pages | The been-there count runs twice per request (menu and page); two independent loads on the dashboard run one after the other | Open: integration. Both sit in the stand-in OS pages, and the local database runs one statement at a time, so nothing is gained here. In the real OS: load the two in parallel and cache the count per request |
| P10 | Minor | `connections/types.ts` | The email port looks up one recipient at a time, so the weekly run makes one lookup per founder: O(R) round trips where one would do | Open: integration. Add `findRecipients(ids)` when the real sender's adapter is written |
| P11 | Minor | `features/matching/repository.ts` | The weekly run reads every ask ever sent: O(all asks). It needs this month's asks and each helper's last one | Open: integration. The query now also returns asks kept without a blocker (B3), which the cap needs; narrow it to this month and each helper's last ask when volumes call for it |
| P12 | Minor | `features/help/repository.ts` | "Help you've given" has no limit; the weekly reads filter `replies` and `call_offers` by date with no index | Open: integration. Add at about 10,000 rows |
| P13 | Minor | `0006`, `0017` | Two owner's-rights functions run once per row or aggregate a whole table per call (`asker_has_network`, `answer_helpful_counts`) | Open: integration |

## 3. Security and privacy

| # | Severity | Where | What is wrong, and why it matters | Status |
| --- | --- | --- | --- | --- |
| S1 | Major | `app-context/return-to.ts` | Open redirect. The check looked at the address as written and returned it after dot segments were removed, so `/.//evil.example` came back as `//evil.example`, which a browser opens as another site | Fixed, with the three inputs added to the test |
| S2 | Major | stand-in sign-in, `/prototype/*` | Nothing stopped the stand-ins on a deployed copy. With `NODE_ENV=production` and the secrets set, anybody could sign in as anybody (staff included), read every kept email and press "Reset data" | Fixed (behaviour change): in production the three pages answer "not found" and their actions refuse, unless `ALLOW_STANDINS=true` |
| S3 | Major | `features/tidy/guardrails.ts` | A link holding an email address kept its host and path: `https://wardline.com/invite?email=a@b.com` went to the AI, and onto a fallback card, as `https://wardline.com/invite?email=[email]`. That can name the company behind a no-name share | Fixed: overlapping finds are joined, so the whole link goes |
| S4 | Minor | `features/tidy/service.ts` | `"Will is right. I told Will so."`: the second "Will" was taken out, the first (a sentence start) was not, although the text had just shown it is a name. The fallback card kept it | Fixed (behaviour change: a second pass takes out the names the first pass found) |
| S5 | Minor | `lib/errors.ts` | A database error message was logged as it came. Ours are one-word tokens, but the OS's own triggers use the same error code and may quote a name or an address | Fixed: only a token-shaped message is read |
| S6 | Minor | `connections/ai/claude.ts` | The SDK's log level came from an environment variable; at `debug` it prints the request, which is an unfinished blocker | Fixed: pinned to `warn` |
| S7 | Minor | `features/digest/service.ts`, staff emails | The sender's free-text reason for a failed send was logged. A real sender's reason often quotes the address | Fixed: the closed-set result kind is logged |
| S8 | Minor | `features/help/schemas.ts` | The reply endpoint accepted booking and video links for Settings that no form sends | Fixed: only the email address and Slack member id, which the forms send, are passed on |
| S9 | Minor | `connections/ai/word-rules.ts` | The check that defuses a typed closing mark missed one written with an attribute (`</founder_text x>`) | Fixed |
| S10 | Minor | `features/board` images | Logos and photos load from any https host the OS holds, which then sees each viewer's address and referrer | Fixed: `referrerPolicy="no-referrer"` |
| S11 | Minor | `0006_blockers.sql` | `asker_has_network()` kept answering for a closed shared blocker, a small aid to working out who posted a no-name card | Fixed in migration `0023` |
| S12 | Minor | `0009_outcomes_and_answers.sql` | A founder could choose the id of their own outcome, including a time-ordered one, and that id is readable by all | Fixed in migration `0023` |
| S13 | Minor | several migrations | Internal helper functions (`lock_topic_list`, `mark_update_submitted`, `save_new_blocker` and three more) can be called directly by any signed-in person. Not reachable while only the server talks to Postgres | Open: integration. Before the schema is exposed through Supabase's API, move them out of the exposed schema |
| S14 | Minor | `next.config.ts` | No security headers (framing, content type, referrer) | Open: integration. Normally the host's own configuration |
| S15 | Minor | `lib/signed-token.ts` | Email links are signed with one secret and no key id, so changing the secret breaks every link already sent (valid 90 days) | Open: integration. Accept the current and the previous secret |
| S16 | Minor | `features/blockers` | The month of a monthly update comes from the browser and is only checked for its shape | Open: integration. Compare with the month the OS says is open |
| S17 | Minor | `features/blockers/actions.ts` | No limit on how often one person can press "Next", and each press calls the AI service (cost only) | Open: integration |
| S18 | Minor | `features/digest/email.ts` | In the plain-text email a headline holding a web address is turned into a link by mail apps. The HTML side is escaped | Open: decision. Refuse addresses in headlines, or break them in the email |
| S19 | Minor | `features/tidy/guardrails.ts` | Links are recognised by 14 endings: `bit.ly/x` and `t.me/name` are not taken out. Company names are matched whole, so "Wardline Health" is missed when the OS holds "Wardline Health Inc." | Open: decision, after a look at real company names |
| S20 | Note | launch companies | Ten real company names are now in the code (`launch-companies.ts`), by Preksha's choice on 12 Dec. Tests and the demo data stay made up | Left, as decided |
| S21 | Note | staff dashboard | A coach sees Only-Volta blockers (headline, founder, company) on the dashboard, by design and tested. While the off switch is on, staff cannot take a blocker down either | Left. Worth confirming with Laura |

## 4. Readability and structure

| # | Where | What | Status |
| --- | --- | --- | --- |
| R1 | whole folder | Tests sat beside the code under `src/` and in `tests/`; the AI service test lived in the app's folder | Fixed: every test is under `tests/` (`unit`, `integration`, `dataset`, `support`); the AI service test is removed |
| R2 | `features/help/repository.ts` (1,288 lines) | One file for six groups of statements | Fixed: a `repository/` folder, one file per group, same exports |
| R3 | `features/blockers/service.ts` (1,066), `features/digest/service.ts` (585) | Each held several use cases marked off by banner comments | Fixed: `service/` folders, one file per part, same exports |
| R4 | five features | The same "did the database refuse this" check and its `42501` constant, five times | Fixed: `isNotPermittedError` in `src/lib/errors.ts` |
| R5 | `features/staff/service` | `staffOnly()` four times, `byCompanyThenName` twice, one row shape under two names | Fixed |
| R6 | `features/help/input-rules.ts` | Zod error messages used as control flow: a second schema per time, then the first message looked up in a list | Fixed: plain ordered checks |
| R7 | digest and email routes | `STOP_ACTION = 'stop'` declared four times | Fixed: exported once |
| R8 | screen components | Screen components of about 100 lines and more: `CardTopicLine` (150), `BlockerStatusPanel` (138), `PilotListEditor` (122), `ContactDetailsForm` (99), `StaffBlockerControls` (99), `StaffAskNextForm`, `ReplyForm` and `CallOfferForm` (one send routine written twice), `FindHelpSearch` | Fixed: each is split into smaller parts or a hook, one per file. The rest (60 to 100 lines, mostly markup with small handlers) are left: splitting them further would scatter one screen over several files for no gain |
| R9 | `features/tidy/copy.ts`, `types.ts`, `features/blockers/errors.ts` | Three doc comments had drifted onto the wrong export | Fixed |
| R10 | several | Stale comments: "three" jobs (five), "The day (UTC)" (it is the Atlantic day), "Newest first" (oldest first), a component name that does not exist | Fixed |
| R11 | `features/help` | A closed set declared in `copy.ts`; "typed" in the names of times that are picked since 27 Nov | Fixed for the set. Left for the names: a rename across 20 files with no gain in behaviour |
| R12 | `features/board` | `searchSharedAnswers` and its SQL are called only by tests since 30 Nov | Open: integration. Remove it and move its seven tests to `listAnswersForFindHelp` |
| R13 | routes | Page addresses are written as constants in about 15 files | Open: integration. One `routes.ts` would make mounting under another prefix a one-file change; best done by whoever knows the OS's routes |
| R14 | comments | Comments cite working documents that are not in this folder (`docs/database.md` 77 times; `ASSUMPTIONS`, `CONTRACTS`, `ARCHITECTURE`) | Open: decision (Preksha). Add `docs/database.md` to the handoff; it holds the lock order and the pre-exposure list |
| R18 | handoff plan | The plan said to delete "every `standin-*.ts`" and the local database client at integration. The test suite builds its in-memory database from them and runs on the AI stand-in, so that would have broken about 200 test files | Fixed: `HANDOFF.md`, section 10, lists what is replaced, what is deleted, which tests go with each stand-in, and what stays for the tests only |
| R15 | `supabase/migrations` | Eleven objects are defined in one file and fully redefined in a later one | Open: integration. Squash before the first real apply, or add "superseded by" notes |
| R16 | `supabase/migrations` | Three conventions for "caller may not" (`42501`, `staff_only`, `founders_only`); `sharing_log.event = 'taken_down'` now means "closed" | Open: integration |
| R17 | `app/(os)` | The same "not available" block in eight pages, with no page heading | Fixed for the repeat: one `NotAvailableNotice`. The heading is left: it needs wording nobody has written |

## 5. Error handling and logging

| # | Severity | Where | What is wrong, and why it matters | Status |
| --- | --- | --- | --- | --- |
| E1 | Major | `app-context/unexpected-failure.ts` | An unexpected failure was logged as `errorKind: "TypeError"` and nothing else: no place. The helpers swallow the throw, so nothing else prints it | Fixed: the first stack frames are logged (function and file position, never the message) |
| E2 | Major | help and blockers saves | A database "not permitted" (`42501`) became "You cannot do that" with no log line. On a database still being connected that is a missing grant or row rule: every "Send reply" would fail politely and leave no trace | Fixed: one warning line with the operation and the code |
| E3 | Minor | `features/jobs/service.ts` | A failed job was logged with the error's kind only | Fixed: the database rule and code are added |
| E4 | Minor | `lib/logger.ts` | A field named `event`, `level` or `at` could replace the line's own | Fixed |
| E5 | Minor | `app-context/index.ts` | If closing the database failed during a failed start, the first error was lost | Fixed |
| E6 | Minor | staff emails | A staff member with no address, or a failed send, only raised a count | Fixed: one warning line with the person's id and a closed-set reason |
| E7 | Minor | `lib/errors.ts` | A foreign-key refusal (`23503`), now possible since take-down deletes blockers, came back with no rule name | Fixed: the constraint name is read, so the log names it. Open: mapping it to "no longer there" per feature goes with B27 |
| E8 | Minor | `action.ts`, `route.ts` | The request id is logged and never shown, so "Something went wrong" cannot be matched to its log line | Open: integration |
| E9 | Minor | `connections/ai/claude.ts` | A revoked key, a rate limit and an overload all log the same error kind while every card silently falls back | Open: integration. Give the errors a safe code |
| E10 | Minor | error and not-found pages | These files import the stand-in shell, which is removed at integration; `retry` needs Next.js 16.3 or later | Open: integration. The host's own error pages take over |

---

## 6. What changed, and what did not

### Behaviour changes (everything else gives the same outputs as before)

Each is a bug fix or a safety default. None changes wording on a screen.

| # | What now happens | Finding |
| --- | --- | --- |
| 1 | In production the made-up sign-in and the two local tools answer "not found" and their actions refuse, unless `ALLOW_STANDINS=true`. `npm run dev` is unchanged | S2 |
| 2 | An address such as `/.//evil.example` in `returnTo` falls back to the dashboard | S1 |
| 3 | A link that holds an email address is taken out whole before text goes to the AI or onto a fallback card. Side effect: `a@b.example/pay` becomes one `[email]`, and two known names that overlap become one `[name]` | S3 |
| 4 | A name the text itself shows to be a name is taken out wherever it stands with the same capitals, sentence start included. Cost: in "May I ask? I told May so." the first "May" goes too, as it already did when the AI answered | S4 |
| 5 | A weekly run with failures and nothing sent is recorded as `failed` (counts kept); the job address answers 500 for it and the flag check reports the week as missed | B1 |
| 6 | A job whose result cannot be recorded still returns its report (no 503) | B14 |
| 7 | A founder the email sender has no address for gets no weekly claim row; a failed release of a claim is logged and no longer hides the first error | B9 |
| 8 | A cut headline keeps a last word that fits exactly, and is never cut through an emoji | B4 |
| 9 | A card the founder reworded is saved with `anonymity: 'not_checked'` | B12 |
| 10 | Staff pages and actions accept any valid id, not only version-4 ones. Staff can remove from the pilot list a founder the OS no longer knows | B6, B7 |
| 11 | A call offer whose details are missing shows the existing "missing" line where it used to fail the page. "Talk more" on a reply whose helper the OS no longer knows answers "not found" and records no tap | B20 |
| 12 | A name with a tab or line break at its ends is tidied fully, in the app and in the database (migration `0023`) | B17 |
| 13 | Migration `0023`: the "We took out" list is limited to 20 entries and 2,000 characters; `asker_has_network()` answers for open blockers only; an outcome's id cannot be chosen by the caller | B29, S11, S12 |
| 13a | Taking a blocker down, or the six-month clean-up, no longer deletes the asks about it: each stays without its link to the blocker, so the helper's cap of 2 asks a month still counts it (migration `0024`) | B3 |
| 14 | An expired or unreadable date can no longer let an email link through; a token with an invalid expiry is refused at signing | B30 |
| 15 | After a status, a post or a take-down, the network page, dashboard, monthly update and past blockers are refreshed. A monthly form sends status taps only for blockers still open | B11, B13 |
| 16 | A bug while the flag email is being put together now fails the run loudly; it used to count as a failed send | P5 |
| 17 | Log lines. New: `help.database_refused`, `blockers.database_refused`, `job.result_not_recorded`, `digest.claim_not_released`, `digest.run_finished`, `staff.flag_email_not_sent`, `staff.summary_email_not_sent`, `help.details_missing`. `action.failed`, `route.failed` and `render.failed` gain `location`; `job.failed` gains `cause`, `databaseRule` and `sqlState`; `digest.hand_over_refused` carries `status` where it carried the sender's free text. A database message that is not a one-word token is no longer logged | E1 to E7, S5, S7 |
| 18 | The tab count on "How can I help?" is read to a screen reader as the same sentence as the menu badge, not as a bare number | accessibility |

### Structure (no change in behaviour)

- Every test moved under `tests/` (`unit/` mirrors `src/`). `ai-test/` and its package removed.
- Three large files became folders with the same exports: `features/help/repository/` (7 files),
  `features/blockers/service/` (7), `features/digest/service/` (4).
- Ten long screen components split into smaller parts or hooks: 10 new small files.
- Shared helpers in place of copies: `isNotPermittedError`, `sqlStateOf` and `errorLocation` in
  `src/lib`; `staffOnly`, `toTopicRef`, `founder-order.ts` in the staff feature; `STOP_ACTION` in
  the digest feature; `NotAvailableNotice` in `src/ui`.
- Added: the launch companies (`features/staff/launch-companies.ts`,
  `scripts/switch-on-launch-companies.ts`), the starting topic list and its loader
  (`supabase/starting-topics.csv`, `features/topics/starting-list.ts`,
  `scripts/load-starting-topics.ts`), the stand-in gate (`app-context/standins-gate.ts`),
  migrations `0023_review_corrections.sql` and `0024_asks_outlive_their_blocker.sql`.

### Left as it was, on purpose

- The 16 `metadata` exports of Next.js pages have no doc comment: the name is the framework's.
- The on-screen wording. No string in any `copy.ts` was changed.
- Migrations `0001` to `0022`. Corrections went into two new files.
- Comments still cite the working documents by name (`ASSUMPTIONS`, `CONTRACTS`, `docs/database.md`),
  which are not in this folder (R14).

### Checked, and not checked

Checked, in this folder, with `npm run check` after the last change:

- Types (`tsc`, strict): no error. Lint (ESLint, no warning allowed): clean. Format: clean.
- Tests: 4,243 passed in 233 files. Before the review there were 4,031 in 216 files (the 4,079
  of 11 December less the 48 of the removed AI service test). No test was deleted; a few that
  pinned something this review changed on purpose were updated (the log lines, the failed
  weekly run, the tab count, the launch list).
- Production build: clean. The three stand-in pages are rendered per request, so the
  `ALLOW_STANDINS` gate reads the running server's settings.
- Each area's fixes were also run against that area's tests as they were made.
- In the browser, on the local run with made-up data: sign-in; the network page and its tabs;
  adding a blocker (Next, the card, "Change" with both lists and "Something else", Submit); the
  blocker's own page ("Still stuck", the take-down warning); the staff dashboard with its number
  tiles; taking a founder off the pilot list and putting them back. No error in the browser or
  on the server.

Not checked:

- The other screens were not opened in a browser after the changes: the reply and call-offer
  forms, Settings, Find help, the monthly update form, a blocker's staff page, the emails. Their
  split components are covered by their tests only.
- Nothing has run against the real Founder OS, a real Postgres server or a real email sender.
  The local database has one connection, so no finding about two things happening at once (B26,
  B27) could be reproduced or ruled out.
- The launch companies command was run once on the empty local database, where it correctly
  reports all ten as not found. It has not met a database that holds them.
- The topic list command was run on a fresh local database (27 added; a second run added
  none; a missing file and a malformed file were each refused with one line). It has not run
  against a real Postgres server.
