import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { createEngine } from "../src/engine";
import { fromInside, fromOutside } from "../src/listen";
import { parseOrigins } from "../src/origins";
import { ALARM, chromePlatform } from "../src/platform";

export default defineBackground(() => {
  const origins = parseOrigins(import.meta.env);
  const platform = chromePlatform(origins.api, origins.app);
  const engine = createEngine(platform, origins.alwaysAllow);

  const start = () => {
    void platform.schedule();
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

  browser.tabs.onActivated.addListener(() => void engine.activated());
  browser.windows.onFocusChanged.addListener((windowId) => {
    if (windowId !== browser.windows.WINDOW_ID_NONE) void engine.activated();
  });
  browser.notifications.onClicked.addListener((key) => {
    void browser.notifications.clear(key);
    void browser.tabs.create({ url: `${origins.app}/app` });
  });
  // Chrome starts this script again whenever something happens.
  void engine.wake();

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
