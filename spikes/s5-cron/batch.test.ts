import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { countingFetch, planAfter } from "./batch";

const settledAt = "2026-12-06T17:05:00.000Z";

describe("S5 batch helpers", () => {
  it("planAfter is deterministic", () => {
    const id = "6f1c2c2e-6b1a-4a51-9a3e-0d4f1d8f1a11";
    expect(planAfter(id, settledAt, 30)).toBe(planAfter(id, settledAt, 30));
  });

  it("planAfter stays within spread", () => {
    const base = Date.parse(settledAt);
    for (let i = 0; i < 1000; i++) {
      const offsetMin = (Date.parse(planAfter(randomUUID(), settledAt, 30)) - base) / 60_000;
      expect(offsetMin).toBeGreaterThanOrEqual(0);
      expect(offsetMin).toBeLessThan(30);
    }
  });

  it("planAfter spreads users across the window", () => {
    const base = Date.parse(settledAt);
    const buckets = new Set<number>();
    for (let i = 0; i < 300; i++) {
      buckets.add(Math.floor((Date.parse(planAfter(randomUUID(), settledAt, 30)) - base) / 60_000));
    }
    expect(buckets.size).toBeGreaterThanOrEqual(25);
  });

  it("countingFetch counts calls", async () => {
    const inner = (async () => new Response("ok")) as typeof fetch;
    const counter = countingFetch(inner);
    await counter.fetch("https://a.test");
    await counter.fetch("https://b.test");
    await counter.fetch("https://c.test");
    expect(counter.count()).toBe(3);
  });
});
