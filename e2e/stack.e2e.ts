import { mkdtempSync, rmSync } from "node:fs";
import type { Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type BrowserContext, chromium, expect, type Page, test } from "@playwright/test";
import { z } from "zod";
import { EXTENSION_ID } from "../packages/config/src/extension";
import { openOutside, outside, RIGHT } from "./outside";
import {
  APP,
  clearTheWay,
  daysPass,
  forgetProblems,
  lateMorningZone,
  OUTSIDE_PORT,
  putFile,
  ROOT,
  runCron,
  sql,
} from "./stack";

// The whole product on a real Supabase, a real Worker and the built extension. Only the services of
// others are stand-ins (outside.ts), and days pass by moving the stored rows into the past.
const EXTENSION = join(ROOT, "apps/extension/.output/chrome-mv3-stack");
const MAIL = "http://127.0.0.1:54524/api/v1";
const EMAIL = "user@e2e.test";
const PROFILE = mkdtempSync(join(tmpdir(), "stack-"));
const LEETCODE = "e2e-user";
const DAY_MS = 86_400_000;

type Runtime = {
  sendMessage: (id: string, message: unknown, reply: (value: unknown) => void) => void;
  lastError?: { message: string };
};
declare const chrome: {
  runtime?: Runtime;
  management: { uninstallSelf: () => Promise<void> };
  alarms: { clearAll: () => Promise<boolean> };
  developerPrivate: {
    updateProfileConfiguration: (o: object) => Promise<void>;
    updateExtensionConfiguration: (o: object) => Promise<void>;
  };
};

let world: Server;
let context: BrowserContext;
let page: Page;
let userId = "";
const { zone, weekday } = lateMorningZone();

const button = (name: string | RegExp) => page.getByRole("button", { name });
const see = (text: string | RegExp) => expect(page.locator("body")).toContainText(text);
/** The local date in the zone of the user, some days from now. */
const dateIn = (days: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(new Date(Date.now() + days * DAY_MS));

const ask = (type: "hello" | "sync") =>
  page.evaluate(
    ([id, message]) =>
      new Promise<unknown>((resolve) => {
        const { runtime } = chrome;
        if (runtime?.sendMessage === undefined) resolve("no extension");
        else
          runtime.sendMessage(id, message, (reply) =>
            resolve(runtime.lastError === undefined ? reply : "no answer"),
          );
      }),
    [EXTENSION_ID, { type }] as const,
  );
/** After time passed in the database. What a user does must reach the extension without this. */
const sync = () => expect.poll(() => ask("sync")).toEqual({ ok: true });
/** Whether the extension shows its own page in place of the site. */
async function locked(host: string): Promise<boolean> {
  const tab = await context.newPage();
  await tab.goto(`http://${host}/`).catch(() => undefined);
  await tab.waitForLoadState();
  const url = tab.url();
  await tab.close();
  expect(url).toMatch(/^(chrome-extension:\/\/[a-p]{32}\/blocked\.html|http:\/\/)/);
  return url.startsWith("chrome-extension:");
}
const isLocked = (host: string) => expect.poll(() => locked(host)).toBe(true);
const isOpen = (host: string) => expect.poll(() => locked(host)).toBe(false);

/** The open day is the one of today; one run settles at most one day of a contract. */
async function catchUp() {
  for (let i = 0; i < 20; i++) {
    await runCron("tick");
    // Planning is spread over the half hour after a day is settled (PLAN_SPREAD_MIN); that time passes too.
    sql(
      `update public.day_plans set plan_after = now() where user_id = '${userId}' and plan_after > now()`,
    );
    const open = sql(
      `select date from public.day_plans where user_id = '${userId}' and settled_at is null and planned_at is not null`,
    );
    if (open === dateIn(0)) return;
  }
  throw new Error("the open day never became today");
}

/** From the board to "Cooked": session, Accepted on LeetCode, quiz. */
async function passNextTask() {
  await page.goto(`${APP}/app`);
  await page.getByRole("link", { name: "Next" }).first().click();
  await button("Start").click();
  await expect(button("Hand in")).toBeVisible({ timeout: 60_000 });
  const id = page.url().split("/").pop() ?? "";
  const slug = sql(`select candidate_id from public.tasks where id = '${id}'`);
  await button("Hand in").click();
  await see("No Accepted submission of yours after the start yet.");
  outside.accepted.unshift({
    titleSlug: slug,
    timestamp: String(Math.ceil(Date.now() / 1000) + 1),
  });
  // The page tells to wait between two checks.
  await expect(async () => {
    await button("Hand in").click();
    await expect(button("Start the quiz")).toBeVisible({ timeout: 4_000 });
  }).toPass({ timeout: 90_000 });
  await button("Start the quiz").click();
  await expect(async () => {
    if (await page.getByRole("heading", { name: "Cooked. Attempt" }).isVisible()) return;
    await page.getByLabel(RIGHT).check({ timeout: 1_000 });
    await button("Answer").click({ timeout: 1_000 });
    throw new Error("more questions");
  }).toPass({ timeout: 60_000 });
  return id;
}

test.beforeAll(async () => {
  clearTheWay(EMAIL);
  world = await openOutside(OUTSIDE_PORT);
  context = await chromium.launchPersistentContext(PROFILE, {
    channel: "chromium",
    locale: "en-US",
    timezoneId: zone,
    args: [
      `--disable-extensions-except=${EXTENSION}`,
      `--load-extension=${EXTENSION}`,
      `--host-resolver-rules=MAP *.test 127.0.0.1:${OUTSIDE_PORT}`,
    ],
  });
  context.setDefaultTimeout(20_000);
  await context.addInitScript((app) => {
    if (location.origin === app) localStorage.setItem("locale", "en");
  }, APP);
  page = context.pages()[0] ?? (await context.newPage());
  await page.goto("chrome://extensions");
  await page.evaluate(async (extensionId) => {
    await chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true });
    await chrome.developerPrivate.updateExtensionConfiguration({
      extensionId,
      incognitoAccess: true,
    });
  }, EXTENSION_ID);
});

