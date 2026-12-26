import { type Locale, RULES } from "@repo/config";
import type { Notice } from "@repo/core";
import { t, type UiKey } from "@repo/voice";
import type { SyncAnswer } from "./schemas";
import { untilText } from "./until";

/** The notices core finds, and the visits this browser counted (SIG-07). */
export type Shown = Notice | { kind: "off_task"; key: string; domain: string; count: number };
type Around = { board: SyncAnswer["board"]; now: string; tz: string };

/** A computer that slept shows a notice later than it was due (SIG-08). */
const minutesSince = (since: string, now: string) =>
  Math.floor((Date.parse(now) - Date.parse(since)) / 60_000);

/** Plan §14: what happened, in numbers, and what follows. */
export function noticeText(locale: Locale, notice: Shown, { board, now, tz }: Around): string {
  const say = (key: UiKey, params?: Record<string, string | number>) => t(locale, key, params);
  switch (notice.kind) {
    case "window_start": {
      const { start } = notice;
      if (board?.next == null) return say("notice.window_start", { start });
      const task = { start, title: board.next.title, minutes: board.next.timeboxMin };
      return board.debts > 0
        ? say("notice.window_start.debt", task)
        : say("notice.window_start.task", {
            ...task,
            number: Math.min(board.done + 1, board.quota),
            quota: board.quota,
          });
    }
    case "remind_start": {
      const late = minutesSince(notice.since, now);
      return say("notice.remind_start", { late, left: RULES.START_VIOLATION_MIN - late });
    }
    case "late_start":
      return say("notice.late_start", { late: minutesSince(notice.since, now) });
    case "idle":
      return say("notice.idle", { minutes: minutesSince(notice.since, now) });
    case "off_task": {
      const { domain, count } = notice;
      const max = RULES.OFFTASK_VOID_THRESHOLD;
      return say(count === max - 1 ? "notice.off_task.last" : "notice.off_task", {
        domain,
        count,
        max,
      });
    }
    case "session_voided":
      return say("notice.session_voided", { max: RULES.OFFTASK_VOID_THRESHOLD });
    case "verdict": {
      const { verdict, left } = notice;
      return say(`notice.verdict.${verdict}${left === 0 ? ".none" : ""}`, { left });
    }
    case "day_settled": {
      const { missed, debts } = notice;
      if (debts === 0) return say("notice.day_settled.clean");
      return say(missed === 0 ? "notice.day_settled.debts" : "notice.day_settled.missed", {
        missed,
        debts,
      });
    }
    case "bankrupt":
      return say("notice.bankrupt", { time: untilText(notice.endsAt, tz, locale, now) });
  }
}
