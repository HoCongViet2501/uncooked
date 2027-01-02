# Decisions

Short log of decisions: date, decision, reason. Newest first.

## 2027-01-01 — Redesign of the web app and the extension pages

| Decision | Reason |
|---|---|
| The look comes from the pass of a kitchen: tasks are slips on a steel rail, the bar on top is dark, the ground is steel grey | The pages were white and grey, every block weighed the same, and the next task did not stand out |
| Colours are named by their job in `apps/web/src/styles.css` (ground, surface, accent, danger, …), each with its dark value; Tailwind's own palette is switched off | One place to change the look, and a dark theme without a second set of classes. Blue is for what can be pressed, red only for debt, violations and errors, green only for work that passed |
| The extension pages repeat a few of these values in `pages.css` and are always dark | They have no Tailwind, and a shared package for ten values is not worth it |
| New dependency `@fontsource-variable/archivo` in web and extension (SIL OFL 1.1, files served by the app itself) | One family with Vietnamese and a width axis gives both headings and text. Nothing is loaded from a font service, so no third party learns of a visit. The policy of the release allows `font-src 'self'` |
| Rules, roles and ids stay as they were. New to read: "Step x of 7", the name of the app on every page, and the tagline where somebody arrives. On the goal page the way back now stands above the form, as on the other steps | This is a change of looks, not of behaviour |

## 2026-12-28 — First deployment

| Decision | Reason |
|---|---|
| The Workers are called `app` and `api`, on the account's subdomain `uncooked.workers.dev` | The address is `<worker>.<subdomain>.workers.dev`, and `uncooked-web.uncooked` said the name twice. Chosen before the first deployment, because sign-in and the extension are tied to the address |
| The Supabase project made for M0 is used for the release | It exists, is on the free plan, and only two projects may run at once |

## 2026-12-27 — M15c release (provisional, taken during the overnight run)

| Decision | Reason |
|---|---|
| Nothing is deployed and no account is opened; M15c only makes a release possible | Accounts, domains and publishing are the owner's |
| The Chrome Web Store asks for a one-time registration fee, so the listing is only written down. Until the owner decides, the extension is installed unpacked | No step may cost money |
| A release build stops when an address is missing, is not https, or points to this machine, and the web build also without a contact address | A build with the defaults of a developer looks fine and talks to nobody |
| The store build has no `key` in its manifest; every other build keeps it. `build:unpacked` is a release for people who load the folder | The store gives its own id. The web app learns it through `VITE_EXTENSION_ID` |
| The web app is hosted as static assets of a Worker, with the single-page fallback | Free and unlimited requests, the same account and tool as the API. `/exit` and `/privacy` have to open by address |
| Security headers, with a content security policy built from the addresses of the release | The app shows text of users and of an AI. The policy allows scripts of the app only, and no frames |
| At most 30 AI calls per user and UTC day in onboarding (`ONB-18`); calls for grading have their own limit (`VER-13`) | The free quota is shared by everybody, and every "try again" cost a call. A full onboarding needs about 5 to 10 |
| The count is one row per user and day, raised before the call | Two tabs at once cannot pass the limit. A call that fails counts too: it used quota |
| No Sentry and no PostHog for now; the logs of Workers are turned on (free plan, a daily cap, kept for days), but without a line per request | Both would be new receivers of user data, would make the privacy page wrong, and need accounts. The numbers of plan §22 can be read with SQL |
| Review: the migrations grant `service_role` its rights on every table, also on later ones; the local stack no longer grants them by itself | Hosted projects made since 2026-05-30 grant nothing on new tables, so the API would have failed on every call. Local and CI runs hid it |
| Review: an unexpected error is a logged 500 with a code (`INTERNAL`), also for the plain objects that supabase-js returns | Before, such a request ended without an answer that the browser may read and without a line in the log. The web app still tries again after a 500 |
| Review: the browser test of a release builds into its own folder, and `deploy:release` always builds first | The test left made-up addresses in the folder that gets deployed |

## 2026-12-27 — M15b privacy page and account deletion (provisional, taken during the overnight run)

| Decision | Reason |
|---|---|
| Deleting works at any time, also with debts and in a lockdown, and takes the discipline record and running locks with it | The plan promises that everything goes (§20). It is a way out of a lockdown, but one that costs the whole history |
| It asks for a typed phrase, not for a new sign-in | The same as ending a contract. A mail link for every try would be a second way to get stuck |
| The user first, then the files (changed after the review; it was the other way round) | If deleting the user fails, nothing is lost. Files that stay behind belong to nobody, and the daily job removes them |
| The daily job removes every file without a row, after 24 hours | One rule covers deleted accounts, uploads that were never handed in, and uploads that arrive after the deletion (the signed address lives two hours) |
| No mail says that the account is gone | The address is deleted with it |
| The file lists come from SQL functions, not from the Storage API | Its list is not recursive, and it would take one request per folder |
| The privacy page is text in `packages/voice`, plain and not in the voice of the persona | It has to be exact. It must be readable without signing in and when the API is down |
| Review: only the server can say that an account is gone (`USER_GONE`) | The page also believed an expired session or an outage of the sign-in service, and said "deleted" while everything still existed |
| Review: when the sign-in service does not answer, the API answers 500 and not 401 | 401 signs the web app out. This holds for every route |
| The sign-in log of Supabase may keep the address after a deletion; the privacy page says so | It is not ours to delete row by row. The release guide (M15c) turns that log off |
| The contact address is a build variable (`VITE_CONTACT_EMAIL`); without it the page shows no contact | The repo is public and the owner's address is private. The release check that demands it comes with M15c |

## 2026-12-27 — M15a end-to-end run (provisional, taken during the overnight run)

| Decision | Reason |
|---|---|
| M15 is split; M15a is one end-to-end run in CI: real Supabase, real Worker, built web app and extension in Chromium | Every part had tests, but only with stand-ins for the others. The local stack hung this night, and CI starts one for free |
| One long serial story with one user, not many small tests | Onboarding takes most of the time, and every later step needs a signed contract |
| Days pass by moving all stored rows of the user into the past | The clocks of Postgres, the Worker and the browser stay real. A clock that can be changed would be test code in production |
| The Worker under test is a wrapper (`apps/api/e2e/worker.ts`) that sends every host except Supabase to a stand-in | No real quota, account or mail is used, and `src/` has no switch for tests |
| The stand-in AI refuses to plan a day, so the plan comes from the template | It also covers the path without any AI |
| The user lives in a zone where it is late morning; one step moves the shift of that day to now | Nothing depends on the hour at which CI runs, and the locks of a shift are still seen |
| The run refuses a database with other active contracts, unless `E2E_SHARED_DB=1`; CI drops the seed first | The crons work on the whole database. They would settle the days of other users, and could end their contracts |
| Review: after an action of the user the site is visited without a sync asked for by the test | Otherwise nobody would notice if the web app stopped telling the extension |
| New workspace package `e2e`; no new third-party dependency | It needs the web app, the API and the extension at once |
| CI reserves the ports 54520 to 54530 | Linux hands them out to outgoing connections, and then `supabase start` fails at random |

## 2026-12-27 — M14b weekly report (provisional, taken during the overnight run)

| Decision | Reason |
|---|---|
| The report is made in the first hourly run after Sunday was settled, not on Sunday evening | Until midnight tasks can still pass, and debts are only known after settling |
| Speed is counted in hours of worked windows, not in tasks (plan §19 says tasks) | The estimate of the goal is in hours, and `JOB-02` already measures progress that way. Tasks differ in length |
| The forecast uses the middle of the estimate | One date is wanted. It is the same middle that decides between "enough" and "tight" (`FEAS`) |
| Without speed the report says "at this speed never" and gives no date | A date years away looks precise and is not |
| Leisure time is what the extension counts for the daily budget; `usage_daily.distraction_minutes` stays unused | Only one measure exists. It counts blocked sites, not all browsing |
| Only numbers are stored, not the sentence | The text follows the language the user picks later |
| Progress against the roadmap (plan §19) is not in the report | Nothing records that a week of the roadmap is finished, and guessing it from task titles would be made up |
| A task that replaced a failed one counts for the day the first one was given, in the report and in `JOB-02` | It is the same piece of work, and a debt that is paid late counts that way too. Counted on its own date, it could stand in for a task of that day that is still open |
| No report by email | Plan §16 calls it optional. The free quota belongs to the last warning, and a weekly mail would need a way to turn it off |
| The report needs an active contract to be opened | Only the record stays open without one (`OUT-06`) |

