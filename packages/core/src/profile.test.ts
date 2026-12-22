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