test.afterAll(async () => {
  await context?.close();
  world?.close();
  rmSync(PROFILE, { recursive: true, force: true });
  forgetProblems();
});

test.afterEach(async () => {
  const { status, expectedStatus, title } = test.info();
  if (status === expectedStatus) return;
  console.info(
    `--- ${title}: ${page.url()}\n${await page
      .locator("body")
      .ariaSnapshot()
      .catch(() => "")}`,
  );
});

test.describe.configure({ mode: "serial" });

const Found = z.looseObject({ messages: z.array(z.looseObject({ ID: z.string() })) });
const Message = z.looseObject({ Text: z.string() });

test("signs in with the link in the mail", async () => {
  await page.goto(`${APP}/login`);
  await page.fill("#email", EMAIL);
  await button("Send sign-in link").click();
  await see("Link sent to");
  let link = "";
  await expect(async () => {
    const found = await fetch(`${MAIL}/search?query=to:${EMAIL}`);
    const [newest] = Found.parse(await found.json()).messages;
    const mail = await fetch(`${MAIL}/message/${newest?.ID}`);
    const { Text } = Message.parse(await mail.json());
    link = /https?:\/\/\S+\/auth\/v1\/verify\S+/.exec(Text)?.[0].replace(/[)\]>]+$/, "") ?? "";
    expect(link).not.toBe("");
  }).toPass();
  await page.goto(link);
  await see("I am 18 or older.");
  await page.getByRole("checkbox").check();
  await button("Save").click();
  await see("Choose a track");
  userId = sql(`select id from auth.users where email = '${EMAIL}'`);
  expect(sql(`select timezone from public.profiles where id = '${userId}'`)).toBe(zone);
});

