import { APP_NAME, PERSONA_NAME } from "@repo/config";
import { browser } from "wxt/browser";
import type { Platform } from "./engine";
import type { Rule } from "./rules";

const KEY = "state";
const TIMEOUT_MS = 10_000;
type BrowserRule = Parameters<
  typeof browser.declarativeNetRequest.updateDynamicRules
>[0]["addRules"];

export const ALARM = "minute";

export const blockedPage = () => browser.runtime.getURL("/blocked.html");

/** The engine's view of Chrome and the network. */
export function chromePlatform(apiOrigin: string, appOrigin: string): Platform {
  return {
    now: Date.now,
    load: async () => (await browser.storage.local.get(KEY))[KEY],
    save: (stored) => browser.storage.local.set({ [KEY]: stored }),
    // An alarm of the same name replaces the old one.
    schedule: async () => {
      await browser.alarms.create(ALARM, { periodInMinutes: 1 });
    },
    async setRules(rules: Rule[]) {
      const old = await browser.declarativeNetRequest.getDynamicRules();
      await browser.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: old.map((r) => r.id),
        addRules: rules as BrowserRule,
      });
    },
    async tabs() {
      const [tabs, windows] = await Promise.all([browser.tabs.query({}), browser.windows.getAll()]);
      const inUse = new Set(windows.filter((w) => w.focused).map((w) => w.id));
      return tabs.flatMap((t) =>
        t.id === undefined
          ? []
          : [
              {
                id: t.id,
                url: t.url,
                watching: t.active && inUse.has(t.windowId),
                audible: t.audible === true,
              },
            ],
      );
    },
    async show(tabId, url) {
      await browser.tabs.update(tabId, { url });
    },
    incognitoAllowed: () => browser.extension.isAllowedIncognitoAccess(),
    async sync(token, body) {
      const signal = AbortSignal.timeout(TIMEOUT_MS);
      const request = fetch(`${apiOrigin}/ext/sync`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify(body),
        // Signed in on the web or not makes no difference here.
        credentials: "omit",
        signal,
      });
      const response = await request.catch((error: unknown) => {
        if (signal.aborted) return new Response(null, { status: 504 });
        throw error;
      });
      const json: unknown = await response.json().catch(() => null);
      return { status: response.status, json };
    },
    async notify(key, message) {
      await browser.notifications.create(key, {
        type: "basic",
        iconUrl: "/icon/128.png",
        title: PERSONA_NAME,
        contextMessage: APP_NAME,
        message,
      });
    },
    // What follows "#" is never sent to whoever hosts the web app (SIG-09).
    async setExit(token) {
      await browser.runtime.setUninstallURL(token === null ? "" : `${appOrigin}/exit#t=${token}`);
    },
    newId: () => crypto.randomUUID(),
    blockedPage: blockedPage(),
    log: (message) => console.warn(message),
  };
}
