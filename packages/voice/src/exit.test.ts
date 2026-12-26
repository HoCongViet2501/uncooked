import { APP_NAME, LOCALES } from "@repo/config";
import { describe, expect, it } from "vitest";
import { exitPhrase, lastWarning, lastWarningEmail } from "./exit";

const FACTS = { days: 30, minutes: 41 * 60 + 20, passed: 87, debts: 3, streak: 6 };

describe("last warning", () => {
  it("OUT-01: says the numbers and what ending costs, in both languages", () => {
    expect(lastWarning("vi", FACTS, "before")).toBe(
      "30 ngày: 41 giờ đứng bếp, 87 order chín, nợ 3. Tắt bếp là kết thúc hợp đồng và xóa streak 6 ngày. Không nhắc lại.",
    );
    expect(lastWarning("en", FACTS, "before")).toBe(
      "30 days: 41 hours at the stove, 87 orders cooked, 3 owed. Turning off the stove ends the contract and wipes a streak of 6 days. This is said once.",
    );
  });

  it("OUT-01: afterwards it says what happened", () => {
    expect(lastWarning("vi", FACTS, "after")).toBe(
      "30 ngày: 41 giờ đứng bếp, 87 order chín, nợ 3. Bếp tắt: hợp đồng kết thúc, streak 6 ngày đã xóa. Không nhắc lại.",
    );
  });

  it("OUT-01: no streak is not mentioned; less than an hour is in minutes; one is not plural", () => {
    const little = { days: 1, minutes: 59, passed: 1, debts: 0, streak: 0 };
    expect(lastWarning("vi", little, "before")).toBe(
      "1 ngày: 59 phút đứng bếp, 1 order chín, nợ 0. Tắt bếp là kết thúc hợp đồng. Không nhắc lại.",
    );
    expect(lastWarning("en", little, "after")).toBe(
      "1 day: 59 minutes at the stove, 1 order cooked, 0 owed. The stove is off: the contract is over. This is said once.",
    );
    const one = { ...little, minutes: 60, streak: 1 };
    expect(lastWarning("en", one, "after")).toBe(
      "1 day: 1 hour at the stove, 1 order cooked, 0 owed. The stove is off: the contract is over, a streak of 1 day is wiped. This is said once.",
    );
  });

  it("OUT-11: the mail has a subject and plain text, and says that nothing follows", () => {
    for (const locale of LOCALES) {
      const { subject, text } = lastWarningEmail(locale, FACTS);
      expect(subject).toContain(APP_NAME);
      expect(subject).not.toMatch(/[\r\n]/);
      expect(text).toContain(lastWarning(locale, FACTS, "after"));
      expect(text).not.toMatch(/[<>]/);
    }
    expect(lastWarningEmail("vi", FACTS).text).toContain("72 giờ");
  });

  it("OUT-02: a phrase of its own for every language", () => {
    expect(LOCALES.map(exitPhrase)).toEqual(["kết thúc", "end contract"]);
  });
});