test("onboarding: from a goal to a signed contract", async () => {
  await runCron("daily");
  outside.goal = {
    statement: "Solve 40 array problems",
    metric: "problems solved",
    target: "40",
    deadline: dateIn(60),
  };
  await button("Algorithms / LeetCode").click();
  await page.fill("#goal", "Solve 40 array problems in two months");
  await button("Normalise").click();
  await see("Review the goal");
  await button("Confirm the goal").click();

  await see("Sources and roadmap");
  await page.fill("#leetcode", LEETCODE);
  await button("Get a code").click();
  await button("Check the code").waitFor();
  await button("Check the code").click();
  await see("The code is not in the profile yet.");
  outside.aboutMe = `hello ${await page.locator("code").textContent()}`;
  await button("Check the code").click();
  await see(`Verified: ${LEETCODE}`);
  await button("Build the roadmap").click();
  await see("Solve 10 problems");
  await page.getByRole("link", { name: "Take the placement test" }).click();

  await button("Start").click();
  await button("I cannot solve it").click();
  await see("Level: ");
  await page.getByRole("link", { name: "Choose working hours" }).click();

  await see("Working hours per week");
  const hours = page.getByRole("group", { name: "Range 1" }).first();
  for (const day of await hours.getByRole("checkbox").all()) await day.check();
  await hours.getByLabel("From", { exact: true }).fill("14:00");
  await hours.getByLabel("To", { exact: true }).fill("15:20");
  await button("Save and check").click();
  await see("Enough hours.");
  await page.getByRole("link", { name: "Next step: the blocklist" }).click();

  await see("What to block");
  await page.getByLabel("Video").check();
  await page.fill("#custom", "listed.test");
  await button("Save the list").click();
  await see("Saved");
  await button("Check again").click();
  await see("The extension runs, incognito windows included.");
  await page.getByRole("link", { name: "Read the contract" }).click();

  await see("Type this sentence to sign");
  const sentence = page
    .locator("form", { has: page.locator("#sentence") })
    .locator("p")
    .first();
  await page.fill("#sentence", (await sentence.textContent()) ?? "");
  await button("Sign").click();
  await see("The first shift starts on");
  await sync();
  await isOpen("listed.test");
});

test("the first day: one order is cooked, the other becomes debt", async () => {
  daysPass(userId, 1);
  await catchUp();
  await page.goto(`${APP}/app`);
  await see("Cooked 0/2");
  await passNextTask();
  await page.goto(`${APP}/app`);
  await see("Cooked 1/2");

  daysPass(userId, 1);
  await catchUp();
  await page.goto(`${APP}/app`);
  await see("Debt: 1.");
  await see("Cooked 0/2");
  // Debt locks the list at any hour.
  await sync();
  await isLocked("listed.test");
  await isOpen("open.test");
});

test("a site that is added to the list is locked at once", async () => {
  await isOpen("another.test");
  await page.goto(`${APP}/app/contract`);
  const list = page.locator("#blacklist");
  await list.fill(`${await list.inputValue()}\nanother.test`);
  await button("Preview").click();
  await see("Block another.test");
  await button("Send the changes").click();
  await see("Recorded.");
  await isLocked("another.test");
});

test("the debt comes first, and paying it opens the list", async () => {
  const paid = await passNextTask();
  expect(sql(`select is_debt, status from public.tasks where id = '${paid}'`)).toBe("t|passed");
  await isOpen("listed.test");
  await page.goto(`${APP}/app/record`);
  await see("No debt.");
  await see("+1Unfinished when the shift ended");
  await see("−1Paid");
});

test("a shift locks the list until the quota is done, but for an emergency", async () => {
  // The shift of today began 35 minutes ago.
  sql(`update public.day_plans set windows = jsonb_build_array(windows -> 0 || jsonb_build_object(
    'startsAt', now() - interval '35 minutes', 'endsAt', now() + interval '45 minutes'))
    where user_id = '${userId}' and settled_at is null`);
  await runCron("grading");
  await runCron("grading");
  expect(sql(`select kind from public.violations where user_id = '${userId}'`)).toBe("late_start");
  await sync();
  await isLocked("listed.test");
  await isOpen("open.test");

  await page.goto(`${APP}/app/unlock`);
  await button("Request an unlock").click();
  await see("Can be confirmed in");
  await isLocked("listed.test");
  sql(`update public.unlocks set requested_at = requested_at - interval '31 minutes',
    eligible_at = eligible_at - interval '31 minutes' where user_id = '${userId}'`);
  await page.reload();
  await see("Type this sentence to unlock");
  const sentence = page
    .locator("form", { has: page.locator("#sentence") })
    .locator("p")
    .first();
  await page.fill("#sentence", (await sentence.textContent()) ?? "");
  await page.getByRole("button", { name: "Unlock", exact: true }).click();
  await see("Unlocked. Locks again at");
  await isOpen("listed.test");
  sql(`update public.unlocks set granted_at = granted_at - interval '16 minutes',
    expires_at = expires_at - interval '16 minutes' where user_id = '${userId}'`);
  await sync();
  await isLocked("listed.test");

  await passNextTask();
  await isLocked("listed.test");
  await passNextTask();
  await page.goto(`${APP}/app`);
  await see("Cooked 2/2");
  // The rest of the shift is on the daily budget.
  await isOpen("listed.test");
});

