// Pure DNR rule builder for the S2 spike. Mirrors blockPolicy (rules-spec §8):
// priority 1 redirects, priority 2 allows (ALWAYS_ALLOW, session allowedDomains, whitelist).

/**
 * @typedef {{
 *   mode: "free" | "blacklist" | "whitelist",
 *   blacklist: string[],
 *   whitelist: string[],
 *   alwaysAllow: string[],
 *   sessionAllow: string[],
 *   redirect: "path" | "regex",
 *   extensionId: string,
 * }} Policy
 *
 * @typedef {{
 *   id: number,
 *   priority: number,
 *   action: { type: "redirect" | "allow", redirect?: { extensionPath?: string, regexSubstitution?: string } },
 *   condition: { requestDomains?: string[], regexFilter?: string, resourceTypes: string[] },
 * }} Rule
 */

const REDIRECT_PRIORITY = 1;
const ALLOW_PRIORITY = 2;

/** @param {Policy} policy @returns {string[]} */
function allowedDomains(policy) {
  const extra = policy.mode === "whitelist" ? policy.whitelist : [];
  return [...new Set([...policy.alwaysAllow, ...policy.sessionAllow, ...extra])];
}

/** @param {Policy} policy @returns {Rule[]} */
export function buildRules(policy) {
  if (policy.mode === "free") return [];

  /** @type {Rule["condition"]} */
  const redirectCondition = { resourceTypes: ["main_frame"] };
  if (policy.mode === "blacklist") redirectCondition.requestDomains = [...policy.blacklist];

  /** @type {Rule["action"]["redirect"]} */
  let redirect = { extensionPath: "/blocked.html" };
  if (policy.redirect === "regex") {
    redirectCondition.regexFilter = "^https?://([^/]+).*$";
    redirect = { regexSubstitution: `chrome-extension://${policy.extensionId}/blocked.html?d=\\1` };
  }

  /** @type {Rule[]} */
  const rules = [
    { id: 1, priority: REDIRECT_PRIORITY, action: { type: "redirect", redirect }, condition: redirectCondition },
  ];
  const allow = allowedDomains(policy);
  if (allow.length > 0) {
    rules.push({
      id: 2,
      priority: ALLOW_PRIORITY,
      action: { type: "allow" },
      condition: { requestDomains: allow, resourceTypes: ["main_frame"] },
    });
  }
  return rules;
}

/** @param {string} hostname @param {string} domain */
function matchesDomain(hostname, domain) {
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

/** Same decision as the rules, for tabs that are already open. @param {Policy} policy @param {string} hostname */
export function isBlocked(policy, hostname) {
  if (policy.mode === "free") return false;
  if (allowedDomains(policy).some((d) => matchesDomain(hostname, d))) return false;
  if (policy.mode === "whitelist") return true;
  return policy.blacklist.some((d) => matchesDomain(hostname, d));
}
