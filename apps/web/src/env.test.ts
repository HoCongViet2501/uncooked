import { EXTENSION_ID } from "@repo/config";
import { describe, expect, it } from "vitest";
import { releaseProblems } from "../../../packages/config/src/release";
import { parseWebEnv } from "./env";

const base = {
  VITE_SUPABASE_URL: "http://127.0.0.1:54521",
  VITE_SUPABASE_ANON_KEY: "anon",
  VITE_API_ORIGIN: "http://localhost:8787",
};

describe("web env", () => {
  it("parses the public variables; OAuth providers default to none", () => {
    expect(parseWebEnv(base)).toEqual({
      ...base,
      VITE_EXTENSION_ID: EXTENSION_ID,
      authProviders: [],
      contactEmail: undefined,
      extensionUrl: undefined,
    });
    // The empty lines of a copied .env.example count as missing.
    const empty = { VITE_EXTENSION_ID: "", VITE_EXTENSION_URL: "", VITE_AUTH_PROVIDERS: "" };
    expect(parseWebEnv({ ...base, ...empty })).toEqual(parseWebEnv(base));
    const url = "https://chromewebstore.google.com/detail/x";
    expect(parseWebEnv({ ...base, VITE_EXTENSION_URL: url }).extensionUrl).toBe(url);
    expect(parseWebEnv({ ...base, VITE_CONTACT_EMAIL: "" }).contactEmail).toBeUndefined();
    expect(parseWebEnv({ ...base, VITE_CONTACT_EMAIL: "a@b.example" }).contactEmail).toBe(
      "a@b.example",
    );
    expect(parseWebEnv({ ...base, VITE_AUTH_PROVIDERS: "github, google" }).authProviders).toEqual([
      "github",
      "google",
    ]);
  });

  it("rejects missing variables and unknown providers", () => {
    expect(() => parseWebEnv({ ...base, VITE_SUPABASE_URL: undefined })).toThrow();
    expect(() => parseWebEnv({ ...base, VITE_AUTH_PROVIDERS: "facebook" })).toThrow();
    expect(() => parseWebEnv({ ...base, VITE_CONTACT_EMAIL: "nobody" })).toThrow();
    // It becomes a link.
    expect(() => parseWebEnv({ ...base, VITE_EXTENSION_URL: "javascript:alert(1)" })).toThrow();
  });
});

describe("the check of a release", () => {
  const release = {
    VITE_SUPABASE_URL: "https://abc.supabase.co",
    VITE_SUPABASE_ANON_KEY: "sb_publishable_x",
    VITE_API_ORIGIN: "https://api.app.example",
    VITE_CONTACT_EMAIL: "privacy@app.example",
  };
  const starts = (env: Record<string, string>) => {
    try {
      parseWebEnv(env);
      return true;
    } catch {
      return false;
    }
  };

  // A value that passes the build but stops the app would be a blank page.
  it.each([
    ["VITE_CONTACT_EMAIL", ["a+b@x.example", "t\u00ean@app.example", "a..b@x.com", ".a@x.com"]],
    ["VITE_CONTACT_EMAIL", ["a@b.c", "a@my_host.com", "nobody", "o'neil@x.example"]],
    ["VITE_EXTENSION_ID", ["", "abc", "a".repeat(32), "z".repeat(32)]],
    ["VITE_EXTENSION_URL", ["", "https://", "https://x", "http://x.example", "https://a b"]],
    [
      "VITE_AUTH_PROVIDERS",
      ["", "github", "github,", " github , google", "facebook", "github google"],
    ],
  ])("%s: refuses exactly the values with which the app does not start", (name, values) => {
    for (const value of values) {
      const env = { ...release, [name]: value };
      expect([value, releaseProblems("web", env).length === 0]).toEqual([value, starts(env)]);
    }
  });
});
