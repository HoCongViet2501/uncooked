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
