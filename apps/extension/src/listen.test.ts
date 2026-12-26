import { describe, expect, it, vi } from "vitest";
import type { Engine } from "./engine";
import { fromInside, fromOutside } from "./listen";
import { parseOrigins } from "./origins";

const APP = "https://app.example";
const ID = "11111111-1111-4111-8111-111111111111";
const connect = {
  type: "connect",
  userId: ID,
  deviceId: ID,
  token: "t".repeat(43),
  uninstallToken: "b".repeat(43),
};

function fake() {
  const outside = vi.fn(async () => "out");
  const inside = vi.fn(async () => "in");
  return { outside, inside, engine: { outside, inside } as unknown as Engine };
}

describe("messages", () => {
  it("EXT-10: only the web app is heard, to the letter of its origin", async () => {
    const { engine, outside } = fake();
    for (const origin of [
      undefined,
      "null",
      "http://app.example",
      "https://app.example:8443",
      "https://app.example.evil.com",
      "https://sub.app.example",
    ])
      expect(fromOutside(engine, APP, connect, { origin })).toBeUndefined();
    expect(outside).not.toHaveBeenCalled();
    expect(await fromOutside(engine, APP, connect, { origin: APP })).toBe("out");
  });

  it("EXT-10: anything but the known messages is dropped", () => {
    const { engine, outside } = fake();
    for (const message of [
      null,
      "sync",
      { type: "view", host: null, fresh: true },
      { ...connect, token: "short" },
      { ...connect, uninstallToken: "https://evil.example/#" },
      { ...connect, api: "https://evil.example" },
      { type: "sync", more: 1 },
    ])
      expect(fromOutside(engine, APP, message, { origin: APP })).toBeUndefined();
    expect(outside).not.toHaveBeenCalled();
  });

  it("the view is only for the pages of this extension", async () => {
    const { engine } = fake();
    const view = { type: "view", host: "a.com", fresh: false };
    expect(fromInside(engine, "me", view, { id: "other" })).toBeUndefined();
    expect(fromInside(engine, "me", connect, { id: "me" })).toBeUndefined();
    expect(await fromInside(engine, "me", view, { id: "me" })).toBe("in");
  });
});

describe("origins", () => {
  it("ENF-15: the app, the API, the sign-in server and the sign-in sites are always open", () => {
    const origins = parseOrigins({
      VITE_APP_ORIGIN: "https://app.example/",
      VITE_API_ORIGIN: "https://api.example",
      VITE_SUPABASE_URL: "https://x.supabase.co",
    });
    expect(origins).toEqual({
      app: "https://app.example",
      api: "https://api.example",
      alwaysAllow: [
        "app.example",
        "api.example",
        "x.supabase.co",
        "github.com",
        "accounts.google.com",
      ],
    });
  });
});