## 2026-12-27 — M14a exits and email (provisional, taken during the overnight run)

| Decision | Reason |
|---|---|
| M14 is split: M14a exits and sending email, M14b weekly report, forecast and time mirror | Two PRs that can be read. The exits are the ones that must not be wrong |
| Removing the extension from one of several browsers does not end the contract while another one reported within 72 hours (`EXIT-02`) | Ending cannot be undone, and the other browser still enforces. The same measure as for silence (`JOB-04`). Before, any uninstall ended it |
| Opening `/exit` always forgets that browser and both its tokens (`OUT-04`) | The address stays in the browser history. It could end a contract that is signed later |
| Ending is always possible, also with debts or in a lockdown | Plan §2: giving up is the user's right. A lockdown belongs to the user, so signing again does not escape it |
| The phrase to type is short and accepted in every language of the app | It proves intent, nothing else. The language can change in another tab |
| Record and debts stay visible without a contract (`OUT-06`) | The record outlives contracts (`BOARD-05`), but nobody could open it |
| Email through Resend's HTTP API with `fetch`, no SDK | One request. Free plan: 100 a day, 3,000 a month (its docs, read 2026-12-27). Whether sign-up asks for a card is not stated; if it does, do not enter one |
| `EMAIL_API_KEY` and `EMAIL_FROM` are optional; without both nothing is sent | No account exists yet. Without a verified domain Resend only delivers to the account owner's own address |
| Email goes out in the hourly run, after the watchdog, at most 10 per run | The five-minute run has no subrequests left on the free plan |
| No limit on tries, only on age: 23 hours (`OUT-09`, `OUT-10`) | The free quota resets once a day. The provider remembers an idempotency key for 24 hours |
| Review: a browser that goes while another one stays also raises the revision (`OUT-03`) | Two browsers removed at the same moment each saw the other one, and the contract went on without any |
| Review: no last warning to a user who signed again meanwhile (`OUT-07`) | "The contract is over" would be read as the new one |
| Review: a lost answer is shown as unknown, not as failed | Ending is stored before the answer; "not ended" would often be false |
| Review: the last warning says "said once" only when it is final | The page before ending can be opened as often as one likes |
| A browser that was removed offline still counts as another browser for 72 hours; left as it is | Nobody can tell it from one that is switched off. The page names when it last reported |
| A mail that hits the provider's per-second limit waits an hour | Mails go out one by one, so 10 a second is hardly reached |
| The address comes from `auth.users` through one small `security definer` function, and only if it is confirmed | Nothing copies addresses into our tables, and nobody gets mail because someone else typed their address |

## 2026-12-27 — M13b contract pages (provisional, taken during the overnight run)

| Decision | Reason |
|---|---|
| All routes under `/contract`; the plan's `/contracts/:id`, `/lockdowns` and `/rest-days` are dropped | A user has one active contract, so an id would only be one more thing to check |
| Goal and playbook cannot be edited (`TERM-05`) | Roadmap, materials, placement and estimate hang on them. The rule in core stays (`CHG`) |
| The roadmap is not stretched when the deadline moves | The planner stays on the last phase when the roadmap is over. Stretching a roadmap under way would send the user back |
| The form edits the terms with every pending change in force, and sends all of them back with a version (`TERM-02`) | Core compares with exactly these terms. The version stops a second tab from undoing the first |
| Preview is a call to the API, always before sending (`TERM-03`) | Dates of three days ahead and the feasibility need the server's clock and data |
| A change that makes the goal infeasible is shown, never refused | `CHG-05`. Refusing would lock a user into hours they cannot keep |
| The blocklist is edited as sites, not as presets | A change is stored per domain (`CHG`); taking one site out of a preset must be possible |
| The profile gets the new time zone at once, the zone in force comes from `timezone_changes` (`TERM-10`) | No job is needed to update the profile, and the question on the page stops |
| Time zones are compared by their offsets over a year, not by name (`TZ-03`) | Chrome says `Asia/Saigon` where the profile says `Asia/Ho_Chi_Minh` |
| At most 20 change records in 24 hours (`TERM-07`) | Terms are never rewritten (M13a), so each record is read again at every sync |
| A sick day asks once more before it is stored; so does a lockdown | Neither can be taken back |
| Review: switching to allowed sites only waits for its sites (`CHG-12`) | The switch is a tighten and new sites are a relax, so every first switch would have closed all sites in working hours for 72 hours |
| Review: allowed sites cannot be removed while that mode still holds and is on its way out (`WHITELIST_IN_USE`) | The same harm in two steps |
| Review: sending needs the code of the preview (`PREVIEW_STALE`) | At midnight, or when a pending change lands, the same form would store something else than what was read |
| Review: a rest day is at most 365 days ahead, and a cancelled one is deleted (`REST-11`) | Every settlement reads these rows; without a bound a user could make their own settlement fail |
| Review: a rest day whose day is planned cannot be cancelled (`REST-08`) | After a move west the new day exists before its midnight; the day would stay free and its slot come back |
| Far west, then far east within a month can create hours without tasks; left as it is | §16 allows two changes a month, and the server cannot know where a user is |

## 2026-12-27 — M13a hourly jobs and outbox (provisional, taken during the overnight run)

| Decision | Reason |
|---|---|
| M13 is two pull requests: jobs and outbox, then endpoints and pages | Each can be reviewed alone |
| `applied_at` only marks a change; the signed terms are never rewritten (`JOB-01`) | Core derives the terms in force from both (`CHG-11`). Rewriting would lose what was signed |
| The feasibility check after a change reuses the estimate of the onboarding (`JOB-02`) | No AI call, and nobody can retry until the number suits (`ONB-12`) |
| The hours already worked come off that estimate: window hours of each settled day × the share of its tasks that passed | The estimate is for the whole goal. Without this a user who is on schedule would read "not feasible" halfway through. Window hours, not time boxes, because the estimate was compared with window hours at signing |
| Nobody is abandoned while the contract has no day that contains now, and a day that was settled more than 3 hours late counts for nobody (`JOB-03`) | After an outage of three days every heartbeat is old, and the first day of it may have two planned windows. Settling catches up in minutes, so waiting for that alone gave browsers no time. A long queue of settlements can also trip this; it errs towards keeping the contract |
| A window without tasks is no duty anywhere: no gap, no late start, no reminder, no missed window | A late plan keeps the window but gives it no tasks (`PLAN-12`). That was the system's fault |
| Known limit: if only `/ext/sync` were broken for 72 hours while the crons run, contracts would be abandoned | A browser that reaches the server at all blocks it (`last_sync_at`). The rest needs monitoring (M15) |
| SQL picks only contracts with a window that was really missed; the grading cron closes 3 items per run, not 4 | At night every sleeping user would be loaded each hour, and a free Worker has about 10 ms of CPU. Closing 4 left 2 of 50 subrequests |
| `late_start` is written by the grading cron, every five minutes, not by the hourly one (`JOB-05`) | The violation is due only from minute 30 to the end of the window, which may be minutes later. The planner cron has no subrequests left: a test counted 51 of 50 |
| The outbox holds email only (`JOB-06`). Notices on the device come from the snapshot (`SIG-07`) | Two sources for one notice would show it twice |
| The filter is in the database function that adds a row; sending in M14 filters again | A contract can end between the two |
| A fourth cron trigger, `7 * * * *` | The account has five. Minute 7 is also a minute of the grading cron, which runs as an invocation of its own |

## 2026-12-27 — M12 extension signals (provisional, taken during the overnight run)

