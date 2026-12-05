// S4 automated attempt. Skipped unless NANO=1. NANO_CHANNEL=chromium|chrome, NANO_FULL=1 runs the 20 fixtures.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, test } from "@playwright/test";

const EXT = import.meta.dirname;

test("S4 nano availability and classification", async () => {
  test.skip(process.env.NANO !== "1", "set NANO=1");
  test.setTimeout(30 * 60_000);
  const channel = process.env.NANO_CHANNEL ?? "chromium";
  const context = await chromium.launchPersistentContext(
    process.env.NANO_PROFILE ?? mkdtempSync(join(tmpdir(), "s4-")),
    {
      channel,
      headless: false,
      args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
    },
  );
  try {
    const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker", { timeout: 10_000 }));
    const id = new URL(sw.url()).host;
    const page = await context.newPage();
    if (process.env.NANO_FULL === "1") {
      await page.goto(`chrome-extension://${id}/nano.html`);
      await page.waitForSelector("#result[data-done=true]", { timeout: 29 * 60_000 });
      console.log(await page.textContent("#result"));
    } else {
      await page.goto(`chrome-extension://${id}/blocked.html`);
      const availability = await page.evaluate(async () => {
        const lm = (globalThis as unknown as { LanguageModel?: { availability(): Promise<string> } }).LanguageModel;
        return lm ? lm.availability() : "no LanguageModel global";
      });
      console.log(`channel=${channel} ua=${await page.evaluate(() => navigator.userAgent)} availability=${availability}`);
    }
  } finally {
    await context.close();
  }
});
