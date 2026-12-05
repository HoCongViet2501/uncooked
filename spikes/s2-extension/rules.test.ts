import { describe, expect, it } from "vitest";
import { buildRules, isBlocked } from "./rules.js";

const base = {
  blacklist: ["example.com", "youtube.com"],
  whitelist: ["example.org"],
  alwaysAllow: ["localhost", "127.0.0.1"],
  sessionAllow: [] as string[],
  redirect: "path" as const,
  extensionId: "abcdefghijklmnop",
};

describe("S2 buildRules", () => {
  it("free mode has no rules", () => {
    expect(buildRules({ ...base, mode: "free" })).toEqual([]);
  });

  it("blacklist mode redirects only listed domains at priority 1", () => {
    const rules = buildRules({ ...base, mode: "blacklist" });
    const redirects = rules.filter((r) => r.action.type === "redirect");
    expect(redirects).toHaveLength(1);
    expect(redirects[0]?.priority).toBe(1);
    expect(redirects[0]?.condition.requestDomains).toEqual(["example.com", "youtube.com"]);
    expect(redirects[0]?.condition.resourceTypes).toEqual(["main_frame"]);
    expect(redirects[0]?.action.redirect).toEqual({ extensionPath: "/blocked.html" });
  });

  it("whitelist mode is catch-all redirect plus allow rule", () => {
    const rules = buildRules({ ...base, mode: "whitelist" });
    const redirect = rules.find((r) => r.action.type === "redirect");
    const allow = rules.find((r) => r.action.type === "allow");
    expect(redirect?.condition.requestDomains).toBeUndefined();
    expect(redirect?.condition.resourceTypes).toEqual(["main_frame"]);
    expect(allow?.priority).toBe(2);
    expect(allow?.condition.requestDomains).toEqual(
      expect.arrayContaining(["example.org", "localhost", "127.0.0.1"]),
    );
  });

  it("ENF-16 session allow beats blacklist", () => {
    const policy = { ...base, mode: "blacklist" as const, sessionAllow: ["youtube.com"] };
    const allow = buildRules(policy).find((r) => r.action.type === "allow");
    expect(allow?.priority).toBe(2);
    expect(allow?.condition.requestDomains).toContain("youtube.com");
    expect(isBlocked(policy, "www.youtube.com")).toBe(false);
  });

  it("regex redirect passes the original domain to the blocked page", () => {
    const rules = buildRules({ ...base, mode: "blacklist", redirect: "regex" });
    const redirect = rules.find((r) => r.action.type === "redirect");
    expect(redirect?.condition.regexFilter).toBe("^https?://([^/]+).*$");
    expect(redirect?.action.redirect).toEqual({
      regexSubstitution: "chrome-extension://abcdefghijklmnop/blocked.html?d=\\1",
    });
  });

  it("rule ids are unique", () => {
    const rules = buildRules({ ...base, mode: "whitelist", sessionAllow: ["youtube.com"] });
    expect(new Set(rules.map((r) => r.id)).size).toBe(rules.length);
  });
});

describe("S2 isBlocked", () => {
  it("isBlocked matches subdomains", () => {
    expect(isBlocked({ ...base, mode: "blacklist" }, "m.youtube.com")).toBe(true);
  });

  it("isBlocked does not match lookalike domains", () => {
    expect(isBlocked({ ...base, mode: "blacklist" }, "notyoutube.com")).toBe(false);
  });

  it("whitelist mode blocks everything outside whitelist and always-allow", () => {
    const policy = { ...base, mode: "whitelist" as const };
    expect(isBlocked(policy, "example.net")).toBe(true);
    expect(isBlocked(policy, "example.org")).toBe(false);
    expect(isBlocked(policy, "localhost")).toBe(false);
  });

  it("free mode blocks nothing", () => {
    expect(isBlocked({ ...base, mode: "free" }, "youtube.com")).toBe(false);
  });
});