| Decision | Reason |
|---|---|
| Off-task is decided on the device by a fixed rule: a host on the blacklist during a session (`SIG-01`). No Gemini Nano, no classification by the server | Plan §13 wanted unknown hosts classified from title and domain. The AI we have is a free tier, and rule 11 forbids sending device usage there. A wrong "off-task" voids a session, so a rule that the user can read is also fairer |
| Unknown hosts are never off-task, also in whitelist mode | They are blocked there already. Looking something up is not leaving the work |
| The list entry is stored, not the host that was opened | The user wrote the entry; a subdomain can tell more than needed |
| Opening, switching to, and still watching count, at most once per entry every 5 minutes (`SIG-02`, `SIG-03`) | Outside the window nothing is blocked during a session, so a video that was open before must count too. Three quick reloads must not void a session |
| Off-task reports travel with `/ext/sync` instead of `POST /ext/violations` | One request, one transaction loop, one answer that already holds the new count. The plan's route is dropped |
| The server takes a report only while that session is open | A late report cannot void a session whose work was already handed in |
| Every sync is a heartbeat. The gap goes by the latest heartbeat of any browser of the user | Working in one of two browsers is no gap. No extra requests |
| A computer without network during a window makes a gap (`HB-01`), although it goes on blocking | The server cannot tell the two apart. A gap costs nothing by itself; it is reported |
| Notices are computed on the device from the snapshot (`SIG-07`); no push, no outbox yet | Works offline and needs no service. The outbox (M13) is for email |
| Verdict notices also show when the web page is open | The grade may come minutes later from the cron, when the user is elsewhere |
| The uninstall link carries its token after `#`; the page itself comes in M14 | Whoever hosts the web app gets no token in its logs. Until M14 the link opens the "not found" page |
| New permission `notifications` | Needed for `chrome.notifications`. Chrome adds "Display notifications" to the list at install time |
| Review: only the tab the user looks at counts as opening (`SIG-02`) | A video list that plays on in the background changes its address by itself and would void the session |
| Review: an unattended second computer that shows a listed site in front still counts every 5 minutes | `chrome.idle` cannot tell somebody who watches a video from somebody who left |
| Review: the server drops visits made during an emergency unlock | Another browser learns of the unlock up to 5 minutes later |
| Review: a heartbeat and the gap before it are stored by one function, after the contract was read | An error in between lost the gap for good |
| Review: `uninstallToken` may be missing, in what is stored and in the message | An update from M11 threw the connection away and with it every lock. The web app connects again when `hello` says that it is missing. The API must still be deployed before the extension: an older one refuses the new body |

## 2026-12-27 — M11 extension core (provisional, taken during the overnight run)

| Decision | Reason |
|---|---|
| The web app does not hand its Supabase session to the extension. Each browser gets its own device token, stored on the server as a SHA-256 hash (`EXT-01`, `EXT-02`) | Two clients that refresh one session trip Supabase's reuse detection and sign each other out. A session can also sign or change a contract; a device token can only read the lock state and report minutes |
| One call, `POST /ext/sync`, every five minutes, sends the minutes and returns the snapshot. `/me/state` stays for the web | One request instead of three keeps 300 users inside the free 100,000 requests a day, if their browsers are open for about half of it. The extension needs raw day, task and lock rows to compute offline, the web needs a board |
| The extension recomputes every minute with `packages/core`, on the server's clock | A lock may start up to a minute late. Setting the clock of the computer back does not move the server time that was reached; any tab event starts the minutes and the sync again. Setting it forward works until the next sync, so only without a network |
| The snapshot covers 48 hours ahead | Unplugging the network before a shift must not cancel it |
| A window without orders because the planner failed does not lock (`EXT-05`), decided by the server when it takes the snapshot | Otherwise the user is locked in with nothing to do. Decided on the server, so an old offline snapshot cannot be used to open windows |
| Audible tabs also use up leisure minutes (`EXT-06`) | Music videos in the background are leisure too, and minimising the window would be free |
| `ALWAYS_ALLOW` = hosts of the web app, the API and Supabase (set at build time) plus the sign-in hosts in `packages/config` | Signing in must work in whitelist mode |
| A server that fails is asked every five minutes, like one that works; only a missing network is tried every minute | An outage must not use up the free requests of the day (review of M11) |
| Signing needs an extension that synced within 15 minutes (`ONB-16`) | A browser that had the extension once is no browser that has it |
| The answer of `/ext/sync` gets no new enum values without a new route version | An older extension rejects an answer it cannot read and keeps its last snapshot, so it would go on locking |
| `DEV_FAKE_EXTENSION` is gone: signing locally needs the real extension too (load `apps/extension/.output/chrome-mv3`) | The flag was meant to last until M11 |
| Emergency unlock: API and web page now, not in M13. The blocked page only links to it | M11 asks for the flow on the blocked page. The device token must not be able to unlock |
| Signing out of the web app leaves the extension connected | The contract still runs. It lets go when the contract ends |
| The manifest has a fixed public `key`, so the extension id is the same on every machine; the web app reads `VITE_EXTENSION_ID` and falls back to that id | An unpacked extension gets its id from its folder otherwise. The store gives another id later (M15). The key is public by design; the private half was thrown away |
| `minutes` are kept per device in a table without client access; `usage_daily` only ever grows | Makes repeated and late reports harmless (`EXT-07`), also after a device is removed |
| Incognito uses the one shared background (`spanning`) | Checked in Chromium 161: sites are locked in incognito windows and open tabs are moved, but Chrome shows its own "blocked" error there instead of our page. The other mode (`split`) would show our page and run a second background, which would count leisure minutes twice |
| The extension also looks at every new tab address, besides the redirect rules | The rules may not see a page that comes from the back/forward cache or from the site's own service worker |
| If another user signs in on the web, the extension moves to that user | A browser serves one contract at a time. For the first user it is the same as removing the extension: no more heartbeats, which M12 handles |
| Dependencies of `apps/extension`: `zod` and the workspace packages. `@playwright/test` for `pnpm --filter extension e2e`, which loads the built extension into Chromium | Playwright is on the list of chosen libraries. Redirect rules cannot be tested without a browser. It is not part of `pnpm test` |

## 2026-12-27 — M10 review fixes (provisional, taken during the overnight run)

| Decision | Reason |
|---|---|
| The phase of the day and a session that closed without a submission come from core (`BOARD-06`, `BOARD-07`) | The page guessed both and was wrong: "a few more minutes" stayed up all day, and a lapsed second attempt vanished without a word |
| The dry run behind the board also closes appeals that ran out | Starting would have worked while the board said `APPEAL_PENDING` |
| An answer chosen in time is sent again until the grace of the server is over | One failed request at the last second made the question wrong |
| Photos may also come from the gallery | `capture` opens only the camera on most phones. The session code already proves when the photo was taken |
| Signing out removes the drafts of this browser | Someone else may use it next. A session that ran out keeps them |

## 2026-12-27 — M10 tasks on the web (provisional, taken during the overnight run)

| Decision | Reason |
|---|---|
| The board and its reasons come from core (`BOARD-01` to `BOARD-04`): a dry run of the same function that starts a task or takes an appeal | The page can never promise something the API refuses |
| `GET /me/state` serves the web now and the extension from M11 | One snapshot, one set of rules |
| The editor blocks a paste that would go over the limit instead of counting it afterwards | Someone who pastes by mistake and deletes it again would be stuck with `TEXT_PASTED`. Moving one's own text inside the editor is not a paste |
| Text is kept in the browser until the task is closed | A lost connection must not cost 150 words; a second attempt starts from the first text |
| The photo is redrawn in the browser as a JPEG of at most 300 KB | Removes the location and other metadata, and keeps the grading inside the free CPU limit |
| The page asks for grading and then looks every few seconds; the board looks once a minute and when the window gets focus | Works without websockets, and picks up what another tab or the cron did |
| Emergency unlock, rest days and contract changes stay out | They are in M13 |

## 2026-12-27 — M9 review fixes (provisional, taken during the overnight run)

| Decision | Reason |
|---|---|
| Photos up to 300 KB, and encoded once per grading | Measured: 2 MB cost 22 ms of CPU per model call, over the free Worker limit of about 10 ms. A killed run left the task stuck |
| A verifier is skipped without another AI call once the cron has tried and 10 minutes have passed | A run that dies never stores anything, so calling the AI again would die again. Only tries of the cron count: a user can cut off their own requests, but not the cron |
| Work that is refused by the models that looked at it fails as `UNREADABLE` instead of being skipped; a model that was down does not count. For HTTP 400 only if the quiz of the same task could be written | Otherwise a broken file or a text that trips a filter would be a way around grading. A wrong key also answers 400 and must not cost the user anything |
| At most 30 submissions per user in 24 hours (`VER-13`) | One user could spend the shared AI quota by failing on purpose. An eight-hour day has 12 tasks |
| One request at a time and 20 seconds between two checks of LeetCode or GitHub (`VER-14`); 10 upload addresses per task | A refused submission costs no attempt but uses up to 11 GitHub requests |
| A commit counts for one task | The same notes would pay for several tasks |
| Clients cannot read `results` or `payload` of a submission from the database | The AI grade would be visible before the quiz is taken |
| No written fallback when GitHub is down | Unlike the LeetCode API, GitHub is official and has a status page. The task can be handed in later; near midnight it can become a debt (known gap) |

