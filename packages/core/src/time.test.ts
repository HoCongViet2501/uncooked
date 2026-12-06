import { describe, expect, it } from "vitest";
import {
  addDays,
  addMinutes,
  inHalfOpen,
  localDate,
  localMidnight,
  localTimeToInstant,
  nominalMinutes,
  settlementInstant,
  weekdayOf,
} from "./time";

const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";

describe("time helpers", () => {
  it("SETTLE-06: T(D) for Asia/Ho_Chi_Minh", () => {
    expect(settlementInstant("2026-12-07", VN)).toBe("2026-12-07T17:00:00.000Z");
  });

  it("SETTLE-06: T(D) for America/New_York on the DST end day (25-hour day)", () => {
    expect(localMidnight("2026-11-01", NY)).toBe("2026-11-01T04:00:00.000Z");
    expect(settlementInstant("2026-11-01", NY)).toBe("2026-11-02T05:00:00.000Z");
  });

  it("nonexistent local time shifts forward like Luxon", () => {
    expect(localTimeToInstant("2026-03-08", "02:00", NY)).toBe(
      localTimeToInstant("2026-03-08", "03:00", NY),
    );
  });

  it("ambiguous local time picks the earlier occurrence (QUOTA-14)", () => {
    // 2026-11-01 01:00 happens twice in New York: 05:00Z (EDT) and 06:00Z (EST).
    expect(localTimeToInstant("2026-11-01", "01:00", NY)).toBe("2026-11-01T05:00:00.000Z");
    expect(localTimeToInstant("2026-11-01", "02:00", NY)).toBe("2026-11-01T07:00:00.000Z");
  });

  it("24:00 means the next local midnight", () => {
    expect(localTimeToInstant("2026-12-07", "24:00", VN)).toBe(settlementInstant("2026-12-07", VN));
  });

  it("localDate uses the given zone, not the machine zone", () => {
    expect(localDate("2026-12-07T17:30:00.000Z", VN)).toBe("2026-12-08");
    expect(localDate("2026-12-07T17:30:00.000Z", NY)).toBe("2026-12-07");
  });

  it("weekdayOf and addDays use calendar dates", () => {
    expect(weekdayOf("2026-12-07")).toBe(1); // Monday
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("nominalMinutes ignores DST and supports 24:00", () => {
    expect(nominalMinutes("01:00", "02:00")).toBe(60);
    expect(nominalMinutes("23:00", "24:00")).toBe(60);
  });

  it("inHalfOpen includes start and excludes end", () => {
    const start = "2026-12-07T13:00:00.000Z";
    const end = "2026-12-07T14:00:00.000Z";
    expect(inHalfOpen(start, start, end)).toBe(true);
    expect(inHalfOpen(addMinutes(end, -1), start, end)).toBe(true);
    expect(inHalfOpen(end, start, end)).toBe(false);
  });
});
