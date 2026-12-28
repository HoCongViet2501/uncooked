import { APP_NAME, LOCALES } from "@repo/config";
import { describe, expect, it } from "vitest";
import { deletePhrase, privacyPolicy } from "./account";
import { exitPhrase } from "./exit";

describe("privacy page", () => {
  it("ACC-05: the same sections in every language, none of them empty", () => {
    const [first, ...others] = LOCALES.map((l) => privacyPolicy(l));
    expect(first?.sections.length).toBeGreaterThan(4);
    for (const { title, intro, sections } of [first, ...others].filter((p) => p !== undefined)) {
      expect(title).not.toBe("");
      expect(intro).toContain(APP_NAME);
      expect(sections.map((s) => s.items.length)).toEqual(
        first?.sections.map((s) => s.items.length),
      );
      for (const s of sections)
        for (const line of [s.title, ...s.items]) expect(line.trim()).not.toBe("");
    }
  });

  it("ACC-05: names everyone who receives data, and what the free AI may do with it", () => {
    for (const locale of LOCALES) {
      const text = JSON.stringify(privacyPolicy(locale));
      for (const name of [
        "Supabase",
        "Cloudflare",
        "Google Gemini",
        "OpenRouter",
        "LeetCode",
        "GitHub",
        "Resend",
        "Limited Use",
      ])
        expect(text, `${locale} ${name}`).toContain(name);
    }
    expect(JSON.stringify(privacyPolicy("en"))).toContain("may be read by people");
  });

  it("ACC-01: the phrase differs from the one that ends a contract", () => {
    for (const locale of LOCALES) expect(deletePhrase(locale)).not.toBe(exitPhrase(locale));
  });
});
