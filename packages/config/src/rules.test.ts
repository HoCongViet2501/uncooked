import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { RULES } from "./rules";

/** Parse the constants table in docs/rules-spec.md §1 into { NAME: value }. */
function parseSpecTable(): Record<string, number | string> {
  const spec = readFileSync(new URL("../../../docs/rules-spec.md", import.meta.url), "utf8");
  const start = spec.indexOf("## 1. Hằng số mặc định");
  const end = spec.indexOf("\n---", start);
  const section = spec.slice(start, end);
  const result: Record<string, number | string> = {};
  for (const line of section.split("\n")) {
    const match = line.match(/^\|\s*(`[A-Z0-9_]+`(?:\s*\/\s*`[A-Z0-9_]+`)*)\s*\|\s*([^|]+)\|/);
    if (!match?.[1] || !match[2]) continue;
    const names = [...match[1].matchAll(/`([A-Z0-9_]+)`/g)].map((m) => m[1] ?? "");
    const values = match[2]
      .replace(/\(.*\)/, "")
      .split("/")
      .map((v) => v.trim());
    names.forEach((name, i) => {
      const raw = values[i] ?? "";
      result[name] = /^\d{2}:\d{2}$/.test(raw) ? raw : Number(raw);
    });
  }
  return result;
}

describe("config rules", () => {
  it("RULES matches rules-spec §1 table", () => {
    const spec = parseSpecTable();
    expect(Object.keys(spec)).toHaveLength(32);
    expect(RULES).toEqual(spec);
  });

  it("time-of-day constants use HH:mm", () => {
    expect(RULES.EARLIEST_WINDOW_START).toBe("01:00");
    expect(RULES.SETTLE_LOCAL_TIME).toBe("00:00");
  });
});