## 2026-12-27 — M9 verifiers (provisional, taken during the overnight run)

| Decision | Reason |
|---|---|
| Missing evidence is refused before the submission counts (`VER-01` to `VER-04`) | A LeetCode result that shows up a minute late must not cost one of two attempts |
| Evidence counts from the first start of a task, not from the current session | After a failed quiz the user would have to solve the same problem again |
| Every verifier finishes before there is a verdict (`VER-09`) | An appeal against the AI grade is only fair if the quiz result is known |
| After 10 minutes without AI the open verifier is skipped (`VER-08`) | It fits into the 15 minutes settlement waits. A failure on our side costs the user nothing |
| The client asks for grading (`POST /tasks/:id/grade`) and a cron finishes what is left | A Worker stops background work 30 seconds after its response; an open request may take longer. Claims keep one submission from being graded twice |
| The image grader does not know the session code | A model that is told the code tends to "see" it |
| Session codes leave out letters and digits that look alike | Handwriting |
| Quizzes on commits and essays are written from the work handed in | The planner knows one line about a repository. This replaces the AI check of the diff in plan §12: junk notes lead to a quiz about the repository itself |
| No AI answer decides alone what `github_commit` says | It is an automatic verifier and cannot be appealed |
| Without LeetCode the user explains the solution in writing (`VER-10`) | Plan §12: the API is unofficial and may break at any time |
| Optional `GITHUB_TOKEN` without any permission | Without one GitHub allows 60 requests per hour and IP address, and Workers share addresses |
| Grading has its own cron trigger, two minutes after the planner | Each trigger has its own 50 subrequests on the free plan |
| Route writes go through `load_work` and `save_work` with `contracts.revision` | Same protection against overlapping writes as the planner |

## 2026-12-27 — Budget (user decision)

| Decision | Reason |
|---|---|
| Billing is never enabled on an infrastructure or AI account; the project stays on free tiers | User rule. A limit that is too small is solved by design or scope, not by a paid plan |
| GitHub sign-in is enabled in the local Supabase config; the OAuth app's id and secret live in `supabase/.env` | The user created the local OAuth app. A deployment needs its own app, because an OAuth app has one callback URL |

## 2026-12-27 — M8 task engine

| Decision | Reason |
|---|---|
| `contracts.revision` counts every write of contract state; a write with an old revision is refused and the caller loads again | Core computes a new state from a loaded one. Cron, verdicts (M9) and user actions may overlap, and a lost update would lose debt |
| Two SQL functions load and store what settlement needs; planning has its own claim and save | Follows the S5 decision: no rules in SQL, a constant number of subrequests |
| `claim_plan` moves `plan_after` 10 minutes ahead before the AI is called | Two overlapping cron runs would otherwise both spend free-tier requests on the same day |
| Per cron run at most 3 settlements, 2 template plans and 2 AI plans (`PLANNER.BATCH`) | A free Worker allows 50 subrequests per run; one AI plan may use up to 17 (14 model calls if every retry is needed, 3 database calls). This settles 36 contracts and plans 24 per hour; more users need a different design, not a paid plan. Planning continues all day until 10 minutes before the first window, so a queue after midnight is no problem |
| The planner refers to candidates by short ids | Same reason as in the roadmap prompt: stored ids are long and models mistype them |
| Titles, and the steps of LeetCode tasks, come from `packages/voice`, not from the model (`day-plan@2`) | In 8 test plans the models wrote "Giải bài k5", translated problem names away, and named the technique to use despite the rule. The model still chooses, gives the reason, and writes the quiz |
| An invalid plan is refused as a whole | Fixing parts would mix AI and template tasks and hide a weak model. The next model or the template always gives a full day |
| Quizzes for LeetCode problems and the user's own chapters are written with the plan; for models and repositories only after the work is handed in (M9) | The planner has one line about a new model or repository and would invent the answers |
| Trending lists are filtered: repositories need 2,000 stars, an age of 180 days and an open-source licence; models need `safetensors`, a licence and at most 10B parameters, and "uncensored" or adult variants are dropped | The unfiltered GitHub list of 2026-12-27 was led by days-old projects with bought-looking stars and "install to use paid models for free" texts. The app must not send users to such code. Pickle files can run code when loaded |
| A short fixed list per shared pool lives in `packages/playbooks` | The user gets work even if an outside API has never answered |
| LeetCode is read with raw GraphQL, one request per core tag and day; `leetcode-query` is not added | One small query; the approved library would be a dependency for the same request |
| A day that never got a plan settles as a day off, and a late plan leaves out windows that started over 15 minutes ago (`PLAN-12`) | It can only happen when the service was down. Three tasks at 23:55 would be debt at midnight, even bankruptcy |

## 2026-12-27 — M7b blocking and signing

| Decision | Reason |
|---|---|
| Presets are domain lists in `packages/config`; a contract stores the preset names and the expanded blacklist is built in core | One place for the lists. A preset that grows later also covers old contracts, which only tightens them |
| `ENF-19` counts subdomains as conflicts | DNR and `isDomainBlocked` match subdomains, so blocking a site and allowing part of it has no clear meaning for the user |
| Study domains on the blacklist are dropped by a core helper, not deleted from the material | The user may change the blocklist again before signing. M8 must use the helper when it sets `allowedDomains` |
| The extension check reads `devices`. Until M11 there is no extension to report in, so `DEV_FAKE_EXTENSION=true` in the API's local variables counts as one | The rule is real now, and only a developer can skip it: the variable is absent in production |
| Entertainment budget stays at `BUDGET_DEFAULT_MIN` and `tasksPerHour` at the playbook default; the summary shows the budget and the tasks per week | No step of plan §7 asks for them; they can be changed later through `CHG` |
| The client sends back the version (a hash) of the summary it showed | Another tab may have changed the goal or the schedule; nobody signs terms they did not read |
| The commitment sentence is fixed per language in `packages/voice` and stored on the contract | The emergency unlock compares against it (`EMG-01`), so it must not change when the text is edited later |
| `jsdom` is a dev dependency of `apps/web`, for one test file that mounts the real router and pages | Both reviews of M7 found a critical bug (no verdict after a save, a redirect loop after signing) that string rendering cannot show |
| Presets name hosts of Amazon and Facebook (`www.amazon.com`) instead of the whole domain | AWS and Meta documentation live on subdomains, and `ENF-19` would refuse to allow them again. The bare domains redirect to the blocked hosts |
| Clearing or saving a roadmap goes through SQL functions that lock the draft | An AI request can end after another tab signed; it must not empty the contract's roadmap |
| Signing is one SQL function; it checks nothing but the draft status and stores what core computed | The contract, the roadmap and the first day plan must appear together |

## 2026-12-26 — M7a schedule and feasibility

| Decision | Reason |
|---|---|
| M7 is two PRs: M7a (steps 5 and 6: schedule, feasibility) and M7b (steps 7 and 8: blocking, signing) | Same split as M6; each is reviewable alone |
| The AI estimates the hours once per placement result and never sees the schedule or the deadline (`ONB-12`) | A new estimate per save would let the user retry until a low number comes up; knowing the committed hours would pull the estimate towards them |
| The estimate is a column on the placement row (`assessments.estimate`) | Goal, material and account changes already delete that row, so a stale estimate cannot survive, and writing it fails if the row is gone |
| The deadline can be moved later on the schedule page without losing the roadmap, placement or estimate (`ONB-13`) | Plan §7 step 6 tells the user to move the deadline when hours are short; confirming the goal again would make them redo the test |
| Protected hours may cross midnight and are split in core | Sleep is the main example of protected time, and it crosses midnight |
| `tasksPerHour` is the playbook's default; it is shown but not editable in onboarding | The user commits hours; the playbook knows how long its tasks take |
| No question about distracting devices (plan §7 step 5) | Phase 1 blocks only Chrome on a computer and nothing would use the answer; the page says so instead |
| The offered deadline keeps enough hours if the start slips by up to `DEADLINE_SLACK_DAYS` (7) | The exact edge was rejected again the next day, because hours count from tomorrow. The slack also covers the small dips on days without a window (`FEAS-07`), so every later deadline passes too |
| Dates and available time stay out of the goal's text fields (`goal-normalize@4`), and `feasibility@2` ignores them | The goal text reaches the estimating model, and a date or "2 hours a day" in it would pull the estimate (`ONB-12`). Text the user types by hand is only covered by the second prompt |
| Moving the deadline keeps one week per phase even if fewer weeks are left, instead of `INVALID_PHASES` | The draft may have waited for weeks; refusing would block the user from giving the plan more time. Signing lays the roadmap out again (M7b) |
| Schedule and deadline are written by SQL functions that only store data | Several tables change together; rules stay in core |

