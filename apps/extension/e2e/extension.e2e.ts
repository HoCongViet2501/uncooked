import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type BrowserContext,
  chromium,
  expect,
  type Page,
  test,
  type Worker,
} from "@playwright/test";
import { EXTENSION_ID } from "../../../packages/config/src/extension";

type FoundTab = { id?: number; url?: string; title?: string; incognito: boolean };
/** The parts of Chrome that the tests use, in web pages, the settings page and the background. */
declare const chrome: {
  runtime?: {
    sendMessage: (id: string, message: unknown, reply: (value: unknown) => void) => void;
    lastError?: { message: string };
  };
  tabs: {
    query: (filter: object) => Promise<FoundTab[]>;
    update: (id: number, change: { url: string }) => Promise<unknown>;
  };
  notifications: { getAll: () => Promise<Record<string, unknown>> };
  management: { uninstallSelf: () => Promise<void> };
  windows: { create: (o: { incognito: boolean; url: string }) => Promise<unknown> };
  developerPrivate: {
    updateProfileConfiguration: (o: object) => Promise<void>;
    updateExtensionConfiguration: (o: object) => Promise<void>;
  };
};

// The built extension in a real Chromium, with a small server in place of the app and the API.
// The ports are those of the `e2e` script in package.json.
const APP = "http://localhost:4317";
const API_PORT = 4318;
const EXTENSION = join(import.meta.dirname, "../.output/chrome-mv3-e2e");
const BLOCKED = `chrome-extension://${EXTENSION_ID}/blocked.html`;
const USER = "11111111-1111-4111-8111-111111111111";
const DEVICE = "22222222-2222-4222-8222-222222222222";
const TOKEN = "t".repeat(43);

const BYE = "b".repeat(43);
const CONNECT = {
  type: "connect",
  userId: USER,
  deviceId: DEVICE,
  token: TOKEN,
  uninstallToken: BYE,
};

const OUTSIDE = "2027-01-05T09:00:00.000Z";
const IN_WINDOW = "2027-01-05T13:30:00.000Z";
const api = { now: OUTSIDE, status: 200, whitelist: false, allowed: [] as string[], calls: 0 };
/** Off-task visits the extension reported: id and entry of the list. */
const visits = new Map<string, string>();

function answer() {
  const session = api.allowed.length > 0;
  return {
    now: api.now,
    locale: "en",
    snapshot: {
      contractStatus: "active",
      days: [
        {
          date: "2027-01-05",
          tz: "Asia/Ho_Chi_Minh",
          startsAt: "2027-01-04T21:00:00.000Z",
          endsAt: "2027-01-05T21:00:00.000Z",
          windows: [
            {
              id: "w1",
              start: "20:00",
              end: "22:00",
              startsAt: "2027-01-05T13:00:00.000Z",
              endsAt: "2027-01-05T15:00:00.000Z",
              tasks: 1,
            },
          ],
          quota: 1,
          quotaRef: 1,
        },
      ],
      tasks: [
        {
          id: "task",
          date: "2027-01-05",
          status: session ? "active" : "scheduled",
          isDebt: false,
          debtSince: null,
          originTaskId: null,
          cancelReason: null,
          attempts: 0,
          createdAt: "2027-01-04T21:00:00.000Z",
          passedAt: null,
          allowedDomains: api.allowed,
          submissions: [],
          timeboxMin: 40,
          quizVersion: 1,
        },
      ],
      sessions: session
        ? [
            {
              id: "s",
              taskId: "task",
              startedAt: "2027-01-05T13:20:00.000Z",
              endedAt: null,
              violationCount: visits.size,
              overtimeAt: null,
            },
          ]
        : [],
      lockdowns: [],
      unlocks: [],
      usage: [],
      budgetMin: 30,
      lists: {
        blockMode: api.whitelist ? "whitelist" : "blacklist",
        blacklist: ["listed.test"],
        whitelist: ["study.test"],
      },
    },
    board: {
      next: { id: "task", title: "Two Sum", timeboxMin: 40 },
      debts: 0,
      done: 0,
      quota: 1,
    },
  };
}

/** Paths the web server was asked for. */
const requests: string[] = [];
let sites: Server;
let apiServer: Server;
let context: BrowserContext;
let worker: Worker;
let app: Page;

/** As the web app does it. */
const send = (message: unknown, from: Page = app) =>
  from.evaluate(
    ([id, m]) =>
      new Promise<unknown>((resolve) => {
        const { runtime } = chrome;
        if (runtime?.sendMessage === undefined) resolve("no extension");
        else
          runtime.sendMessage(id, m, (reply: unknown) =>
            resolve(runtime.lastError === undefined ? reply : "no answer"),
          );
      }),
    [EXTENSION_ID, message] as const,
  );

async function serverSays(change: Partial<typeof api>) {
  Object.assign(api, { now: IN_WINDOW, status: 200, whitelist: false, allowed: [] }, change);
  // A failed test brings a new browser, without the connection of the tests before it.
  const { userId } = (await send({ type: "hello" })) as { userId: string | null };
  await send(userId === null ? CONNECT : { type: "sync" });
}

