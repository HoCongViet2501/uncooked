import type { Locale } from "@repo/config";

/** The numbers of packages/core weeklyReport. */
type Report = {
  week: number;
  assigned: number;
  passed: number;
  percent: number | null;
  debts: number;
  violations: number;
  leisureMin: number;
  leisureTasks: number | null;
  forecast: { date: string | null; lateDays: number | null } | null;
};
type Unit = "day" | "week" | "month";

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const clock = (minutes: number) =>
  `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, "0")}`;

/** A length in the largest unit that still says something. */
function span(days: number): [number, Unit] {
  if (days < 14) return [days, "day"];
  return days < 60 ? [Math.floor(days / 7), "week"] : [Math.floor(days / 30), "month"];
}

type Texts = {
  tasks: (r: Report) => string;
  none: (week: number) => string;
  state: (r: Report) => string;
  lost: (time: string, tasks: number | null) => string;
  minutes: (n: number) => string;
  expected: (isoDate: string, lateDays: number) => string;
  never: string;
};
const UNITS_VI: Record<Unit, string> = { day: "ngày", week: "tuần", month: "tháng" };
const TEXTS: Record<Locale, Texts> = {
  vi: {
    tasks: (r) => `Tuần ${r.week}: ${r.passed}/${r.assigned} order chín (${r.percent}%).`,
    none: (week) => `Tuần ${week}: không có order nào.`,
    state: (r) => `Nợ ${r.debts}. Vi phạm ${r.violations}.`,
    lost: (time, tasks) => `Mất ${time}${tasks === null ? "" : ` = ${tasks} order`}.`,
    minutes: (n) => `${n} phút`,
    expected: (isoDate, lateDays) => {
      const [n, unit] = span(Math.abs(lateDays));
      const by = `${lateDays > 0 ? "trễ" : "sớm"} ${n} ${UNITS_VI[unit]}`;
      const date = isoDate.split("-").reverse().join("/");
      return `Dự báo đạt mục tiêu ${date}, ${lateDays === 0 ? "đúng hạn" : by}.`;
    },
    never: "Với tốc độ này thì không tới mục tiêu.",
  },
  en: {
    tasks: (r) => `Week ${r.week}: ${r.passed}/${r.assigned} orders cooked (${r.percent}%).`,
    none: (week) => `Week ${week}: no orders.`,
    state: (r) => `${r.debts} owed. ${count(r.violations, "violation")}.`,
    lost: (time, tasks) => `Lost ${time}${tasks === null ? "" : ` = ${count(tasks, "order")}`}.`,
    minutes: (n) => count(n, "minute"),
    expected: (isoDate, lateDays) => {
      const [n, unit] = span(Math.abs(lateDays));
      const by = `${count(n, unit)} ${lateDays > 0 ? "late" : "early"}`;
      return `Goal expected on ${isoDate}, ${lateDays === 0 ? "on time" : by}.`;
    },
    never: "At this speed the goal is never reached.",
  },
};

/** Plan §14: last week in one paragraph (REP-08). */
export function weeklyReport(locale: Locale, report: Report): string {
  const t = TEXTS[locale];
  const { leisureMin, leisureTasks, forecast } = report;
  const time = leisureMin < 60 ? t.minutes(leisureMin) : clock(leisureMin);
  const parts = [
    report.assigned === 0 ? t.none(report.week) : t.tasks(report),
    t.state(report),
    // "= 0 orders" says nothing.
    t.lost(time, leisureTasks === 0 ? null : leisureTasks),
  ];
  if (forecast !== null)
    parts.push(
      forecast.date === null || forecast.lateDays === null
        ? t.never
        : t.expected(forecast.date, forecast.lateDays),
    );
  return parts.join(" ");
}
