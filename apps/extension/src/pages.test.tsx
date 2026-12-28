// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../entrypoints/popup/App";
import { BlockedPage } from "./BlockedPage";
import { blockedHost } from "./rules";
import type { View } from "./schemas";
import { untilText } from "./until";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => vi.useFakeTimers({ now: new Date("2031-01-01T00:00:00Z") }));
afterEach(() => vi.useRealTimers());

const LOCKED: View = {
  now: "2027-01-05T13:30:00.000Z",
  connected: true,
  incognitoAllowed: true,
  locale: "en",
  status: "WINDOW_LOCK",
  endsAt: "2027-01-05T15:00:00.000Z",
  tz: "Asia/Ho_Chi_Minh",
  hostBlocked: true,
  usedMin: 12,
  budgetMin: 30,
  board: {
    next: { id: "t", title: "Two Sum", timeboxMin: 40 },
    debts: 2,
    done: 1,
    quota: 3,
  },
};

async function show(view: View, page: "blocked" | "popup" = "blocked") {
  const ask = vi.fn(async (_host: string | null, _fresh: boolean) => view);
  const el = document.createElement("div");
  const props = { ask, appOrigin: "https://app.example" };
  await act(async () =>
    createRoot(el).render(
      page === "blocked" ? <BlockedPage host="youtube.com:8443" {...props} /> : <App {...props} />,
    ),
  );
  const links = [...el.querySelectorAll("a")].map((a) => a.getAttribute("href"));
  return { el, ask, links, text: el.textContent ?? "" };
}

describe("blocked page", () => {
  it("EXT-09: says why, until when, what is owed, what is next, and where to unlock", async () => {
    const { text, links, ask } = await show(LOCKED);
    for (const part of [
      "youtube.com:8443 is locked",
      "The shift is on. Until 22:00.",
      "Open debt: 2",
      "Orders done today: 1/3",
      "Leisure minutes today: 12/30",
      "Next: Two Sum (40 min)",
    ])
      expect(text).toContain(part);
    expect(links).toEqual(["https://app.example/app", "https://app.example/app/unlock"]);
    // First what is known, then what the server says.
    expect(ask.mock.calls).toEqual([
      ["youtube.com", false],
      ["youtube.com", true],
    ]);
  });

  it("offers the site again once it is open, and no unlock", async () => {
    const { links, text } = await show({
      ...LOCKED,
      status: "FREE",
      endsAt: null,
      hostBlocked: false,
    });
    expect(text).toContain("no longer locked");
    expect(links).toEqual(["https://youtube.com:8443/", "https://app.example/app"]);
  });

  it("EXT-09: takes a host from the address and nothing else", () => {
    expect(blockedHost("?d=www.example.com")).toBe("www.example.com");
    expect(blockedHost("?d=localhost:5173")).toBe("localhost:5173");
    expect(blockedHost("?d=youtube.com.")).toBe("youtube.com");
    expect(blockedHost("?d=youtube.com.:8443")).toBe("youtube.com:8443");
    for (const bad of ["", "?d=", "?d=a.com/x", "?d=Call%20this%20number", "?d=a@b.com", "?d=a..b"])
      expect(blockedHost(bad)).toBeNull();
  });

  it("gives the day too when the lock ends on another one", () => {
    const now = "2027-01-05T13:30:00Z";
    const tz = "America/New_York";
    expect(untilText("2027-01-06T04:59:00Z", tz, "en", now)).toBe("23:59");
    expect(untilText("2027-01-06T05:00:00Z", tz, "en", now)).toContain("01/06");
  });
});

describe("popup", () => {
  it("shows the same status and warns about incognito windows", async () => {
    const { text, el } = await show({ ...LOCKED, incognitoAllowed: false }, "popup");
    expect(text).toContain("Uncooked");
    expect(text).toContain("Until 22:00");
    expect(document.documentElement.lang).toBe("en");
    expect(el.querySelector("[role=alert]")?.textContent).toContain("incognito");
  });

  it("without a connection only says how to connect, in the default language", async () => {
    const { text, links } = await show({ ...LOCKED, connected: false, locale: null }, "popup");
    expect(text).toContain("Chưa kết nối");
    expect(text).not.toContain("Two Sum");
    expect(links).toEqual(["https://app.example/app"]);
  });
});
