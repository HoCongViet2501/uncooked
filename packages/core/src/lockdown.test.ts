import { describe, expect, it } from "vitest";
import { blockPolicy, isDomainBlocked } from "./enforcement";
import { cancelLockdown, startLockdown } from "./lockdown";
import { addHours } from "./time";
import type { Lockdown } from "./types";

const NOW = "2026-12-07T08:00:00.000Z";

describe("voluntary lockdown", () => {
  it("LOCK-01: durations outside whole hours 1–12 are rejected", () => {
    for (const h of [0.5, 13, 0, 2.5]) {
      expect(startLockdown([], h, NOW)).toEqual({ ok: false, code: "INVALID_DURATION" });
    }
    expect(startLockdown([], 1, NOW).ok).toBe(true);
    expect(startLockdown([], 12, NOW).ok).toBe(true);
  });

  it("LOCK-02: a 3-hour lockdown starts now", () => {
    expect(startLockdown([], 3, NOW)).toEqual({
      ok: true,
      value: {
        state: [{ kind: "voluntary", startsAt: NOW, endsAt: addHours(NOW, 3) }],
        events: [{ type: "LOCKDOWN_STARTED", endsAt: addHours(NOW, 3) }],
      },
    });
  });

  it("LOCK-03: a lockdown cannot be cancelled", () => {
    expect(cancelLockdown()).toEqual({ ok: false, code: "CANNOT_CANCEL" });
  });

  it("LOCK-04: a second lockdown while one runs is rejected; a bankrupt lockdown does not block it", () => {
    const running: Lockdown = { kind: "voluntary", startsAt: NOW, endsAt: addHours(NOW, 3) };
    expect(startLockdown([running], 2, addHours(NOW, 1))).toEqual({
      ok: false,
      code: "ALREADY_LOCKED",
    });
    expect(startLockdown([running], 2, addHours(NOW, 3)).ok).toBe(true);
    const bankrupt: Lockdown = { kind: "bankrupt", startsAt: NOW, endsAt: addHours(NOW, 48) };
    expect(startLockdown([bankrupt], 2, addHours(NOW, 1)).ok).toBe(true);
  });

  it("LOCK-05: an empty whitelist leaves only ALWAYS_ALLOW and the task's domains open", () => {
    const policy = blockPolicy(
      "LOCKDOWN_WHITELIST",
      { blockMode: "blacklist", blacklist: ["youtube.com"], whitelist: [] },
      { alwaysAllow: ["app.example"], sessionAllowed: ["docs.python.org"] },
    );
    expect(isDomainBlocked(policy, "google.com")).toBe(true);
    expect(isDomainBlocked(policy, "app.example")).toBe(false);
    expect(isDomainBlocked(policy, "docs.python.org")).toBe(false);
  });
});