## 2026-12-26 — AI chains and blocked study sites (user decisions)

| Decision | Reason |
|---|---|
| Two model orders in config (`AI_CHAINS`): `interactive` is Gemini Helium (10 s) → 3.1 Flash-Lite (12 s) → 3.5 Flash-Lite → OpenRouter; `batch` is 3.8 Flash → 3.6 Flash → the same models | Measured with the app's Vietnamese prompts: 3.8 Flash failed 4 of 4 and made every user wait; Helium wrote the best quizzes but failed 5 of 14, usually within seconds; 3.1 and 3.5 Flash-Lite answered 14 and 13 of 14 in 1–6 s. The new chain answered 8 of 8 documents and roadmaps in under 6 s. Small samples from one evening; the batch order is measured again in M8 |
| Helium and 3.8 Flash allow 20 requests per day per project on the free tier (read from the 429 answer, `GenerateRequestsPerDayPerProjectPerModel-FreeTier`) | They help only the first few users of a day; after that they refuse within 0.1 s and Flash-Lite answers. M8 must size the nightly plan on Flash-Lite (limits read from AI Studio on 2026-12-27: 3.1 and 3.5 Flash-Lite 500 requests per day and 15 per minute each; 3.6 Flash 20 per day; Gemma 4 31B 14,400 per day, 30 per minute, 16K tokens per minute) |
| Retries belong to the chain entry; `interactiveRetries503` is gone | Each order now lists its own models and limits |
| `roadmap@2` tells the model to name chapters by title, and code replaces leftover short ids with titles | Helium and 3.1 Flash-Lite wrote "Đọc chương c1 và c2" into the objectives the user reads |
| No other provider for now (Groq, Cloudflare Workers AI) | The Gemini free tier has enough models; look again in M8 when the calls per day are known |
| A site on the contract's blocklist cannot serve as a study site: the blocklist wins over material domains | Otherwise listing YouTube as study material is the easiest way around the block. Cost: video courses on a blocked site stay closed during tasks |

## 2026-12-26 — M6c placement

| Decision | Reason |
|---|---|
| Placement quizzes are multiple choice, one question per minute of the playbook's limit, and are scored in core | No AI grading and no waiting; the answers stay on the server (rule 6) |
| One time limit for the whole test, not one per question | Placement measures level and has no stake to cheat for; per-question limits belong to task quizzes (M9) |
| A late quiz is refused and restarted with new questions instead of scored as blank | A closed tab would otherwise make every user a beginner and spoil the plan |
| `api_stats` reads solved counts by difficulty and tag, then one timed easy problem checked with `recentAcSubmissionList` (plan §10) | Statistics can be years old; the timed problem shows the current level |
| The timed problem comes from a fixed list of free easy problems and skips the user's recent accepted ones | The problem pool is M8; the LLM never picks URLs or ids (rule 4) |
| A missing or late AC lowers the level by one step instead of failing the step | The step must always end with a level |
| The core tag list and the easy problems live in `packages/playbooks`, outside the versioned playbook | They are content, not rules, and published playbook versions stay unchanged |
| The level stays in `assessments.result` while the contract is a draft; signing (M7) copies it to `contracts.level` | Two copies could disagree when the goal changes during a submit |
| Quiz options are shuffled in code | Live run: Flash-Lite put the correct option first in 24 of 25 questions |
| Topics come from the outlined chapters (at most 40, sampled evenly), or from a fixed list in `packages/playbooks` for playbooks without material | Weak areas must name knowledge; the roadmap phases of a live run were steps such as "try three models" |
| The grace period is 90 s, and the page hands in by itself when time is up | Browsers wake a hidden tab only about once a minute |
| The Vietnamese check judges only the question texts of a quiz | Formula, code and English options outvoted the questions, so a valid quiz could be refused by every model |
| Answers are kept in the browser until handed in; a second device starts blank | Saving each choice on the server is not worth a request per click for a test without stakes |
| Flash-Lite gets two 503 retries (1.5 s and 3 s apart) in interactive calls; Flash still gets none | Live run: Flash failed 6 of 6 calls, and short Flash-Lite 503 bursts, once two in a row, then failed the whole step |
| Changing the goal, an outlined material or the LeetCode account removes the placement; rebuilding the roadmap does not | The questions come from the goal and the material, not from the roadmap |

## 2026-12-26 — M6b review fixes

| Decision | Reason |
|---|---|
| The roadmap prompt uses short chapter ids (`c1`, `c2`…), mapped back to the stored ids in code | Stored ids hold UUIDs: the language check read their letters as unmarked words and refused every Vietnamese roadmap over many chapters |
| A roadmap can be built until the day before the deadline (`DEADLINE_PASSED`), not only `GOAL_MIN_DAYS` ahead | A goal confirmed exactly 7 days ahead would be blocked the next morning |
| The draft is compared again after the roadmap is saved, and the save is undone on a mismatch | Closes the gap between the check and the write without a transaction |
| Goal field lengths live in `GOAL_LIMITS` for the AI schema, the API and the form | A sixth assumption line failed with "Something went wrong" |
| PDF text extraction stays on the server; how it fits the free Workers plan is decided at deployment (M15; no paid plan, see 2026-12-27) | 300 simple pages took about 0.3 s in local workerd, which the free plan's CPU limit may not allow |

## 2026-12-26 — M6b sources and roadmap

| Decision | Reason |
|---|---|
| The AI's goal is a proposal; the user reviews, edits and confirms it (`ONB-03`, user decision) | Flash-Lite misread "8/10 điểm" as "8/10 chương" in the M6a manual run; every later step builds on the goal |
| Placement (step 4) moves to its own PR, M6c | Step 3 alone adds connections, uploads, two prompts and a page; one reviewable PR each |
| The roadmap prompt returns phases with a length in weeks; core lays them out to exactly `ceil(days / 7)` weeks (`ONB-05`) | A 2-year goal has 104 weeks, too much output for one interactive call, and week arithmetic belongs in core |
| Outline chapter ids are assigned by code; the roadmap may only reference ids from the outlines; page ranges outside the document are dropped | Architecture rule 4 |
| LeetCode ownership: a random code in About Me, read with the raw GraphQL query (S1); no `leetcode-query` yet | One small query; the library is for the problem list in M8 |
| GitHub: Supabase `linkIdentity` in the web app, then the API reads the identity from the auth user; the learning-log repo must be public | The username comes from Supabase, never from the client; no GitHub token is stored |
| HTTP clients for LeetCode and GitHub live in `packages/verifiers` with an injected `fetch` | M9 verifiers use the same clients |
| Materials: PDF only, 10 MB, 600 pages, 5 per draft; the AI sees a condensed text (first pages in full, then the start of every page) of at most 60,000 characters | Worker memory (128 MB) and prompt size; tables of contents are at the front |
| The Vietnamese check takes a minimum share of marked fields; outlines and roadmaps use 50% | Lists legitimately contain English terms ("Binary search tree"); one such field failed the whole output |
| Outlines keep the document's language; the check applies only if the document reads as Vietnamese | English textbooks are normal for Vietnamese users |
| Dependency: `unpdf` 3 in `apps/api` | Chosen for M6 (2026-12-25) |
| Models get a JSON schema without length and number limits; the limits are described in text and Zod still enforces them | Live run: Gemini answered HTTP 400 ("too many states") to the outline and roadmap schemas, so Flash-Lite never worked for them |
| Every prompt ends with a one-line reminder in the output language (`goal-normalize@3`) | Measured: Flash-Lite kept the diacritics in 2 of 10 roadmaps without it and in 13 of 14 with it |
| A model may retry unusable output once (`retriesOutput`, Flash-Lite only); failures log the HTTP status | Live run: Flash-Lite dropped the diacritics once and the chain ended in 503, while a second try costs 2 seconds |

## 2026-12-25 — M6a review fixes

