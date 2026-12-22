import { describe, expect, it } from "vitest";
import { en } from "./en";
import { t } from "./index";
import { vi } from "./vi";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("UI strings", () => {
  it("vi and en have exactly the same keys", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(vi).sort());
  });

  it("vi and en use the same placeholders for each key", () => {
    for (const key of Object.keys(vi) as (keyof typeof vi)[]) {
      expect(placeholders(en[key]), key).toEqual(placeholders(vi[key]));
    }
  });

  it("no string is empty or contains an emoji (CLAUDE.md rule 8)", () => {
    for (const s of [...Object.values(vi), ...Object.values(en)]) {
      expect(s.trim()).not.toBe("");
      expect(s).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });

  it("t fills parameters and picks the locale", () => {
    expect(t("en", "login.linkSent", { email: "a@b.c" })).toContain("a@b.c");
    expect(t("vi", "login.linkSent", { email: "a@b.c" })).toContain("a@b.c");
    expect(t("vi", "setup.save")).not.toBe(t("en", "setup.save"));
  });

  it("t leaves no placeholder unfilled when all parameters are given", () => {
    const out = t("vi", "gate.title", { app: "Uncooked" });
    expect(out).not.toMatch(/\{\w+\}/);
  });
});
