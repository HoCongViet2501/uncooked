// @vitest-environment jsdom
import { REPORT } from "@repo/config";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browser, button, json, see, text } from "./dom-harness";

const WEEK = {
  week: 50,
  from: "2026-12-07",
  to: "2026-12-13",
  assigned: 14,
  passed: 13,
  percent: 92,
  debts: 1,
  violations: 3,
  leisureMin: 95,
  leisureTasks: 2,
  forecast: { date: "2027-01-11", lateDays: -79 },
};
let page: ReturnType<typeof browser>;
let reports: () => Response;
let active: boolean;

beforeEach(() => {
  active = true;
  reports = () => json({ reports: [WEEK] });
  page = browser(async (url) => {
    const { pathname } = new URL(url);
    if (pathname === "/me")
      return json({
        profile: {
          displayName: null,
          timezone: "Asia/Ho_Chi_Minh",
          ageConfirmed: true,
          locale: "en",
        },
        ready: true,
        hasActiveContract: active,
        onboarding: null,
      });
    return pathname === "/me/reports" ? reports() : json({ board: null });
  });
});
afterEach(() => page.close());

describe("the weekly report", () => {
  it("REP-08: the numbers in the words of the persona, newest first", async () => {
    const before = { ...WEEK, week: 49, from: "2026-11-30", to: "2026-12-06", forecast: null };
    reports = () => json({ reports: [WEEK, before] });
    page.open("/app/report");
    await see(
      "Week 50: 13/14 orders cooked (92%). 1 owed. 3 violations. Lost 1h35 = 2 orders. Goal expected on 2027-01-11, 2 months early.",
    );
    const titles = [...document.querySelectorAll("h2")].map((h) => h.textContent);
    expect(titles).toHaveLength(2);
    expect(titles[0]).toMatch(/12\/7\/2026.*12\/13\/2026/);
    expect(titles[1]).toMatch(/11\/30\/2026.*12\/6\/2026/);
    expect(text()).not.toContain(`The latest ${REPORT.HISTORY} weeks`);
  });

  it("REP-08: says so when older ones are not shown", async () => {
    reports = () =>
      json({
        reports: Array.from({ length: REPORT.HISTORY }, (_, i) => ({
          ...WEEK,
          from: `2026-0${1 + (i % 9)}-0${1 + Math.floor(i / 9)}`,
        })),
      });
    page.open("/app/report");
    await see(`The latest ${REPORT.HISTORY} weeks`);
  });

  it("REP-08: in the language that is chosen now", async () => {
    page.open("/app/report");
    await see("Week 50");
    const select = document.getElementById("locale") as HTMLSelectElement;
    select.value = "vi";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await see("Tuần 50: 13/14 order chín (92%). Nợ 1. Vi phạm 3. Mất 1h35 = 2 order.");
  });

  it("REP-01: before the first Sunday it says when there will be one", async () => {
    reports = () => json({ reports: [] });
    page.open("/app");
    await see("Weekly report");
    [...document.querySelectorAll("a")].find((a) => a.textContent === "Weekly report")?.click();
    await see("No report yet. The first one comes when the first Sunday is over.");
    expect(location.pathname).toBe("/app/report");
  });

  it("can be asked again when the server did not answer", async () => {
    reports = () => json({}, 500);
    page.open("/app/report");
    await vi.waitFor(() => expect(button("Try again")).toBeDefined(), { timeout: 9000 });
    reports = () => json({ reports: [WEEK] });
    button("Try again").click();
    await see("Week 50");
  }, 12_000);

  it("OUT-06: without a contract only the record is open", async () => {
    active = false;
    page.open("/app/report");
    await vi.waitFor(() => expect(location.pathname).toBe("/onboarding"));
    page.close();
  });
});
