import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { createEngine } from "../src/engine";
import { fromInside, fromOutside } from "../src/listen";
import { parseOrigins } from "../src/origins";
import { chromePlatform } from "../src/platform";

const ALARM = "minute";

export default defineBackground(() => {
  const origins = parseOrigins(import.meta.env);
  const engine = createEngine(chromePlatform(origins.api), origins.alwaysAllow);

  const start = () => {
    void browser.alarms.create(ALARM, { periodInMinutes: 1 });
    void engine.start();
  };
  browser.runtime.onInstalled.addListener(start);
  browser.runtime.onStartup.addListener(start);
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ALARM) void engine.tick();
  });
  browser.tabs.onUpdated.addListener((tabId, changed) => {
    if (changed.url !== undefined) void engine.navigated(tabId, changed.url);
  });

  // `true` keeps the channel open for an answer that comes later.
  const reply = (answer: Promise<unknown> | undefined, send: (value: unknown) => void) => {
    if (answer === undefined) return false;
    answer.then(send, () => send(null));
    return true;
  };
  browser.runtime.onMessageExternal.addListener((message, sender, send) =>
    reply(fromOutside(engine, origins.app, message, sender), send),
  );
  browser.runtime.onMessage.addListener((message, sender, send) =>
    reply(fromInside(engine, browser.runtime.id, message, sender), send),
  );
});
