import { describe, expect, it } from "vitest";
import { releaseProblems, requireRelease, webHeaders } from "./release";

const WEB = {
  VITE_SUPABASE_URL: "https://abc.supabase.co",
  VITE_SUPABASE_ANON_KEY: "sb_publishable_abc",
  VITE_API_ORIGIN: "https://api.app.example",
  VITE_CONTACT_EMAIL: "hello@app.example",
};
const EXTENSION = {
  VITE_SUPABASE_URL: "https://abc.supabase.co",
  VITE_API_ORIGIN: "https://api.app.example",
  VITE_APP_ORIGIN: "https://app.example",
};
const jwt = (role: string) =>
  ["{}", JSON.stringify({ role, ref: "abc" }), "x"].map((s) => btoa(s)).join(".");

describe("releaseProblems", () => {
  it("accepts a complete set of public addresses", () => {
    expect(releaseProblems("web", WEB)).toEqual([]);
    expect(releaseProblems("extension", EXTENSION)).toEqual([]);
    expect(releaseProblems("web", { ...WEB, VITE_SUPABASE_ANON_KEY: jwt("anon") })).toEqual([]);
  });

  it("names every missing value, also one that is only spaces", () => {
    expect(releaseProblems("web", {})).toEqual([
      "VITE_SUPABASE_URL is missing",
      "VITE_API_ORIGIN is missing",
      "VITE_SUPABASE_ANON_KEY is missing",
      "VITE_CONTACT_EMAIL is missing",
    ]);
    expect(releaseProblems("extension", { ...EXTENSION, VITE_APP_ORIGIN: " " })).toEqual([
      "VITE_APP_ORIGIN is missing",
    ]);
  });

  it.each([
    "http://api.app.example",
    "https://localhost",
    "https://app.localhost",
    "https://127.0.0.1",
    "https://192.168.1.4",
    "https://[::1]",
    "https://my-mac.local",
    "https://my-mac",
    "api.app.example",
    "https://api.app.example/v1",
    "https://api.app.example/",
    "https://user:secret@api.app.example",
    "https://api.app.example?x=1",
    "https://api.app.example; script-src *",
    " https://api.app.example",
    "https://*.workers.dev",
    "https://a.example;script-src",
    "https://a.example,b",
    "https://localhost.",
  ])("refuses %s as an address", (address) => {
    const problems = releaseProblems("web", { ...WEB, VITE_API_ORIGIN: address });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^VITE_API_ORIGIN must be/);
  });

  it("refuses a secret key of Supabase where the public one belongs, and does not print it", () => {
    for (const key of ["sb_secret_abc", jwt("service_role")]) {
      const problems = releaseProblems("web", { ...WEB, VITE_SUPABASE_ANON_KEY: key });
      expect(problems).toEqual(["VITE_SUPABASE_ANON_KEY is not a public key of Supabase"]);
    }
  });

  it("refuses optional values with which the app would not start; empty ones are fine", () => {
    const optional = {
      VITE_EXTENSION_ID: "",
      VITE_EXTENSION_URL: "",
      VITE_AUTH_PROVIDERS: "github, google",
    };
    expect(releaseProblems("web", { ...WEB, ...optional })).toEqual([]);
    expect(
      releaseProblems("web", {
        ...WEB,
        VITE_EXTENSION_ID: "abc",
        VITE_EXTENSION_URL: "http://store.example/x",
        VITE_AUTH_PROVIDERS: "facebook",
      }),
    ).toEqual([
      "VITE_EXTENSION_ID is not the id of an extension",
      "VITE_EXTENSION_URL must be an https address",
      "VITE_AUTH_PROVIDERS may contain github and google only",
    ]);
  });

  it("refuses a contact address that is none", () => {
    expect(releaseProblems("web", { ...WEB, VITE_CONTACT_EMAIL: "me" })).toEqual([
      "VITE_CONTACT_EMAIL must be an email address",
    ]);
  });
});

it("requireRelease stops the build and names the problem", () => {
  expect(() => requireRelease("web", WEB)).not.toThrow();
  expect(() => requireRelease("web", { ...WEB, VITE_API_ORIGIN: "" })).toThrow(
    "VITE_API_ORIGIN is missing",
  );
});

describe("webHeaders", () => {
  const headers = webHeaders(WEB);

  it("allows scripts of the app only, and connections to its API and Supabase only", () => {
    const policy = /Content-Security-Policy: (.*)/.exec(headers)?.[1]?.split("; ");
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("script-src 'self'");
    expect(policy).toContain("connect-src https://api.app.example https://abc.supabase.co");
    // These do not fall back to default-src.
    for (const name of ["base-uri", "form-action", "frame-ancestors"])
      expect(policy).toContain(`${name} 'none'`);
    // The typeface is a file of the app.
    expect(headers).toContain("font-src 'self';");
    expect(headers).not.toContain("unsafe");
  });

  it("is a rule for every path that the host understands", () => {
    const [first, ...rest] = headers.trimEnd().split("\n");
    expect(first).toBe("/*");
    for (const line of rest) expect(line).toMatch(/^ {2}[A-Za-z-]+: \S/);
    // The host ignores longer lines.
    for (const line of rest) expect(line.length).toBeLessThan(2000);
    expect(headers).toContain("  Referrer-Policy: no-referrer\n");
    expect(headers).toContain("  X-Content-Type-Options: nosniff\n");
  });
});