| Decision | Reason |
|---|---|
| `ONB-02` counts answered rounds: a request may carry up to 3; questions after the third answer end in `CLARIFY_LIMIT` instead of being shown | The last set of questions could never be answered |
| The Vietnamese check is per field: every field with 3+ words must carry diacritics; numbers, dates and short terms are exempt | One marked character let partly unmarked Flash-Lite output through |
| Interactive AI calls have a total budget (`AI_INTERACTIVE_BUDGET_MS` 30 s) on top of the per-call timeout; every 503 retry is recorded | The per-call timeout alone allowed about 60 s across the chain |
| `goal-normalize@2` states the `ONB-01` deadline window and asks for a date instead of guessing | Fewer 422s from guessed deadlines |
| All-model failures are logged (ids and reasons); `saveGoal` reports a replaced draft (`DRAFT_CHANGED`); `/goal` refuses with an active contract; the draft keeps its playbook version; stored goals are parsed with Zod | Review findings |
| Web: answers survive a failed submit, the plan §20 free-tier notice is on the goal page, numbers in messages come from config, a link back to the picker, `/me` refreshed after acceptance | Review findings |
| Atomic draft replacement (one transaction) and a per-user AI counter are deferred; `round` is advisory, not a cost limit | Noted in M15 |

## 2026-12-25 — M6a manual run findings

| Decision | Reason |
|---|---|
| Every AI call has a timeout (`AI_CALL_TIMEOUT_MS` 45 s); calls a user waits on use `mode: "interactive"` (`AI_INTERACTIVE_TIMEOUT_MS` 20 s, no 503 retries) | Manual run: Gemini 3.8 Flash was overloaded (121 s answers, 503 "high demand"); goal calls took 105 s and 232 s. With the interactive mode the same step took 21 s (Flash timed out, Flash-Lite answered) |
| The API logs which model answered and why earlier ones failed (model ids and reasons only, no content) | Needed to diagnose the chain in production |
| `/me` returns the accepted goal so the goal page survives a reload | Manual run: a reload showed an empty form for a saved goal |

## 2026-12-25 — M6 onboarding (part 1)

| Decision | Reason |
|---|---|
| Split M6 into M6a (`packages/ai`, draft contract, playbook choice, goal) and M6b (LeetCode/GitHub, PDF outline, roadmap, placement) | One reviewable PR each |
| Placement is stored as an `assessment` of the draft contract, not a task (user decision) | Tasks need an active contract and a day snapshot, which exist only after signing (step 8) |
| Onboarding writes to one draft contract per user; contract columns that only signing sets may be null while `draft` | Keeps the existing foreign keys (materials, roadmap, assessments) without a parallel onboarding table |
| `ONB-01` deadline within `[today + 7, today + 730]` days, `ONB-02` goal accepted only without open questions, at most 3 clarification rounds (constants in config) | Measurable goals with a realistic horizon; bounded AI round-trips |
| `packages/ai` runs the S3 chain (Gemini Flash → Flash-Lite → OpenRouter `:free`) with Zod output, a Vietnamese-diacritics check and versioned prompts; models are injected so tests use AI SDK mocks; model ids live in config | Architecture rule 5; S3 findings |
| Local manual runs use the user's real `GEMINI_API_KEY` and `OPENROUTER_API_KEY`, copied into gitignored `apps/api/.dev.vars` (user decision) | Unit tests stay on fixtures |
| PDF text is extracted on the server with `unpdf` before the AI sees it (user decision); GitHub is connected in M6b with the user's OAuth app | User decisions |
| Dependencies: `ai`, `@ai-sdk/google`, `@openrouter/ai-sdk-provider` (Vercel AI SDK); later `unpdf`, `leetcode-query` | Chosen libraries plus the PDF parser the user picked |
| No per-user AI rate limit yet; noted for M15 | Needs a counter store; not required for onboarding to work |

## 2026-12-23 — M5 review fixes

| Decision | Reason |
|---|---|
| The web guard waits (loading) on protected pages until the profile has loaded | `/app` rendered for an unconfirmed user while `/me` was in flight |
| `isValidTimezone` refuses offsets (`+07:00`) and wrong-case names but accepts aliases (`Asia/Ho_Chi_Minh` and `Asia/Saigon`); the sign-up trigger refuses `posix/*`, `right/*` and `Factory` | Postgres reads `+07:00` with the opposite sign; core, browser and Postgres must agree on stored zones |
| Profiles are backfilled for users created before the trigger; the error screen offers retry and sign-out; a 401 from the API signs the user out | No dead ends for existing or revoked sessions |
| The API answers a JSON 500 (`CONFIGURATION`) on invalid bindings and normalises `APP_ORIGIN` | Opaque Worker errors and a trailing slash silently broke CORS |

## 2026-12-23 — M5 auth and app shell

| Decision | Reason |
|---|---|
| New rules `PROF-01` (18+ confirmed, cannot be withdrawn) and `PROF-02` (IANA timezone; direct edit only without an active contract, otherwise the `TZ-01` flow) live in core | Business rules belong in core (rule 2); timezone changes under a contract have their own rules |
| Profiles are created by a trigger `private.handle_new_user` (schema `private`, not callable by clients); timezone from sign-up metadata if valid, else `UTC`; new column `profiles.locale` (`vi`/`en`, default `vi`) | Every user has a profile; M4 review forbids security-definer functions in `public` |
| The API checks user tokens with `supabase.auth.getUser`; data access sits behind a store interface faked in tests | Works with local and cloud JWT signing without a JWT library; unit tests make no network calls |
| UI strings live in `packages/voice/src/ui/{vi,en}.ts` with typed keys; the web keeps the locale in `localStorage` (default `vi`) | One key space shared with persona templates (milestone M5) |
| OAuth buttons are shown only for providers listed in `VITE_AUTH_PROVIDERS`; GitHub and Google are configured but disabled until the user creates OAuth apps | No broken buttons; credentials are a user action |
| Dependencies: web `@supabase/supabase-js`, `@tanstack/react-query`, `tailwindcss`, `@tailwindcss/vite`, shadcn's `clsx`, `tailwind-merge`, `class-variance-authority`, `@radix-ui/react-slot`; api `@supabase/supabase-js`, `zod` | Chosen libraries and the standard shadcn/ui building blocks |
| Local dev config lives in gitignored `apps/web/.env.local` and `apps/api/.dev.vars` with the Supabase CLI's public local defaults | The root `.env` holds the user's cloud keys and is not touched |

## 2026-12-22 — M4 review fixes

| Decision | Reason |
|---|---|
| Global default privilege revokes `EXECUTE` on new functions from `PUBLIC`; pgTAP forbids `security definer` or client-executable functions in `public` | A per-schema revoke cannot remove the built-in `PUBLIC` grant; RPC would otherwise expose any new function |
| Idempotency keys are plain unique constraints (usable as ON CONFLICT targets by PostgREST upserts): `notifications (user_id, kind, dedupe_key)`, generated `last_warning_contract_id`, `violations (user_id, window_date, window_id)` and `(user_id, gap_started_at)` with CHECKs that only the matching kind fills those columns | Partial unique indexes need the WHERE clause in ON CONFLICT, which PostgREST cannot send |
| `LAST_WARNING` requires `contract_id`; `off_task` requires session and domain; `tasks.timebox_min` not null; a non-draft contract has `signed_at`; `submissions.storage_path` stays under the owner's folder; the storage read policy rejects `..` segments | Constraints match what core assumes and close cross-user file paths |
| Migrations were edited in place before merge | They have never been applied to a shared database |
| Seed day snapshots are computed from the schedule (weekend quota 0, `quota_ref` 1) | Seed data must follow the same rules as core |

## 2026-12-22 — M4 database questions

| Decision | Reason |
|---|---|
| Clients may only `select` their own rows; every write goes through the API (service role) and core | With anon key + JWT a user could otherwise mark tasks passed or delete debt rows |
| CI runs Supabase: pgTAP tests and a check that generated types match the schema | RLS and constraints are the security boundary; they must not regress silently |
| Storage buckets `materials` and `submissions` are private, client read limited to `<user_id>/`, uploads through signed URLs from the API | Plan §20; same write-through-API rule as tables |
| Columns added to §17 for core: `contracts.deadline`, `contracts.commitment_sentence`, `tasks.allowed_domains`, `tasks.created_at`, `contract_changes.ops`; `devices.uninstall_token_hash` replaces the raw token | Core types need them; tokens are single-use secrets |
| Schedule times stored as `text` `HH:mm` with a `CHECK` (`24:00` allowed as an end); statuses and kinds as Postgres enums | Matches core `LocalTime`; generated types become strict unions |
| `anon` has no privileges on `public`; `authenticated` has `select` only, none on `quizzes` | Grants and RLS both block writes, in case a policy is ever too broad |
| Local Supabase project `uncooked` on ports 545xx; RLS and constraints tested with pgTAP (`supabase test db`) | Runs next to other local stacks; tests run inside Postgres without extra JS dependencies |
| Profile auto-creation trigger moves to M5 (Auth) | It belongs with sign-up |