test("a day off is asked for in time, and a lockdown starts at once", async () => {
  daysPass(userId, 1);
  await catchUp();
  await page.goto(`${APP}/app`);
  await see("Cooked 0/2");
  await sync();
  await isOpen("open.test");
  await page.goto(`${APP}/app/time-off`);
  await page.fill("#rest-date", dateIn(3));
  await button("Request the day").click();
  await expect(button("Cancel")).toBeVisible();

  await page.getByRole("button", { name: "Lock", exact: true }).click();
  await button("Lock for 1 hours, no way back").click();
  await see("Locked until");
  // Only the allowlist opens in a lockdown, and it is empty.
  await isLocked("open.test");
});

test("the day off has no tasks", async () => {
  daysPass(userId, 3);
  await catchUp();
  await page.goto(`${APP}/app`);
  await see("No working hours today.");
  // Nothing was done on the day of the lockdown: two debts, and they lock on a day off too.
  await see("Debt: 2.");
  await sync();
  await isLocked("listed.test");
  await isOpen("open.test");
});

test("the week that ended has a report", async () => {
  daysPass(userId, 4);
  // The browser reports first, so that the contract does not look abandoned.
  await page.goto(`${APP}/app`);
  await sync();
  await catchUp();
  await runCron("hourly");
  await page.goto(`${APP}/app/report`);
  // The three days with tasks were 9, 8 and 7 days ago; on Monday and Tuesday the week that ended
  // holds only the later ones. A debt that was paid counts for the day it came from (REP-02).
  const [passed, assigned, percent] =
    weekday === 1 ? [0, 2, 0] : weekday === 2 ? [2, 4, 50] : [4, 6, 66];
  await see(`${passed}/${assigned} orders cooked (${percent}%). 2 owed.`);
  expect(sql(`select status from public.contracts where user_id = '${userId}'`)).toBe("active");
});

test("a sick day cancels the orders of today without debt", async () => {
  await page.goto(`${APP}/app/time-off`);
  await button("Take today as a sick day").click();
  await button("Yes, sick today").click();
  await expect(button(/sick/)).toHaveCount(0);
  const today = `user_id = '${userId}' and date = '${dateIn(0)}' and not is_debt`;
  expect(sql(`select distinct status from public.tasks where ${today}`)).toBe("cancelled");
  await page.goto(`${APP}/app/record`);
  await see("Sick day");
  await see("Open debt: 2");
});

test("another time zone is asked about, and counts from tomorrow", async () => {
  // As if the profile came from a trip; the browser is at home again.
  sql(`update public.profiles set timezone = 'Asia/Kolkata' where id = '${userId}'`);
  await page.goto(`${APP}/app`);
  await see("the contract on Asia/Kolkata time");
  await button(/^Change to /).click();
  await expect(button(/^Change to /)).toBeHidden();
  expect(
    sql(`select c.to_tz, c.effective_at = d.ends_at from public.timezone_changes c
      join public.day_plans d using (user_id) where user_id = '${userId}' and d.settled_at is null`),
  ).toBe(`${zone}|t`);
});

test("ending the contract opens everything at once and keeps the record", async () => {
  await sync();
  await isLocked("listed.test");
  await page.goto(`${APP}/app/end`);
  await see("4 orders cooked, 2 owed.");
  await page.fill("#phrase", "end contract");
  await button("End the contract").click();
  await page.waitForURL(`${APP}/app/record`);
  await isOpen("listed.test");
  expect(sql(`select status from public.contracts where user_id = '${userId}'`)).toBe("terminated");
  // EXIT-01: ending it openly is no entry in the discipline record; the debts stay in the log.
  await see("Unfinished when the shift ended");
  await see("Sick day");
  await expect(page.locator("body")).not.toContainText("Contract abandoned");
  await runCron("hourly");
  expect(mails()).toEqual([]);
});

