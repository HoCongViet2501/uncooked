import { describe, expect, it } from "vitest";
import { isValidTimezone, type Profile, profileReady, validateProfileUpdate } from "./profile";

const confirmed: Profile = {
  displayName: "a",
  timezone: "Asia/Ho_Chi_Minh",
  ageConfirmed: true,
  locale: "vi",
};
const fresh: Profile = { ...confirmed, ageConfirmed: false, timezone: "UTC" };
const free = { hasActiveContract: false };
const bound = { hasActiveContract: true };

describe("profile", () => {
  it("PROF-01: confirming 18+ is required and cannot be withdrawn", () => {
    expect(validateProfileUpdate(fresh, { timezone: "Asia/Tokyo" }, free)).toEqual({
      ok: false,
      code: "AGE_NOT_CONFIRMED",
    });
    expect(validateProfileUpdate(confirmed, { ageConfirmed: false }, free)).toEqual({
      ok: false,
      code: "AGE_NOT_CONFIRMED",
    });
    expect(
      validateProfileUpdate(fresh, { ageConfirmed: true, timezone: "Asia/Tokyo" }, free),
    ).toEqual({
      ok: true,
      value: { ...fresh, ageConfirmed: true, timezone: "Asia/Tokyo" },
    });
    expect(profileReady(fresh)).toBe(false);
    expect(profileReady(confirmed)).toBe(true);
  });

  it("PROF-02: the timezone must be a valid IANA zone", () => {
    for (const tz of ["Mars/Olympus", "", "UTC+7", "x".repeat(300)]) {
      expect(validateProfileUpdate(confirmed, { timezone: tz }, free)).toEqual({
        ok: false,
        code: "INVALID_TIMEZONE",
      });
    }
    expect(isValidTimezone("America/New_York")).toBe(true);
    expect(isValidTimezone("Asia/Saigon")).toBe(true); // what Chrome reports for Vietnam
    expect(isValidTimezone("UTC")).toBe(true);
    expect(isValidTimezone("Asia/Ho_Chi_Minh")).toBe(true); // alias of Asia/Saigon
  });

  it("PROF-02: offsets, wrong case and non-canonical aliases are not IANA names here", () => {
    // Postgres reads "+07:00" as POSIX (opposite sign), so offsets are never stored.
    // Rare deprecated aliases Postgres no longer ships (US/Pacific-New) are a known gap.
    for (const tz of [
      "+07:00",
      "-05:00",
      "asia/tokyo",
      "ASIA/SAIGON",
      "utc",
      "Factory",
      "posix/Asia/Tokyo",
    ]) {
      expect(isValidTimezone(tz), tz).toBe(false);
    }
  });

  it("PROF-02: with an active contract a different timezone goes through the TZ-01 flow", () => {
    expect(validateProfileUpdate(confirmed, { timezone: "Asia/Tokyo" }, bound)).toEqual({
      ok: false,
      code: "TZ_CHANGE_REQUIRES_REQUEST",
    });
    expect(
      validateProfileUpdate(confirmed, { timezone: "Asia/Ho_Chi_Minh", displayName: "b" }, bound),
    ).toEqual({
      ok: true,
      value: { ...confirmed, displayName: "b" },
    });
    expect(validateProfileUpdate(confirmed, { timezone: "Asia/Tokyo" }, free).ok).toBe(true);
  });
});
