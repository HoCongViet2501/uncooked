import { createServer, type Server } from "node:http";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, expect, test, type BrowserContext, type Worker } from "@playwright/test";

const EXT = import.meta.dirname;
const base = {
  blacklist: ["example.com", "youtube.com"],
  whitelist: ["example.org"],
  alwaysAllow: ["localhost", "127.0.0.1"],
  sessionAllow: [] as string[],
  redirect: "path" as "path" | "regex",
};
type Mode = "free" | "blacklist" | "whitelist";

let context: BrowserContext;
let sw: Worker;
let extensionId: string;
let server: Server;
let localUrl: string;

async function setPolicy(
  policy: Partial<typeof base> & { mode: Mode },
  options: { reloadOpenTabs?: boolean } = {},
): Promise<{ rulesMs: number; reloaded: number }> {
  return sw.evaluate(
    ([p, o]) => (globalThis as unknown as { setPolicy: (p: unknown, o: unknown) => Promise<{ rulesMs: number; reloaded: number }> }).setPolicy(p, o),
    [{ ...base, ...policy }, options] as const,
  );
}

test.beforeAll(async () => {
  server = createServer((_req, res) => res.end("<title>local</title>local"));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("no port");
  localUrl = `http://localhost:${address.port}/`;

  context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "s2-")), {
    channel: "chromium",
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  sw = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  extensionId = new URL(sw.url()).host;
});

test.afterAll(async () => {
  await context.close();
  server.close();
});

const blockedPrefix = () => `chrome-extension://${extensionId}/blocked.html`;

test("blacklist redirects example.com to blocked page", async () => {
  await setPolicy({ mode: "blacklist" });
  const page = await context.newPage();
  await page.goto("https://example.com/").catch(() => undefined);
  await expect.poll(() => page.url()).toContain(blockedPrefix());
  await page.close();
});

test("blacklist redirects subdomain www.example.com", async () => {
  await setPolicy({ mode: "blacklist" });
  const page = await context.newPage();
  await page.goto("https://www.example.com/").catch(() => undefined);
  await expect.poll(() => page.url()).toContain(blockedPrefix());
  await page.close();
});

test("blacklist leaves example.org open", async () => {
  await setPolicy({ mode: "blacklist" });
  const page = await context.newPage();
  await page.goto("https://example.org/");
  await expect(page).toHaveTitle(/Example Domain/);
  await page.close();
});

test("whitelist blocks example.net but allows example.org and localhost", async () => {
  await setPolicy({ mode: "whitelist" });
  const page = await context.newPage();
  await page.goto("https://example.net/").catch(() => undefined);
  await expect.poll(() => page.url()).toContain(blockedPrefix());
  await page.goto("https://example.org/");
  await expect(page).toHaveTitle(/Example Domain/);
  await page.goto(localUrl);
  await expect(page).toHaveTitle("local");
  await page.close();
});

test("ENF-16 session allow opens a blacklisted domain", async () => {
  await setPolicy({ mode: "blacklist", sessionAllow: ["example.com"] });
  const page = await context.newPage();
  await page.goto("https://example.com/");
  await expect(page).toHaveTitle(/Example Domain/);
  await page.close();
});

test("existing tab stays open without reload after policy change", async () => {
  await setPolicy({ mode: "free" });
  const page = await context.newPage();
  await page.goto("https://example.com/");
  await setPolicy({ mode: "blacklist" }, { reloadOpenTabs: false });
  await page.waitForTimeout(2_000);
  expect(page.url()).toBe("https://example.com/");
  await page.close();
});

test("existing tab is redirected after policy change", async () => {
  await setPolicy({ mode: "free" });
  const page = await context.newPage();
  await page.goto("https://example.com/");
  const result = await setPolicy({ mode: "blacklist" }, { reloadOpenTabs: true });
  expect(result.reloaded).toBeGreaterThanOrEqual(1);
  await expect.poll(() => page.url(), { timeout: 2_000 }).toContain(blockedPrefix());
  await page.close();
});

test("regex redirect passes original domain", async () => {
  await setPolicy({ mode: "blacklist", redirect: "regex" });
  const page = await context.newPage();
  await page.goto("https://example.com/some/path?q=1").catch(() => undefined);
  await expect.poll(() => page.url()).toBe(`${blockedPrefix()}?d=example.com`);
  await page.close();
});

test("policy update latency", async () => {
  const samples: number[] = [];
  for (let i = 0; i < 20; i++) {
    const mode: Mode = i % 2 === 0 ? "blacklist" : "whitelist";
    samples.push((await setPolicy({ mode }, { reloadOpenTabs: false })).rulesMs);
  }
  samples.sort((a, b) => a - b);
  console.log(`setPolicy rulesMs: p50=${samples[10]} max=${samples[19]} all=${samples.join(",")}`);
});
