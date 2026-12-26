import { describe, expect, it } from "vitest";
import { buildRules, hostOf } from "./rules";

const PAGE = "chrome-extension://abc/blocked.html";

/** What Chrome does with the rules, for one address. */
function visit(rules: ReturnType<typeof buildRules>, url: string): string {
  const host = new URL(url).hostname;
  const hit = rules
    .filter(({ condition: c }) => {
      const domains = c.requestDomains;
      return (
        (domains === undefined || domains.some((d) => host === d || host.endsWith(`.${d}`))) &&
        (c.regexFilter === undefined || new RegExp(c.regexFilter).test(url))
      );
    })
    .sort((a, b) => b.priority - a.priority)[0];
  if (hit?.action.type !== "redirect") return url;
  const to = hit.action.redirect.regexSubstitution.replace("\\1", "$1");
  return url.replace(new RegExp(hit.condition.regexFilter ?? ""), to);
}

describe("rules of the browser", () => {
  it("EXT-03: no lock, no rules", () => {
    expect(buildRules({ kind: "none" }, PAGE)).toEqual([]);
  });

  it("EXT-09: a blocked page gets the host and nothing else of the address", () => {
    const rules = buildRules({ kind: "blacklist", block: ["example.com"], allow: [] }, PAGE);
    for (const url of [
      "https://www.example.com/watch?v=secret#t=1",
      "https://name:password@www.example.com/a@b",
      "http://www.example.com",
      "https://www.example.com?q=1",
    ])
      expect(visit(rules, url)).toBe(`${PAGE}?d=www.example.com`);
    expect(visit(rules, "https://example.org/")).toBe("https://example.org/");
  });

  it("ENF-15: exceptions win over the list, in both modes", () => {
    const black = buildRules(
      { kind: "blacklist", block: ["example.com"], allow: ["docs.example.com"] },
      PAGE,
    );
    expect(visit(black, "https://docs.example.com/x")).toBe("https://docs.example.com/x");
    const white = buildRules({ kind: "whitelist", allow: ["example.org"] }, PAGE);
    expect(visit(white, "https://example.org/x")).toBe("https://example.org/x");
    expect(visit(white, "https://example.net/x")).toBe(`${PAGE}?d=example.net`);
  });

  it("an empty list blocks nothing, though Chrome reads an empty domain list as all domains", () => {
    expect(buildRules({ kind: "blacklist", block: [], allow: ["a.com"] }, PAGE)).toEqual([]);
    expect(buildRules({ kind: "whitelist", allow: [] }, PAGE)).toHaveLength(1);
  });

  it("only pages are blocked, not what a page loads", () => {
    for (const rule of buildRules({ kind: "whitelist", allow: ["a.com"] }, PAGE))
      expect(rule.condition.resourceTypes).toEqual(["main_frame"]);
  });
});

describe("hostOf", () => {
  it("knows web pages only", () => {
    expect(hostOf("https://www.example.com:8443/a")).toBe("www.example.com");
    for (const url of ["chrome://extensions", "file:///a", "about:blank", "", undefined])
      expect(hostOf(url)).toBeNull();
  });
});
