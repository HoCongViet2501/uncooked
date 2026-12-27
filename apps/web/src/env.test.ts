import { EXTENSION_ID } from "@repo/config";
import { describe, expect, it } from "vitest";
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
