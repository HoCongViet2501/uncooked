import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Architecture rule 1: core has no I/O, no system clock, no randomness.
const FORBIDDEN =
  /\bnew Date\b|\bDate\.(now|parse|UTC)\b|DateTime\.(now|local)\(|Math\.random|\bfetch\(|\bprocess\.|from "node:|\bSettings\./;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts") ? [path] : [];
  });
}

describe("core purity", () => {
  it("core source has no clock, randomness or I/O", () => {
    const offenders = sourceFiles(import.meta.dirname).filter((file) =>
      FORBIDDEN.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});
