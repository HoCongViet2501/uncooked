import { readFileSync } from "node:fs";
import { LOCALES } from "@repo/config";
import { describe, expect, it } from "vitest";
import { z } from "zod";

const Messages = z.strictObject({ description: z.strictObject({ message: z.string().min(1) }) });

describe("the description of the extension", () => {
  it.each(LOCALES)("%s: exists and is not longer than the store allows", (locale) => {
    const file = new URL(`../public/_locales/${locale}/messages.json`, import.meta.url);
    const { description } = Messages.parse(JSON.parse(readFileSync(file, "utf8")));
    expect(description.message.length).toBeLessThanOrEqual(132);
  });
});