## 2026-12-22 — M3 review fixes

| Decision | Reason |
|---|---|
| Quiz pass rule is an integer `minCorrect` instead of `passRatio` | `passRatio: 0.67` with 3 questions required 3/3 (`2/3 < 0.67`, `ceil(3 × 0.67) = 3`) |
| `lc_review` adds a 2-question quiz (2/2); the schema requires a `quiz` wherever `leetcode_ac` is used | Plan §12; LeetCode pre-fills old code, so AC alone passes with one click (user decision) |
| `dev-leetcode` default `tasksPerHour` 2 → 1.5 | About 40 minutes per medium problem; 2 per hour did not fit (user decision) |
| The `ai_image` session code is a hard gate before rubric grading; the rubric criterion is legibility only | A missing code could still reach the pass score |
| Parse-time cross checks: `user_materials` needs `acceptsMaterials`; `api_stats` placement needs a connection | Otherwise the playbook fails at runtime with an empty pool |
| Timebox bounds, quiz question bounds and the session-code default move to `packages/config` | Architecture rule 3; `packages/ai` (M8) uses the same bounds |
| Published playbook versions are frozen and snapshot-tested; `(slug, version)` must be unique | Editing a published version would silently change running contracts |

## 2026-12-22 — M3 playbook questions

| Decision | Reason |
|---|---|
| User-facing playbook text (`name`, goal templates) is `{ vi, en }` inside the playbook; AI-facing text (task descriptions, `effortModel`, rubric hints) is English | Playbooks stay self-contained; adding a role needs no web i18n change; prompts are versioned in English |
| "Automatic verifier" means not AI-graded (`leetcode_ac`, `github_commit`, `codeforces_ac`, `quiz`); every task type needs at least one | No task depends only on an AI judgement |
| `source` is a closed enum (`leetcode_pool`, `review_queue`, `hf_models`, `github_repos`, `user_materials`) | M8 must implement each pool; typos fail at parse |
| Verifier defaults (`QUIZ_SECONDS_PER_QUESTION` 45, `AI_TEXT_MAX_PASTE_CHARS` 40, `GITHUB_MIN_CHANGED_LINES` 10) and `AUTOMATIC_VERIFIERS` live in `packages/config` | Architecture rule 3 |
| Playbooks are written as schema input and parsed once at import; registry looked up by `(slug, version)`, old versions kept | Defaults are filled in one place; a broken playbook fails at import; existing contracts keep their version |
| Dependency: `zod` in `packages/playbooks` | Chosen library; the schema is the playbook contract |

## 2026-12-22 — Close M0

| Decision | Reason |
|---|---|
| Close M0 with the Phase A results; move the remaining measurements to the milestones that need them (LeetCode latency → M9, Chrome manual checks → M11/M12, Gemini RPD and Workers CPU/subrequests → M8) | Phase A answered every go/no-go question; the rest only tunes numbers and is more accurate measured against real code |
| Drop the S5 `rpc` variant; `rollover-day` uses SQL functions that only load and store data in batches, and calls core for every rule | `rpc` put settlement rules in SQL, against architecture rule 2; batch load/store keeps subrequests roughly constant |
| S4 (Gemini Nano) not done in M0; optional in M12 with server-side classification always available | It cannot run in automated Chrome, and it is not required |
| Delete the deployed spike worker `uncooked-spike-probe` | No longer needed; nothing should stay deployed from spikes |

## 2026-12-06 — M2b review spec questions

| Decision | Reason |
|---|---|
| While an appeal is pending, the appealed task and its variant cannot be started (`APPEAL_PENDING`, APL-07); appeals past `T(D) + 15 min` are closed as lost | Starting them during regrading meant a won appeal could not reverse its consequences |
| A work session lapses at `OVERTIME_FACTOR × timebox` (SESS-12): it ends at that instant, overtime is flagged, the task stays `active` | A never-submitted session kept the task's domains open in every lock state and silenced late-start checks |

## 2026-12-06 — M2b review fixes

| Decision | Reason |
|---|---|
| Sick day, bankruptcy and a won appeal end the open session of the task they take out of `active`; an unended session of a non-active task never counts as "started"; `startTask` closes such a session at its own start | Stale sessions silenced `late_start` and reminders on later days |
| Cancelling a pending relax re-validates the schedule and blocklist at every pending point | A later request may rely on the relax; cancelling it could leave overlapping windows or a day over 8 hours |
| `requestSickDay` and `requestTimezoneChange` reject a `today` that has already ended (`NOT_TODAY`) | During the settlement wait a sick day for the ended day would cancel tasks that should become debt |
| An appeal result at exactly `T(D) + 15 min` counts; settlement waits only for appeals sent during D | Same inclusive bound as verdicts; an old unresolved appeal must not delay every settlement |
| A pending tighten can be withdrawn by re-requesting the current value | Follows Q5c (newest request wins); the value in force never loosens |
| `ROLLING_WINDOW_H = 168` in config; `combineVerifierResults([])` throws | Rule constants live in config; an empty verifier list is a programming error, not a non-appealable fail |

## 2026-12-06 — M2b spec questions (rules-spec v3.2)

| Decision | Reason |
|---|---|
| With debt inside a window that has quota, the state is `WINDOW_LOCK` (whitelist applies in whitelist mode); `DEBT_LOCK` only outside windows; `BUDGET` only with zero debt (`ENF-20`) | Debt must not make a whitelist contract looser than a normal window |
| A contract's first day is the day after signing; its snapshot is created and planned at signing | No mid-day quota on the signing day; one simple rule |
| `SESS-01` means an open work session, not `status = active` | A task left `active` after a failed first attempt would otherwise block all other tasks and could deadlock with debt-first |
| Any session started after a failing verdict closes the appeal window, including a retry of the same task; a won appeal on attempt 1 moves `active → passed`; ledger reason `appeal`; results after `T(D) + 15 min` count as lost | The state table had no path for attempt-1 appeals; APL-01 already used `reason = appeal` |
| Emergency sentence compared after NFC + whitespace normalisation, case- and diacritic-sensitive; confirm re-checks lockdown; limit counts `granted_at` | Input methods differ in Unicode form; a lockdown can start between request and confirm |
| Contract changes are classified against the effective contract; editing a window is a tighten only if the new range contains the old one on the same weekday; the newest request on a field supersedes older pending ones (cancelled ones too); unknown fields belong to the schedule group | Closes ways around the 72-hour wait (move + extend by a minute, tighten-then-relax chains) |
| Schedule validated at every pending effective point; blocklist validated on the final state | Intermediate schedules must not break the 8-hour cap; an intermediate "whitelist mode, empty whitelist" is strict, not broken |
| Sick day only for today; it also clears today's windows | No reminders, late starts, heartbeat gaps or window locks on a sick day |
| Reminders, late-start and heartbeat-gap violations and `PLAN_MISSING` are "due" signals with a `key`; the API writes them idempotently (`notifications.dedupe_key`) | Core stays stateless; cron retries and overlapping runs cannot duplicate alerts |
| Overtime is measured per session and flagged once per session (`sessions.overtime_at`) | The session clock resets when a session is voided |
| Voluntary lockdown: whole hours 1–12, allowed during a bankruptcy lockdown | Stricter choice is always allowed |
| Timezone change: reject invalid zone, same zone, or a second pending change; monthly limit by local month of `effective_at` | One pending change keeps the day-boundary rule simple |
| Contract not `active` → enforcement `FREE`; `abandoned` writes a discipline record; heartbeat gap with no heartbeat ever counts from signing | Exit frees the browser; a never-installed extension still counts as abandonment |
| Invalid local times rejected with `INVALID_TIME` (`QUOTA-17`); ambiguous local midnight takes the earlier occurrence | Same rule as QUOTA-14 for every local time |

## 2026-12-06 — M2a spec questions (rules-spec v3.1)