/** The contract as it was before it ended, for another way out. No mail of the last one is left. */
function backInForce() {
  sql(`update public.contracts set status = 'active', last_warning_sent_at = null where user_id = '${userId}';
    delete from public.notifications where user_id = '${userId}'`);
  outside.mails.length = 0;
}
const mails = () => outside.mails.filter((m) => m.to.includes(EMAIL));

test("silence closes the kitchen over debt, then ends the contract with exactly one mail", async () => {
  backInForce();
  // The browser is off from now on.
  await context.serviceWorkers()[0]?.evaluate(() => chrome.alarms.clearAll());
  for (let day = 0; day < 4; day++) {
    daysPass(userId, 1);
    await catchUp();
    // The server was up all that time: a day was settled when it was over, not hours later.
    sql(
      `update public.day_plans set settled_at = ends_at + interval '2 minutes' where user_id = '${userId}' and settled_at > ends_at + interval '1 hour'`,
    );
  }
  const owed = sql(
    `select count(*) from public.tasks where user_id = '${userId}' and is_debt and status not in ('passed', 'failed', 'cancelled')`,
  );
  await runCron("hourly");
  expect(sql(`select status from public.contracts where user_id = '${userId}'`)).toBe("abandoned");
  await runCron("hourly");
  expect(mails()).toHaveLength(1);
  expect(mails()[0]?.text).toContain(`4 orders cooked, ${owed} owed.`);
  await page.goto(`${APP}/app/record`);
  await see("Contract abandoned");
  await see("Kitchen closed over debt");
});

test("removing the extension opens the last warning and ends the contract, without a mail", async () => {
  backInForce();
  await page.goto(`${APP}/app`);
  await expect.poll(() => ask("hello")).toMatchObject({ userId });
  await sync();
  const opened = context.waitForEvent("page");
  const [worker] = context.serviceWorkers();
  await worker?.evaluate(() => chrome.management.uninstallSelf()).catch(() => undefined);
  page = await opened;
  await see("Extension removed");
  await see("4 orders cooked");
  expect(page.url()).toBe(`${APP}/exit`);
  expect(sql(`select status from public.contracts where user_id = '${userId}'`)).toBe("abandoned");
  // The page was the last warning (EXIT-02).
  await runCron("hourly");
  expect(mails()).toEqual([]);
  expect(sql(`select count(*) from public.notifications where user_id = '${userId}'`)).toBe("0");
  expect(outside.unknown.filter((h) => !/huggingface\.co|api\.github\.com/.test(h))).toEqual([]);
});

test("files that nothing points to go after a day", async () => {
  await putFile("submissions", `${userId}/loose/old.jpg`, "image/jpeg");
  await putFile("submissions", `${userId}/loose/new.jpg`, "image/jpeg");
  sql(
    `update storage.objects set created_at = now() - interval '25 hours' where name = '${userId}/loose/old.jpg'`,
  );
  await runCron("daily");
  expect(sql(`select name from storage.objects where name like '${userId}/%'`)).toBe(
    `${userId}/loose/new.jpg`,
  );
});

test("deleting the account leaves nothing behind", async () => {
  await putFile("materials", `${userId}/draft/book.pdf`, "application/pdf");
  await page.goto(`${APP}/account`);
  await page.fill("#phrase", "delete account");
  await button("Delete the account").click();
  await see("The account is deleted.");
  expect(sql(`select count(*) from storage.objects where name like '${userId}/%'`)).toBe("0");
  expect(sql(`select count(*) from auth.users where id = '${userId}'`)).toBe("0");
  expect(sql(`select count(*) from public.contracts where user_id = '${userId}'`)).toBe("0");
  // The session is gone too, and the address may start over.
  await page.goto(`${APP}/app`);
  await see("Send sign-in link");
});
