import { buildRules, isBlocked } from "./rules.js";

/** @typedef {import("./rules.js").Policy} Policy */

/**
 * Replace all dynamic rules with the rules for `policy`, then optionally
 * re-navigate open tabs that the new policy blocks (DNR only sees new navigations).
 * @param {Omit<Policy, "extensionId">} input
 * @param {{ reloadOpenTabs?: boolean }} [options]
 */
async function setPolicy(input, options = {}) {
  const started = performance.now();
  const policy = { ...input, extensionId: chrome.runtime.id };
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: existing.map((r) => r.id),
    // Shape matches chrome.declarativeNetRequest.Rule; rules.js keeps plain strings.
    addRules: /** @type {chrome.declarativeNetRequest.Rule[]} */ (/** @type {unknown} */ (buildRules(policy))),
  });
  const rulesMs = Math.round(performance.now() - started);

  let reloaded = 0;
  if (options.reloadOpenTabs ?? true) {
    const tabs = await chrome.tabs.query({});
    for (const tab of tabs) {
      if (tab.id === undefined || !tab.url || !/^https?:/.test(tab.url)) continue;
      if (isBlocked(policy, new URL(tab.url).hostname)) {
        await chrome.tabs.update(tab.id, { url: tab.url });
        reloaded++;
      }
    }
  }
  await chrome.storage.local.set({ policy });
  return { rulesMs, reloaded };
}

async function incognitoAllowed() {
  return chrome.extension.isAllowedIncognitoAccess();
}

// Exposed for Playwright (serviceWorker.evaluate) and for manual testing from the SW console.
Object.assign(globalThis, { setPolicy, incognitoAllowed });

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "setPolicy") {
    setPolicy(message.policy, message.options).then(sendResponse);
    return true;
  }
  return false;
});
