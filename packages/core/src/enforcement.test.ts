import { describe, expect, it } from "vitest";
import { expireUnlocks } from "./emergency";
import {
  blockPolicy,
  computeEnforcement,
  type EnforcementInput,
  isDomainBlocked,
  tickBudget,
  validateBlocklist,
} from "./enforcement";
import { makeDay, makeTask, passed } from "./testing";
import type { EnforcementStatus, Lockdown, Unlock } from "./types";

const VN = "Asia/Ho_Chi_Minh";
const today = makeDay("2026-12-07", VN); // window 20:00–21:00 = 13:00Z–14:00Z, quota 2
const inWindow = "2026-12-07T13:30:00.000Z";
const outside = "2026-12-07T10:00:00.000Z";
const debt = makeTask({ isDebt: true, debtSince: "2026-12-06" });
const done = [
  passed("2026-12-07T13:05:00.000Z", "2026-12-07T13:06:00.000Z"),
  passed("2026-12-07T13:10:00.000Z", "2026-12-07T13:11:00.000Z"),
];
const voluntary: Lockdown = {
  kind: "voluntary",
  startsAt: "2026-12-07T09:00:00.000Z",
  endsAt: "2026-12-07T15:00:00.000Z",
};
const bankrupt: Lockdown = {
  kind: "bankrupt",
  startsAt: "2026-12-06T17:00:00.000Z",
  endsAt: "2026-12-08T17:00:00.000Z",
};
const emergency: Unlock = {
  id: "u1",
  status: "granted",
  requestedAt: "2026-12-07T09:15:00.000Z",
  eligibleAt: "2026-12-07T09:45:00.000Z",
  grantedAt: "2026-12-07T09:50:00.000Z",
  expiresAt: "2026-12-07T10:05:00.000Z",
};

function enf(over: Partial<EnforcementInput>, now: string): EnforcementStatus {
  return computeEnforcement(
    {
      today,
      tasks: [],
      lockdowns: [],
      unlocks: [],
      budgetUsedMin: 0,
      budgetMin: 60,
      contractStatus: "active",
      ...over,
    },
    now,
  );
}

const contract = {
  blockMode: "blacklist" as const,
  blacklist: ["youtube.com", "facebook.com"],
  whitelist: ["leetcode.com"],
};
const whitelistContract = { ...contract, blockMode: "whitelist" as const };
const ctx = {
  alwaysAllow: ["app.uncooked.test", "api.uncooked.test"],
  sessionAllowed: [] as string[],
};