| Decision | Reason |
|---|---|
| Ledger reasons: `unfinished`, `failed` (DEBT-04), `paid`, `bankrupt` (BANK-01, one row per task) | Spec gave no reason for DEBT-04 and BANK-01; one row per task keeps `task_id` for audit |
| A `submitted` task that becomes debt after the 15-min wait keeps `status = submitted` | The verdict can still arrive; it is then handled as a debt task |
| Streak checks debt after the settlement's own new debt; emergency "in day D" means `granted_at ∈ [starts_at(D), T(D))` | One unambiguous rule; consistent with "a day with an emergency ends with streak 0" |
| "Quota met" during the day (ENF-08/09) uses the §4 definition with `now` as the cutoff | Same counting rule everywhere |
| DEBT-04 `debt_since` uses the tz of the snapshot that contains the verdict time | The day label must come from a snapshot, not the profile |
| `validateSchedule` returns `DAILY_CAP` and `OVERLAPS_PROTECTED`; tests FEAS-04/05/08 live in M2a | The schedule validator needs them; M2b keeps the feasibility formula |
| Budget usage is stored per day; a new day starts at 0 | Matches `usage_daily`; "reset at settlement" needs no extra state |
| `applyVerdict` (pass/fail with `ATTEMPTS_PER_TASK`) is built in M2a; ATT-* tests come in M2b | DEBT-03..05 need it |
| A window may end at `24:00` (QUOTA-16); `00:00` as an end time means it crosses midnight | `[23:00, 24:00)` lies inside the day under half-open ranges |
| Ambiguous local times (DST end) resolve to the earlier occurrence | QUOTA-14 requires 01:00–02:00 on the DST-end day to last 2 real hours; Luxon alone picks the later occurrence |
| A verdict counts for D only if it arrives by `T(D) + 15 min`; a late verdict on a day-D task (submitted at or after `T(D)`, or graded after the wait) first turns the task into debt from `T(D)` (`+1 unfinished`, `TASK_DEBTED`), whether or not settlement has run | Settlement outcome and the ledger must not depend on cron timing or on which arrives first (review of M2a) |
| `Verdict` carries `attemptNo`; a verdict for a cancelled task is recorded on its submission without changing status | Redelivered verdicts must not land on a later attempt; rules-spec §0 says cancelled tasks still record the result |
| `@types/node` in packages/core is for tests (purity scan reads files) | Core source itself is barred from `node:*` by Biome |
| Dependencies: `@types/luxon` (types for the chosen Luxon), `@vitest/coverage-v8` (M2a requires ≥ 90% line coverage of core) | Required by M2a |

## 2026-12-06 — M1 monorepo

| Decision | Reason |
|---|---|
| Start M1 while M0 Phase B (user-driven measurements) is still open | M1 uses no spike result; Phase B only waits on user actions |
| Internal packages export TypeScript source (`exports` → `src/index.ts`), no build step | Vite, Wrangler and WXT all bundle TS; no build output that can drift |
| TypeScript `latest` (7.x) unless WXT/Vite tooling breaks; fall back to 6.x then | Native compiler; some tools may still need the old compiler API |
| Time-of-day constants stay as `"HH:mm"` strings with the spec names (`EARLIEST_WINDOW_START`, `SETTLE_LOCAL_TIME`) | Matches `rules-spec.md` §1 one-to-one; core parses them with Luxon |
| `ALWAYS_ALLOW` (`packages/config/blocking.ts`) moves to M11 | It depends on per-environment origins; M1 only needs §1 constants |
| Extension popup uses React via `@wxt-dev/module-react` | Popup and blocked page (M11) share React with the web app |
| React tests use `react-dom/server` `renderToString` | Enough for hello pages; no jsdom or testing-library yet |
| Dependencies outside the chosen-library list: `@vitejs/plugin-react` (React support for Vite), `@wxt-dev/module-react` (React support for WXT), `@cloudflare/workers-types` (Workers types), `@types/react`, `@types/react-dom`, `@types/node` (types only) | Required glue for the chosen libraries; no runtime alternatives |

## 2026-12-06 — Tooling

| Decision | Reason |
|---|---|
| Use Biome for lint and format instead of ESLint + Prettier | One dependency instead of about six and one root `biome.json` for the monorepo. It covers the rules we need (`noExplicitAny`, `noDefaultExport`, hook deps, floating promises). Strict `tsc` covers the deeper type-aware checks |
| Node 22 LTS (`.nvmrc`) | Node 20 is end-of-life and current Wrangler requires Node ≥ 22.12 |

## 2026-12-05 — rules-spec v3, plan v0.5 (second review)

| Decision | Reason |
|---|---|
| Quota uses the nominal window length from the weekly schedule; real instants come from Luxon (`QUOTA-14`, `QUOTA-15`) | With real lengths, DST days would give 0-minute or 2-hour windows and change the quota |
| On a timezone change, drop every window that starts before the new day's start, including windows that cross it (`TZ-07`) | Cutting windows short would change the quota mid-rule; dropping them is simple and predictable |
| Add `submitted → cancelled` (sick day, bankruptcy) and `cancel_reason = appeal`; a verdict that arrives for a cancelled task is ignored | The state table had no transition for tasks waiting on grading, or for variants cancelled by an appeal |
| Winning an appeal on a debt task writes ledger `−1 reason=paid` (`APL-06`) | The open debt count drops by 1, so the ledger must too, to keep `DEBT-08` true |
| A lockdown with an empty whitelist is valid; the UI warns first (`LOCK-05`) | A voluntary lockdown that leaves only the app and the task's domains open is a legitimate strong choice |
| `PLAN_SPREAD_MIN` 45 → 30 | 15 min grace + 45 min spread ended exactly at 01:00, the earliest window start, leaving no margin |
| Rollover is a state machine on `day_plans`, run by a 5-minute cron | An hourly cron misses +5:30/+5:45 offsets, and a single Worker run cannot wait 15 min or spread calls over 30 min |
| Core computes the effective contract from changes with `effective_at ≤ now`; `apply-changes` only writes to the DB (`CHG-11`) | Relaxations must take effect exactly on time, not up to an hour late |
| Removing or shrinking protected hours applies immediately (`CHG-09`) | It only allows more windows; adding windows is still subject to the `CHG` rules |
| Monthly rest-day limits count by the month of the rest day (`REST-10`) | One unambiguous rule; requests near a month boundary are counted where the day falls |
| Heartbeat gaps are detected when a heartbeat arrives, plus by the watchdog for ongoing gaps (`HB-05`) | With only `last_heartbeat_at`, a gap that ended between two watchdog runs would be missed |
| Every user-data table has a `user_id` column | RLS uses `user_id = auth.uid()` directly, without joins through `contracts` |
| `violations` gets `window_date`, `window_id`, `gap_started_at`, a nullable `session_id`, and partial unique indexes | Enforces "at most once per window" and "once per gap" in the DB |

## 2026-12-05 — rules-spec v2, plan v0.4 (first review)

| Decision | Reason |
|---|---|
| All time ranges are half-open `[start, end)`; "at most N" means ≤ N | Removes boundary ambiguity (e.g. `EMG-03`, adjacent windows) |
| "Quota met" counts submissions with `submitted_at < T(D)` that pass within the 15-min grace | Fixes the conflict between `passed_at` and `SETTLE-07` |
| Day planning runs right after settlement and stores a per-day snapshot in `day_plans` (`PLAN-*`); earliest window 01:00 | Quota and windows must not change during a day; tasks must exist before the first window |
| Schedule-group changes take effect at day boundaries; blocking-group changes apply instantly (tighten) or after 72 h (relax) | A mid-day schedule change would create debt for tasks that were never planned |
| Blacklist always required; whitelist mode only applies in `WINDOW_LOCK` and `LOCKDOWN_WHITELIST`; `ALWAYS_ALLOW` is always open | `DEBT_LOCK` needs a blacklist to act on; the user must always be able to reach the app |
| A day with an emergency unlock always ends with streak 0 | Avoids reset-then-+1 on the same day |
| The appeal window closes at settlement; a day is never re-settled | Keeps settlement final and simple |
| Start reminders and `late_start` are per window, not per task; starting a debt task counts | Debt-first rules made per-task reminders unfair |
| Add `debt_since`, inherited by variants, to order debts | "Oldest debt first" needs a stable key |
| Timezone change takes effect at the old day's settlement mark; any gap belongs to no day | Avoids overlapping or missing days when moving east or west |
| `LAST_WARNING` is exempt from the notification filter, at most once per contract, idempotent by `(contract_id, kind)` | `HB-02` otherwise blocked its own email |
| Feasibility formula spelled out (`restDays = 2 × days / 30`, fractional) | The earlier wording was ambiguous |