async function lands(url: string): Promise<string> {
  const page = await context.newPage();
  await page.goto(url).catch(() => undefined);
  await page.waitForLoadState();
  const at = page.url();
  await page.close();
  return at;
}

const profile = mkdtempSync(join(tmpdir(), "ext-e2e-"));
async function openBrowser() {
  context = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
    args: [
      `--disable-extensions-except=${EXTENSION}`,
      `--load-extension=${EXTENSION}`,
      "--host-resolver-rules=MAP *.test 127.0.0.1:4317",
    ],
  });
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  app = await context.newPage();
  await app.goto(`${APP}/app`);
}

test.beforeAll(async () => {
  sites = createServer((request, response) => {
    requests.push(request.url ?? "");
    response.setHeader("content-type", "text/html");
    response.end(`<title>${request.headers.host}</title><p>a page</p>`);
  });
  apiServer = createServer((request, response) => {
    api.calls++;
    const known = request.headers.authorization === `Bearer ${TOKEN}`;
    response.statusCode = known ? api.status : 401;
    response.setHeader("content-type", "application/json");
    let body = "";
    request.on("data", (part) => {
      body += part;
    });
    request.on("end", () => {
      const sent = JSON.parse(body) as { offTask: { id: string; domain: string }[] };
      if (known) for (const v of sent.offTask) visits.set(v.id, v.domain);
      response.end(JSON.stringify(known ? answer() : { error: "UNAUTHORIZED" }));
    });
  });
  await new Promise<void>((done) => sites.listen(4317, done));
  await new Promise<void>((done) => apiServer.listen(API_PORT, done));
  await openBrowser();
});

test.afterAll(async () => {
  await context?.close();
  sites?.close();
  apiServer?.close();
});

test("the key in the manifest gives the id the web app expects", () => {
  expect(new URL(worker.url()).host).toBe(EXTENSION_ID);
});

test("EXT-10: only the web app can talk to it", async () => {
  expect(await send({ type: "hello" })).toEqual({
    userId: null,
    deviceId: null,
    incognitoAllowed: false,
    canExit: false,
  });
  const other = await context.newPage();
  for (const url of ["http://open.test/", "http://127.0.0.1:4317/"]) {
    await other.goto(url);
    expect(await send({ type: "hello" }, other)).toMatch(/^no /);
  }
  await other.close();
});

test("EXT-01: connects and blocks only while the window is open", async () => {
  api.now = OUTSIDE;
  expect(await send(CONNECT)).toEqual({ ok: true });
  expect(await lands("http://listed.test/")).toBe("http://listed.test/");
  await serverSays({});
  expect(await lands("http://listed.test/a?secret=1#x")).toBe(`${BLOCKED}?d=listed.test&m=1`);
  expect(await lands("http://name:pass@www.listed.test/")).toBe(`${BLOCKED}?d=www.listed.test&m=1`);
  expect(await lands("http://open.test/")).toBe("http://open.test/");
});

test("EXT-09: the blocked page says why and links to the app", async () => {
  await serverSays({});
  const page = await context.newPage();
  await page.goto("http://listed.test/").catch(() => undefined);
  await expect(page.getByRole("heading")).toHaveText("listed.test is locked");
  await expect(page.getByText("The shift is on. Until 22:00.")).toBeVisible();
  await expect(page.getByText("Next: Two Sum (40 min)")).toBeVisible();
  await expect(page.getByRole("link", { name: "Emergency unlock" })).toHaveAttribute(
    "href",
    `${APP}/app/unlock`,
  );
  await page.close();
});

test("whitelist mode leaves the list, the app and the sign-in sites open", async () => {
  await serverSays({ whitelist: true });
  expect(await lands("http://open.test/")).toBe(`${BLOCKED}?d=open.test&m=1`);
  expect(await lands("http://study.test/")).toBe("http://study.test/");
  expect(await lands(`${APP}/app`)).toBe(`${APP}/app`);
});

test("ENF-16: the sites of the running session are open", async () => {
  await serverSays({ allowed: ["listed.test"] });
  expect(await lands("http://listed.test/")).toBe("http://listed.test/");
});

test("SIG-02, SIG-03, SIG-05: opening a listed site during a session counts once", async () => {
  visits.clear();
  await serverSays({ allowed: ["study.test"] });
  const page = await context.newPage();
  await page.goto("http://study.test/");
  await page.goto("http://unknown.test/");
  expect([...visits.values()]).toEqual([]);

  await page.goto("http://www.listed.test/a?private=1").catch(() => undefined);
  await expect(page).toHaveURL(`${BLOCKED}?d=www.listed.test&m=1`);
  await expect.poll(() => [...visits.values()]).toEqual(["listed.test"]);
  await page.reload();
  await page.goto("http://study.test/");
  await page.goBack();
  await expect(page).toHaveURL(`${BLOCKED}?d=www.listed.test&m=1`);
  await page.close();
  expect([...visits.values()]).toEqual(["listed.test"]);
  const [id] = [...visits.keys()];
  const shown = () => worker.evaluate(() => chrome.notifications.getAll());
  await expect.poll(async () => Object.keys(await shown())).toContain(`off_task:${id}`);
});