describe("computeEnforcement", () => {
  it("ENF-01: a voluntary lockdown gives LOCKDOWN_WHITELIST", () => {
    expect(enf({ lockdowns: [voluntary] }, outside)).toBe("LOCKDOWN_WHITELIST");
  });

  it("ENF-02: a bankrupt lockdown outside windows with no debt gives LOCKDOWN_BANKRUPT", () => {
    expect(enf({ lockdowns: [bankrupt] }, outside)).toBe("LOCKDOWN_BANKRUPT");
  });

  it("ENF-03: voluntary and bankrupt lockdowns together give LOCKDOWN_WHITELIST", () => {
    expect(enf({ lockdowns: [bankrupt, voluntary] }, outside)).toBe("LOCKDOWN_WHITELIST");
  });

  it("ENF-04: an active emergency with debt gives EMERGENCY", () => {
    expect(enf({ unlocks: [emergency], tasks: [debt] }, outside)).toBe("EMERGENCY");
  });

  it("ENF-05: debt outside windows gives DEBT_LOCK", () => {
    expect(enf({ tasks: [debt] }, outside)).toBe("DEBT_LOCK");
  });

  it("ENF-06: a rest day with debt gives DEBT_LOCK", () => {
    const rest = makeDay("2026-12-07", VN, { windows: [], quota: 0 });
    expect(enf({ today: rest, tasks: [debt] }, inWindow)).toBe("DEBT_LOCK");
  });

  it("ENF-07: a rest or sick day without debt gives FREE", () => {
    const rest = makeDay("2026-12-07", VN, { windows: [], quota: 0 });
    expect(enf({ today: rest }, inWindow)).toBe("FREE");
    const sick = makeDay("2026-12-07", VN, { quota: 0 }); // sick day keeps windows, quota 0
    expect(enf({ today: sick }, inWindow)).toBe("FREE");
  });

  it("ENF-08: inside a window with quota unmet and no debt gives WINDOW_LOCK", () => {
    expect(enf({ tasks: [done[0] ?? makeTask()] }, inWindow)).toBe("WINDOW_LOCK");
  });

  it("ENF-08: same in New York on the DST end day", () => {
    const ny = makeDay("2026-11-01", "America/New_York"); // 20:00–21:00 EST = 01:00Z–02:00Z next day
    expect(
      computeEnforcement(
        {
          today: ny,
          tasks: [],
          lockdowns: [],
          unlocks: [],
          budgetUsedMin: 0,
          budgetMin: 60,
          contractStatus: "active",
        },
        "2026-11-02T01:30:00.000Z",
      ),
    ).toBe("WINDOW_LOCK");
  });

  it("ENF-09: quota met, no debt, 20/60 budget used gives BUDGET", () => {
    expect(enf({ tasks: done, budgetUsedMin: 20 }, inWindow)).toBe("BUDGET");
  });

  it("ENF-10: quota met with 60/60 budget used gives WINDOW_LOCK", () => {
    expect(enf({ tasks: done, budgetUsedMin: 60 }, inWindow)).toBe("WINDOW_LOCK");
  });

  it("ENF-11: outside windows without debt gives FREE; the window end is outside", () => {
    expect(enf({}, outside)).toBe("FREE");
    expect(enf({}, "2026-12-07T14:00:00.000Z")).toBe("FREE");
    expect(enf({}, "2026-12-07T13:00:00.000Z")).toBe("WINDOW_LOCK");
  });

  it("ENF-12: budget counts only in BUDGET on a blacklisted domain; a new day starts at 0", () => {
    expect(tickBudget("BUDGET", true, 20)).toBe(21);
    expect(tickBudget("BUDGET", false, 20)).toBe(20);
    expect(tickBudget("WINDOW_LOCK", true, 20)).toBe(20);
    expect(tickBudget("FREE", true, 20)).toBe(20);
    expect(enf({ tasks: done, budgetUsedMin: 60 }, inWindow)).toBe("WINDOW_LOCK");
    const nextDay = makeDay("2026-12-08", VN);
    const doneNext = [
      passed("2026-12-08T13:05:00.000Z", "2026-12-08T13:06:00.000Z", { date: "2026-12-08" }),
      passed("2026-12-08T13:10:00.000Z", "2026-12-08T13:11:00.000Z", { date: "2026-12-08" }),
    ];
    expect(
      enf({ today: nextDay, tasks: doneNext, budgetUsedMin: 0 }, "2026-12-08T13:30:00.000Z"),
    ).toBe("BUDGET");
  });

  it("ENF-13: emergency ends exactly at expiresAt and expiring is idempotent", () => {
    expect(enf({ unlocks: [emergency], tasks: [debt] }, "2026-12-07T10:04:59.999Z")).toBe(
      "EMERGENCY",
    );
    expect(enf({ unlocks: [emergency], tasks: [debt] }, "2026-12-07T10:05:00.000Z")).toBe(
      "DEBT_LOCK",
    );
    expect(expireUnlocks([emergency], "2026-12-07T10:04:00.000Z")).toEqual({
      state: [emergency],
      events: [],
    });
    const expired = expireUnlocks([emergency], "2026-12-07T10:05:00.000Z");
    expect(expired).toEqual({
      state: [{ ...emergency, status: "expired" }],
      events: [{ type: "EMERGENCY_EXPIRED", unlockId: "u1" }],
    });
    expect(expireUnlocks(expired.state, "2026-12-07T10:06:00.000Z")).toEqual({
      state: expired.state,
      events: [],
    });
  });

  it("ENF-17: a day without windows (quota 0) and no debt gives FREE", () => {
    expect(enf({ today: makeDay("2026-12-07", VN, { windows: [], quota: 0 }) }, inWindow)).toBe(
      "FREE",
    );
  });

  it("ENF-18: in a westward timezone gap, FREE without debt and DEBT_LOCK with debt", () => {
    expect(enf({ today: null }, inWindow)).toBe("FREE");
    expect(enf({ today: null, tasks: [debt] }, inWindow)).toBe("DEBT_LOCK");
  });
});

