import type { BlockPolicy } from "@repo/core";

/** The part of chrome.declarativeNetRequest.Rule that is used here. */
export type Rule = {
  id: number;
  priority: number;
  action: { type: "redirect"; redirect: { regexSubstitution: string } } | { type: "allow" };
  condition: { requestDomains?: string[]; regexFilter?: string; resourceTypes: ["main_frame"] };
};

/**
 * The whole address must match, or what does not match is glued to the new one. Only the host is
 * passed on (CLAUDE.md rule 9), without a user name in front of it.
 */
const HOST_ONLY = "^https?://(?:[^/?#@]*@)?([^/?#@]+).*$";

/** blockPolicy as redirect rules: block at priority 1, exceptions at priority 2 (docs/spikes.md S2). */
export function buildRules(policy: BlockPolicy, blockedPage: string): Rule[] {
  if (policy.kind === "none") return [];
  const redirect: Rule = {
    id: 1,
    priority: 1,
    action: { type: "redirect", redirect: { regexSubstitution: `${blockedPage}?d=\\1` } },
    condition: {
      regexFilter: HOST_ONLY,
      resourceTypes: ["main_frame"],
      ...(policy.kind === "blacklist" ? { requestDomains: policy.block } : {}),
    },
  };
  // An empty list would mean every domain.
  if (policy.kind === "blacklist" && policy.block.length === 0) return [];
  if (policy.allow.length === 0) return [redirect];
  const allow: Rule = {
    id: 2,
    priority: 2,
    action: { type: "allow" },
    condition: { requestDomains: policy.allow, resourceTypes: ["main_frame"] },
  };
  return [redirect, allow];
}

/** The host of a web page; null for pages of the browser itself. */
export function hostOf(url: string | undefined): string | null {
  if (url === undefined || !URL.canParse(url)) return null;
  const { protocol, hostname } = new URL(url);
  return protocol === "http:" || protocol === "https:" ? hostname : null;
}

const HOST = /^(?=.{1,253}$)[a-z0-9-]+(\.[a-z0-9-]+)*(:\d{1,5})?$/i;

/** Any page can open this one with any text; only a host is shown (EXT-09). */
export function blockedHost(search: string): string | null {
  // "youtube.com." is the same site.
  const host = new URLSearchParams(search).get("d")?.replace(/\.(?=:|$)/, "") ?? null;
  return host !== null && HOST.test(host) ? host : null;
}

/** Where the extension itself sends a tab. The mark says that nobody opened it (SIG-02). */
export const movedTo = (blockedPage: string, host: string): string =>
  `${blockedPage}?d=${encodeURIComponent(host)}&m=1`;

/** The site a tab was sent to by its user, also if a rule sent it to the blocked page instead. */
export function openedHost(url: string, blockedPage: string): string | null {
  if (!url.startsWith(`${blockedPage}?`)) return hostOf(url);
  const { search, searchParams } = new URL(url);
  return searchParams.has("m") ? null : (blockedHost(search)?.split(":")[0] ?? null);
}
