# Spikes (M0)

Throwaway code that checks risky technical assumptions. Results and decisions live in `docs/spikes.md`, not here.

Requires Node 22 (`nvm use`). Secrets come from the repo root `.env` and are never printed.

```
pnpm -C spikes install --ignore-workspace   # spikes/ is not part of the root workspace
pnpm -C spikes test
pnpm -C spikes typecheck
```

| Spike | Folder | Run |
|---|---|---|
| S1 LeetCode from Workers | `s1-leetcode/` | `cd spikes/s1-leetcode && npx wrangler dev` then `pnpm -C spikes exec tsx s1-leetcode/probe.ts --base <url> --u <username>` |
| S2 DNR | `s2-extension/` | `pnpm -C spikes exec playwright test -c s2-extension` |
| S3 Gemini | `s3-gemini/` | `pnpm -C spikes exec tsx --env-file=../.env s3-gemini/run.ts --provider google --model <id> --runs 20` |
| S4 Gemini Nano | `s2-extension/nano.html` | open from the loaded extension |
| S5 Cron | `s5-cron/` | see the S5 section of `docs/spikes.md` |