describe("blockPolicy", () => {
  it("ENF-14: whitelist contract with debt outside windows blocks only the blacklist", () => {
    const policy = blockPolicy("DEBT_LOCK", whitelistContract, ctx);
    expect(policy.kind).toBe("blacklist");
    expect(isDomainBlocked(policy, "www.youtube.com")).toBe(true);
    expect(isDomainBlocked(policy, "news.example.com")).toBe(false);
  });

  it("ENF-15: app, API and extension origins are open in every state", () => {
    const statuses: EnforcementStatus[] = [
      "LOCKDOWN_WHITELIST",
      "LOCKDOWN_BANKRUPT",
      "EMERGENCY",
      "DEBT_LOCK",
      "WINDOW_LOCK",
      "BUDGET",
      "FREE",
    ];
    for (const status of statuses) {
      for (const c of [contract, whitelistContract]) {
        const policy = blockPolicy(status, c, ctx);
        expect(isDomainBlocked(policy, "app.uncooked.test")).toBe(false);
        expect(isDomainBlocked(policy, "api.uncooked.test")).toBe(false);
      }
    }
  });

  it("ENF-16: a session's allowed domain opens a blacklisted domain until the session ends", () => {
    const inSession = blockPolicy("WINDOW_LOCK", contract, {
      ...ctx,
      sessionAllowed: ["youtube.com"],
    });
    expect(isDomainBlocked(inSession, "youtube.com")).toBe(false);
    expect(isDomainBlocked(inSession, "facebook.com")).toBe(true);
    const after = blockPolicy("WINDOW_LOCK", contract, ctx);
    expect(isDomainBlocked(after, "youtube.com")).toBe(true);
  });

  it("ENF-15: a host is matched with or without the dot at its end", () => {
    const policy = { kind: "blacklist", block: ["youtube.com"], allow: ["app.test"] } as const;
    const blocked = (host: string) =>
      isDomainBlocked({ ...policy, block: [...policy.block], allow: [...policy.allow] }, host);
    expect(blocked("www.youtube.com.")).toBe(true);
    expect(blocked("notyoutube.com.")).toBe(false);
    expect(isDomainBlocked({ kind: "whitelist", allow: ["app.test"] }, "app.test.")).toBe(false);
  });

  it("policy table: FREE/EMERGENCY/BUDGET block nothing; WINDOW_LOCK follows the mode; lockdown is whitelist", () => {
    for (const s of ["FREE", "EMERGENCY", "BUDGET"] as const)
      expect(blockPolicy(s, whitelistContract, ctx)).toEqual({ kind: "none" });
    expect(isDomainBlocked(blockPolicy("WINDOW_LOCK", contract, ctx), "news.example.com")).toBe(
      false,
    );
    expect(
      isDomainBlocked(blockPolicy("WINDOW_LOCK", whitelistContract, ctx), "news.example.com"),
    ).toBe(true);
    expect(
      isDomainBlocked(blockPolicy("WINDOW_LOCK", whitelistContract, ctx), "leetcode.com"),
    ).toBe(false);
    const lockdown = blockPolicy("LOCKDOWN_WHITELIST", contract, ctx);
    expect(isDomainBlocked(lockdown, "news.example.com")).toBe(true);
    expect(isDomainBlocked(lockdown, "leetcode.com")).toBe(false);
    expect(
      isDomainBlocked(blockPolicy("LOCKDOWN_BANKRUPT", whitelistContract, ctx), "news.example.com"),
    ).toBe(false);
  });

  it("isDomainBlocked matches subdomains but not lookalikes", () => {
    const policy = blockPolicy("DEBT_LOCK", contract, ctx);
    expect(isDomainBlocked(policy, "m.youtube.com")).toBe(true);
    expect(isDomainBlocked(policy, "notyoutube.com")).toBe(false);
  });
});

describe("validateBlocklist", () => {
  it("ENF-19: blacklist required, whitelist required in whitelist mode, no domain in both", () => {
    expect(validateBlocklist({ blockMode: "blacklist", blacklist: [], whitelist: [] })).toEqual({
      ok: false,
      code: "BLACKLIST_REQUIRED",
    });
    expect(
      validateBlocklist({ blockMode: "whitelist", blacklist: ["youtube.com"], whitelist: [] }),
    ).toEqual({ ok: false, code: "WHITELIST_REQUIRED" });
    expect(
      validateBlocklist({
        blockMode: "blacklist",
        blacklist: ["youtube.com"],
        whitelist: ["YouTube.com"],
      }),
    ).toEqual({ ok: false, code: "DOMAIN_CONFLICT" });
    expect(validateBlocklist(contract)).toEqual({ ok: true, value: true });
  });
});
