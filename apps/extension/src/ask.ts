import { browser } from "wxt/browser";
import { type InsideMessage, View } from "./schemas";

/** What a page of the extension shows, from the background. */
export async function askView(host: string | null, fresh: boolean): Promise<View> {
  const message: InsideMessage = { type: "view", host, fresh };
  return View.parse(await browser.runtime.sendMessage(message));
}
