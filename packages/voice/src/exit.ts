import { APP_NAME, type Locale, RULES } from "@repo/config";

/** The numbers of packages/core exitFacts (OUT-01). */
type Facts = { days: number; minutes: number; passed: number; debts: number; streak: number };

/** What the user types to end the contract (OUT-02). */
const PHRASES: Record<Locale, string> = { vi: "kết thúc", en: "end contract" };
export const exitPhrase = (locale: Locale): string => PHRASES[locale];

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

type Texts = {
  numbers: (facts: Facts) => string;
  before: (streak: number) => string;
  after: (streak: number) => string;
  once: string;
  subject: string;
  why: string;
};
const TEXTS: Record<Locale, Texts> = {
  vi: {
    numbers: ({ days, minutes, passed, debts }) => {
      const time = minutes < 60 ? `${minutes} phút` : `${Math.floor(minutes / 60)} giờ`;
      return `${days} ngày: ${time} đứng bếp, ${passed} order chín, nợ ${debts}.`;
    },
    before: (streak) =>
      `Tắt bếp là kết thúc hợp đồng${streak === 0 ? "" : ` và xóa streak ${streak} ngày`}.`,
    after: (streak) =>
      `Bếp tắt: hợp đồng kết thúc${streak === 0 ? "" : `, streak ${streak} ngày đã xóa`}.`,
    once: "Không nhắc lại.",
    subject: `${APP_NAME}: hợp đồng đã kết thúc`,
    why: `${RULES.ABANDON_GAP_H} giờ không có trình duyệt nào báo về, ít nhất ${RULES.ABANDON_MIN_MISSED_WINDOWS} ca bị bỏ trống.`,
  },
  en: {
    numbers: ({ days, minutes, passed, debts }) => {
      const time =
        minutes < 60 ? plural(minutes, "minute") : plural(Math.floor(minutes / 60), "hour");
      return `${plural(days, "day")}: ${time} at the stove, ${plural(passed, "order")} cooked, ${debts} owed.`;
    },
    before: (streak) =>
      `Turning off the stove ends the contract${streak === 0 ? "" : ` and wipes a streak of ${plural(streak, "day")}`}.`,
    after: (streak) =>
      `The stove is off: the contract is over${streak === 0 ? "" : `, a streak of ${plural(streak, "day")} is wiped`}.`,
    once: "This is said once.",
    subject: `${APP_NAME}: the contract is over`,
    why: `No browser reported for ${RULES.ABANDON_GAP_H} hours, and at least ${RULES.ABANDON_MIN_MISSED_WINDOWS} shifts went unattended.`,
  },
};

/** Plan §14: the one last warning, on the page before ending or once the contract is over. */
export function lastWarning(locale: Locale, facts: Facts, when: "before" | "after"): string {
  const t = TEXTS[locale];
  const warning = `${t.numbers(facts)} ${t[when](facts.streak)}`;
  // Before, nothing has been said for good yet: the page can be opened again.
  return when === "after" ? `${warning} ${t.once}` : warning;
}

/** HB-02: the same by mail, as plain text (OUT-11). */
export function lastWarningEmail(locale: Locale, facts: Facts): { subject: string; text: string } {
  const { subject, why } = TEXTS[locale];
  return { subject, text: `${why}\n\n${lastWarning(locale, facts, "after")}\n` };
}
