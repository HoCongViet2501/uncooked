import { describe, expect, it } from "vitest";
import { emergencyInDay, nextStreak, streakOnEmergencyGranted } from "./streak";
import { makeDay } from "./testing";
import type { Unlock } from "./types";

const base = {
  streak: { current: 3, best: 3 },
  quota: 2,
  quotaMet: true,
  openDebtAfter: 0,
  emergencyInDay: false,
  bankrupt: false,
};

function granted(at: string): Unlock {
  return {
    id: `u-${at}`,
    status: "expired",
    requestedAt: at,
    eligibleAt: at,
    grantedAt: at,
    expiresAt: at,
  };
}

describe("streak", () => {
  it("STREAK-01: quota met, no debt, no emergency adds 1 and raises best", () => {
    expect(nextStreak(base)).toEqual({ current: 4, best: 4 });
  });

  it("STREAK-02: quota missed resets to 0", () => {
    expect(nextStreak({ ...base, quotaMet: false })).toEqual({ current: 0, best: 3 });
  });

  it("STREAK-03: quota met but debt remains resets to 0", () => {
    expect(nextStreak({ ...base, openDebtAfter: 1 })).toEqual({ current: 0, best: 3 });
  });

  it("STREAK-04: quota 0, no debt, no emergency keeps the streak", () => {
    expect(nextStreak({ ...base, quota: 0, quotaMet: true })).toEqual({ current: 3, best: 3 });
  });

  it("STREAK-05: quota 0 with debt resets to 0", () => {
    expect(nextStreak({ ...base, quota: 0, openDebtAfter: 2 })).toEqual({ current: 0, best: 3 });
  });

  it("STREAK-06: an emergency granted at 18:00 zeroes the streak and settlement adds nothing", () => {
    const day = makeDay("2026-12-07", "Asia/Ho_Chi_Minh");
    const at18 = "2026-12-07T11:00:00.000Z"; // 18:00 in Vietnam
    expect(streakOnEmergencyGranted({ current: 3, best: 3 })).toEqual({ current: 0, best: 3 });
    const inDay = emergencyInDay([granted(at18)], day);
    expect(inDay).toBe(true);
    expect(nextStreak({ ...base, streak: { current: 0, best: 3 }, emergencyInDay: inDay })).toEqual(
      { current: 0, best: 3 },
    );
    expect(nextStreak({ ...base, quota: 0, emergencyInDay: true })).toEqual({
      current: 0,
      best: 3,
    });
  });

  it("STREAK-06: a grant exactly at T(D) belongs to the next day (New York)", () => {
    const day = makeDay("2026-12-07", "America/New_York");
    expect(emergencyInDay([granted(day.endsAt)], day)).toBe(false);
    expect(emergencyInDay([granted(day.startsAt)], day)).toBe(true);
    expect(
      emergencyInDay(
        [
          {
            id: "p",
            status: "pending",
            requestedAt: "2026-12-07T10:00:00.000Z",
            eligibleAt: "2026-12-07T10:30:00.000Z",
            grantedAt: null,
            expiresAt: null,
          },
        ],
        day,
      ),
    ).toBe(false);
  });

  it("STREAK-07: bankruptcy resets to 0", () => {
    expect(nextStreak({ ...base, bankrupt: true })).toEqual({ current: 0, best: 3 });
  });
});