test("SIG-02: a listed site in the background counts only when the user turns to it", async () => {
  visits.clear();
  await serverSays({ now: OUTSIDE });
  const listed = await context.newPage();
  await listed.goto("http://listed.test/1");
  const work = await context.newPage();
  await work.goto("http://study.test/");
  await serverSays({ now: OUTSIDE, allowed: ["study.test"] });
  await listed.evaluate(() => history.pushState(null, "", "/2"));
  await listed.goto("http://www.listed.test/3");
  await work.waitForTimeout(500);
  expect([...visits.values()]).toEqual([]);
  await listed.bringToFront();
  await expect.poll(() => [...visits.values()]).toEqual(["listed.test"]);
  await listed.close();
  await work.close();
});

test("EXT-08: a page that is open already moves when the lock starts", async () => {
  await serverSays({ now: OUTSIDE });
  const page = await context.newPage();
  await page.goto("http://listed.test/read");
  await serverSays({});
  await expect(page).toHaveURL(`${BLOCKED}?d=listed.test&m=1`);
  // Nor does the back button bring it back.
  await page.goBack().catch(() => undefined);
  await expect(page).toHaveURL(`${BLOCKED}?d=listed.test&m=1`);
  await page.close();
});

test("the popup shows the status", async () => {
  await serverSays({});
  const page = await context.newPage();
  await page.goto(`chrome-extension://${EXTENSION_ID}/popup.html`);
  await expect(page.getByText("The shift is on. Until 22:00.")).toBeVisible();
  await page.close();
});

test("incognito windows are blocked too, once they are allowed", async () => {
  await serverSays({ now: OUTSIDE });
  const settings = await context.newPage();
  await settings.goto("chrome://extensions");
  await settings.evaluate(async (extensionId) => {
    // An unpacked extension only runs in developer mode after it is loaded again.
    await chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true });
    await chrome.developerPrivate.updateExtensionConfiguration({
      extensionId,
      incognitoAccess: true,
    });
  }, EXTENSION_ID);
  await settings.close();
  // Chrome loads the extension again when this changes.
  await expect.poll(() => send({ type: "hello" })).toMatchObject({ incognitoAllowed: true });
  worker = context.serviceWorkers().at(-1) ?? worker;

  const urls = () =>
    worker.evaluate(async () =>
      (await chrome.tabs.query({})).filter((t) => t.incognito).map((t) => t.url ?? ""),
    );
  await worker.evaluate(() =>
    chrome.windows.create({ incognito: true, url: "http://listed.test/open-before" }),
  );
  await expect.poll(urls).toEqual(["http://listed.test/open-before"]);
  await serverSays({});
  // Chrome shows its own error page in place of ours here: an extension that runs once for all
  // windows has no pages in incognito tabs. The site is locked all the same.
  await expect.poll(urls).toEqual([`${BLOCKED}?d=listed.test&m=1`]);
  const visit = (url: string) =>
    worker.evaluate(async (to) => {
      const tab = (await chrome.tabs.query({})).find((t) => t.incognito);
      await chrome.tabs.update(tab?.id ?? 0, { url: to });
    }, url);
  await visit("http://open.test/");
  await expect.poll(urls).toEqual(["http://open.test/"]);
  await visit("http://www.listed.test/new");
  await expect.poll(urls).toEqual([`${BLOCKED}?d=www.listed.test`]);
});

test("EXT-04: the lock starts by the alarm while the server is away", async () => {
  test.setTimeout(120_000);
  await serverSays({ now: "2027-01-05T12:59:50.000Z" });
  api.status = 503;
  const page = await context.newPage();
  await page.goto("http://listed.test/");
  await expect(page).toHaveURL(`${BLOCKED}?d=listed.test&m=1`, { timeout: 90_000 });
  await page.close();
});

test("EXT-04: a browser that starts again without the server is still locked", async () => {
  await serverSays({});
  api.status = 503;
  await context.close();
  await openBrowser();
  expect(await lands("http://listed.test/")).toBe(`${BLOCKED}?d=listed.test&m=1`);
  expect(await lands("http://open.test/")).toBe("http://open.test/");
  expect(await send({ type: "hello" })).toMatchObject({ userId: USER });
});

test("EXT-10: a refused token takes every rule away", async () => {
  await serverSays({});
  expect(await lands("http://listed.test/")).toContain(BLOCKED);
  await serverSays({ status: 401 });
  expect(await lands("http://listed.test/")).toBe("http://listed.test/");
  expect(await send({ type: "hello" })).toMatchObject({ userId: null });
});

// The last test: after it there is no extension.
test("SIG-09: removing the extension opens the exit page, with a token that stays out of requests", async () => {
  await serverSays({});
  const opened = context.waitForEvent("page");
  await worker.evaluate(() => chrome.management.uninstallSelf()).catch(() => undefined);
  const page = await opened;
  await expect(page).toHaveURL(`${APP}/exit#t=${BYE}`);
  expect(requests.filter((url) => url.includes("/exit"))).toEqual(["/exit"]);
});
