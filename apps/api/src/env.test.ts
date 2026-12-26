import { describe, expect, it } from "vitest";
import { fakeExtension, parseEnv } from "./env";

describe("env", () => {
  it("parses the required bindings and rejects missing ones", () => {
    const env = {
      SUPABASE_URL: "http://127.0.0.1:54521",
      SUPABASE_SERVICE_ROLE_KEY: "key",
      APP_ORIGIN: "http://localhost:5173",
    };
    expect(parseEnv(env)).toEqual(env);
    expect(() => parseEnv({ ...env, SUPABASE_SERVICE_ROLE_KEY: "" })).toThrow();
    expect(() => parseEnv({ ...env, APP_ORIGIN: "not a url" })).toThrow();
  });

  it("ONB-16: the simulated extension works only with a local Supabase", () => {
    const env = (url: string, flag?: string) =>
      parseEnv({
        SUPABASE_URL: url,
        SUPABASE_SERVICE_ROLE_KEY: "k",
        APP_ORIGIN: "http://localhost:5173",
        ...(flag === undefined ? {} : { DEV_FAKE_EXTENSION: flag }),
      });
    expect(fakeExtension(env("http://127.0.0.1:54521", "true"))).toBe(true);
    expect(fakeExtension(env("http://127.0.0.1:54521", "false"))).toBe(false);
    expect(fakeExtension(env("http://127.0.0.1:54521"))).toBe(false);
    // .env.example ships the name without a value.
    expect(fakeExtension(env("http://127.0.0.1:54521", ""))).toBe(false);
    expect(fakeExtension(env("https://abc.supabase.co", "true"))).toBe(false);
  });

  it("normalises APP_ORIGIN to a bare origin (a trailing slash would break CORS)", () => {
    expect(
      parseEnv({
        SUPABASE_URL: "http://x.test",
        SUPABASE_SERVICE_ROLE_KEY: "k",
        APP_ORIGIN: "http://localhost:5173/",
      }).APP_ORIGIN,
    ).toBe("http://localhost:5173");
  });
});
