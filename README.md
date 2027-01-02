# Uncooked

> *Your brain isn't cooked. Yet.*

[![CI](https://github.com/HoCongViet2501/uncooked/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/HoCongViet2501/uncooked/actions/workflows/ci.yml)

Uncooked is an AI app that manages your free time, for people aged 18 and over. You sign a contract with yourself: a goal, working hours, and the sites to lock. During those hours the sites are locked. The AI assigns tasks towards the goal and counts a task as done only when there is proof. Unfinished tasks become debt, and entertainment stays locked while you owe.

The tasks come from **Chef**, a head chef who is hard to please. Chef does not praise and does not bargain:

> 20:00. Order 1/3: Solve Container With Most Water. 35 minutes. Start cooking.
>
> 15 minutes. The kitchen is cold. A violation in 15 minutes.
>
> youtube.com is not in the recipe. Left the kitchen 1/3.
>
> Still raw. Attempts left: 1.
>
> Shift over. Orders not served: 1. Debt: 1. Entertainment stays locked until it is paid.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/board-dark.png">
  <img src="docs/images/board-light.png" alt="The board of the day: two debt tasks to pay first, then today's tasks, with meters for the quota and the debt">
</picture>

*The board of the day, with sample data.*

**Status:** the MVP is complete in code: web app, API and Chrome extension. It is not online yet and runs on a developer's machine only. What is left is listed under M15 in [docs/milestones.md](docs/milestones.md).

**Contents:** [How it works](#how-it-works) · [Features](#features) · [Architecture](#architecture) · [Run it locally](#run-it-locally) · [Tests](#tests) · [Privacy and limits](#privacy-and-limits) · [Documentation](#documentation)

## How it works

```mermaid
flowchart TD
  sign["Sign the contract<br/>goal, working hours, blocklist"] --> plan["After 00:00: plan the day<br/>AI picks tasks from a list of real ones"]
  plan --> work["Working hours: sites are locked<br/>work on the tasks"]
  work --> check{"Is the proof<br/>good enough?"}
  check -->|"Failed, attempts left"| work
  check -->|"Passed"| paid["Quota met and no debt<br/>leisure minutes open in working hours"]
  check -->|"Failed, no attempts left"| debt["Debt<br/>locked outside working hours too"]
  work -->|"Unfinished at 00:00"| debt
  debt -->|"Debt is worked off first"| work
  debt -->|"Debt at the limit at 00:00"| bankrupt["Bankruptcy<br/>debt cleared, 48-hour lock, on the record"]
```

### Main rules

| When | Then |
|---|---|
| The day ends and a task has not passed | It becomes debt. Debt is paid before new tasks and does not count towards the day's quota |
| There is debt | The blocklist is locked 24/7, on rest days too |
| Debt reaches 3 times the average daily quota | Bankruptcy: debt cleared, blocklist locked for 48 hours without emergency unlock, streak lost |
| A blocked site is opened during a work session | One violation. The third one voids the session, and the task starts over |
| Emergency unlock | Wait 30 minutes, get 15 minutes, lose the streak. At most twice in 7 days |
| The contract is made stricter | The blocklist changes at once, the schedule from the next day |
| The contract is relaxed | It takes 72 hours |
| You quit | Always possible. Chef warns exactly once, then goes silent |

This is a summary. The full rules are in [docs/rules-spec.md](docs/rules-spec.md) and the numbers in [packages/config/src/rules.ts](packages/config/src/rules.ts).

## Features

| Area | What it does |
|---|---|
| Onboarding | Seven steps from a goal in your own words to a signed contract. The AI makes the goal measurable and builds a weekly roadmap, a placement test sets the level, and the schedule is checked against the hours the goal needs |
| Board | Today's tasks with debt first, and meters for the quota and the debt |
| Work session | One task against the clock. Text pasted from elsewhere is limited, and a quiz follows the proof |
| Grading | Automatic checks first, AI only where needed. One appeal in 7 days, graded by another model |
| Contract | Edit the schedule, leisure minutes and blocklist. The app shows what a change means before you send it |
| Time off | 2 rest days a month with 48 hours of notice, 1 sick day a month, and a voluntary lock of 1 to 12 hours that cannot be cancelled |
| Weekly report | Tasks done, debt, violations, leisure time counted in tasks, and a forecast for the goal |
| Record | Streak, debt log, and a disciplinary record that outlives the contract |
| Extension | Locks sites, shows the next task in place of a blocked site, counts off-task visits and sends Chef's notices |
| Account | A privacy page that is readable without an account, and account deletion |

The interface is in Vietnamese (the default) and English, and follows the light or dark theme of the system.

![The page shown in place of a blocked site: the site is locked until 22:00, with the next task and a link to the emergency unlock](docs/images/blocked-page.png)

### Playbooks

A playbook sets the kinds of task, where the material comes from, and how proof is checked for one type of goal. Every kind of task has at least one check that does not rely on AI grading.

| Playbook | For | Proof |
|---|---|---|
| `dev-leetcode` | Algorithm practice | A submission accepted by LeetCode, then a quiz |
| `dev-ai-oss` | Studying open-source AI models and repositories | Notes committed to your own GitHub repository, then a quiz |
| `student-exam` | Exam preparation from PDFs you upload | A photo of handwritten work with a code on it, or a written answer, graded by AI, then a quiz. Quick reviews have a quiz only |

## Architecture

```mermaid
flowchart LR
  subgraph browser["Chrome on a computer"]
    web["Web app<br/>React + Vite"]
    ext["Extension<br/>WXT, Manifest V3"]
  end
  subgraph cf["Cloudflare Workers"]
    api["API<br/>Hono"]
    cron["Cron<br/>4 schedules"]
  end
  subgraph sb["Supabase"]
    auth["Auth"]
    db[("Postgres + RLS")]
    files["Storage"]
  end
  ai["Gemini, then OpenRouter<br/>free tiers"]
  sources["LeetCode, GitHub, Hugging Face"]
  mail["Resend<br/>optional"]

  web -->|"sign in"| auth
  web -->|"REST"| api
  web -.->|"device token"| ext
  ext -->|"sync every 5 minutes"| api
  api --> db
  api --> files
  api --> ai
  api --> sources
  cron --> db
  cron --> ai
  cron --> sources
  cron --> mail
```

The API and the cron jobs are one Worker, and the web app is hosted as static files of another. The extension gets a snapshot of the next 48 hours from the server and works out the locks by itself, so they stay correct without a connection.

### Repository

| Folder | Role |
|---|---|
| [apps/web](apps/web) | Onboarding, board, handing in work, contract, weekly report |
| [apps/extension](apps/extension) | Locking sites, the blocked page, watching sessions, notices |
| [apps/api](apps/api) | REST API and background jobs |
| [packages/core](packages/core) | Every business rule, as pure functions |
| [packages/ai](packages/ai) | Prompts, schemas and the chain of fallback models |
| [packages/verifiers](packages/verifiers) | Reads data from LeetCode, GitHub and Hugging Face |
| [packages/playbooks](packages/playbooks) | Playbook definitions |
| [packages/voice](packages/voice) | Chef's lines and the interface texts (vi, en) |
| [packages/config](packages/config) | App name, rule constants, AI model list, release checks and security headers |
| [packages/db](packages/db) | Types generated from the database schema |
| [supabase](supabase) | Migrations, seed data, database tests |
| [e2e](e2e) | Playwright runs of the whole product and of the release build |
| [spikes](spikes) | Early technical experiments, installed separately |

### Decisions that shape the code

- **Rules live in `packages/core` only.** Core reads no clock, makes no network calls and uses no random numbers. The API and the extension call the same functions, so they apply the rules in the same way.
- **Clients only read the database.** Every write goes through the API, where core applies the rules. RLS is on for every table, and quiz answers never leave the server.
- **The AI never makes up links or IDs.** It picks from a list built by code, and the result is checked again with Zod.
- **There is work even when the AI is down.** A failing model is followed by the next one, and last by a template task that needs no AI.
- **Colours are named by their job.** They live in [apps/web/src/styles.css](apps/web/src/styles.css), each with its dark value. Red is only for debt, violations and errors, green only for work that passed.

### Background jobs

| Schedule (UTC) | Work |
|---|---|
| Every 5 minutes | Settle the past day and plan the new one, in each user's local time |
| Every 5 minutes, 2 minutes later | Record late starts, finish open grading |
| Every hour, at minute 7 | Apply contract changes that are due, notice silent browsers, write weekly reports, send emails |
| Daily at 19:15 | Refresh the lists of problems and repositories, remove files no longer in use |

## Run it locally

You need Node 22 (22.12 or later), pnpm 10, Docker, the [Supabase CLI](https://supabase.com/docs/guides/local-development) 3.5 and Chrome.

**1. Install and start the database**

```bash
nvm use
corepack enable
pnpm install
pnpm db:start
supabase status --output json   # shows ANON_KEY and SERVICE_ROLE_KEY
```

**2. Create two configuration files** (git ignores both)

`apps/api/.dev.vars`:

```ini
SUPABASE_URL=http://127.0.0.1:54521
SUPABASE_SERVICE_ROLE_KEY=<SERVICE_ROLE_KEY>
APP_ORIGIN=http://localhost:5173
GEMINI_API_KEY=
OPENROUTER_API_KEY=
```

`apps/web/.env.local`:

```ini
VITE_SUPABASE_URL=http://127.0.0.1:54521
VITE_SUPABASE_ANON_KEY=<ANON_KEY>
VITE_API_ORIGIN=http://localhost:8787
```

The onboarding steps that use AI need at least one AI key. To look around without a key, use a sample user from step 4. The other variables are explained in [.env.example](.env.example).

**3. Start everything**

```bash
pnpm dev
```

| Address | What it is |
|---|---|
| http://localhost:5173 | Web app |
| http://localhost:8787/health | API |
| http://127.0.0.1:54523 | Supabase Studio |
| http://127.0.0.1:54524 | Local mailbox that catches every sign-in email |

**4. Sign in**

Enter `a@uncooked.local` or `b@uncooked.local`, then open the link in the local mailbox. Both users already have an active contract and one debt task.

Signing in with GitHub is optional, but the `dev-ai-oss` playbook needs a linked GitHub account. To use it, create an OAuth app, set `SUPABASE_AUTH_EXTERNAL_GITHUB_CLIENT_ID` and `SUPABASE_AUTH_EXTERNAL_GITHUB_SECRET` in `supabase/.env`, add `VITE_AUTH_PROVIDERS=github` to `apps/web/.env.local`, then restart Supabase and `pnpm dev`.

**5. Install the extension**

Chrome does not load the extension by itself. Open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and select `apps/extension/.output/chrome-mv3-dev`. Then turn on **Allow in Incognito**: without it a contract cannot be signed.

> [!WARNING]
> The extension locks real sites in your Chrome, and the sample users are in debt. Use a separate Chrome profile to try it.

**6. Run the cron jobs by hand**

Cron does not run by itself on a developer's machine. For example, to run the 5-minute schedule:

```bash
curl "http://localhost:8787/cdn-cgi/handler/scheduled?cron=*%2F5%20*%20*%20*%20*"
```

### Common commands

| Command | What it does |
|---|---|
| `pnpm typecheck && pnpm lint && pnpm test` | Must pass before a change counts as done |
| `pnpm format` | Formats the code with Biome |
| `pnpm build` | Builds every app |
| `pnpm db:reset` | Wipes the local database, then applies the migrations and the seed data |
| `pnpm db:types` | Generates the types again after a schema change; commit the result |
| `pnpm db:stop` | Stops Supabase |

The full list, including the release commands, is in [CLAUDE.md](CLAUDE.md).

## Tests

| Layer | Command | What it checks |
|---|---|---|
| Unit | `pnpm test` | Every package, without real network calls. Core must cover at least 90% of its lines |
| Database | `pnpm db:test` | Constraints, RLS and seed data, with pgTAP |
| Extension | `pnpm --filter extension e2e` | The built extension in a real Chromium |
| Web release | `pnpm --filter e2e release` | The release build with its real security headers |
| Whole product | `pnpm e2e` | From onboarding to the end of a contract. AI, LeetCode and email are simulated |

- Every rule in [docs/rules-spec.md](docs/rules-spec.md) has an ID such as `SETTLE-02`, and at least one test carries that ID in its name.
- The Playwright tests need Chromium: `pnpm --filter e2e exec playwright install chromium`.
- `pnpm e2e` needs a running Supabase and uses the same ports as `pnpm dev`, so stop `pnpm dev` first. It refuses to run while the database holds other active contracts, including those of the sample users. Set `E2E_SHARED_DB=1` to run anyway, but the data of those contracts may change.

CI runs all five layers on every pull request.

## Privacy and limits

**Data**

- The extension does not send your browsing history. The server only learns the total minutes spent on blocklisted sites, which of those sites you opened during a work session, and whether the extension is running and allowed in incognito windows.
- Task content and submitted work go to AI providers on their free tiers, who may use them to improve their products. Device usage data is never sent to an AI.
- Deleting the account deletes all data and files.

**What the app cannot block yet**

- Phones, other browsers and desktop apps.
- Somebody who turns the extension off. Silence during working hours is recorded as a violation. After 72 hours of silence and at least two missed working windows, the contract ends.
- LeetCode has no official API. When it cannot be read, the app asks for a written explanation and a quiz instead.

## Documentation

The documents are written in Vietnamese, except the decision log and the notes on core.

| File | Read it to |
|---|---|
| [docs/plan.md](docs/plan.md) | Understand the product, architecture, data model and API |
| [docs/rules-spec.md](docs/rules-spec.md) | Look up a rule. This is the source of truth, and the code follows it |
| [docs/decisions.md](docs/decisions.md) | Learn why something is the way it is |
| [docs/milestones.md](docs/milestones.md) | See progress and what is left |
| [docs/deploy.md](docs/deploy.md) | Put the app online on free plans |
| [docs/store-listing.md](docs/store-listing.md) | Submit the extension to the Chrome Web Store |
| [docs/spikes.md](docs/spikes.md) | See the results of the early experiments |
| [packages/core/README.md](packages/core/README.md) | Call core correctly from the API |
| [CLAUDE.md](CLAUDE.md) | Find the code conventions, architecture rules and every command |

Before changing code, read the architecture rules in [CLAUDE.md](CLAUDE.md). To change a business rule, edit `docs/rules-spec.md` first, log the reason in `docs/decisions.md`, and only then change the code.
