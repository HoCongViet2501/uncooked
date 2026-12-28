import { bankruptcyThreshold, dayBoard, dayPhase, openDebts, openSession } from "@repo/core";
import { Hono } from "hono";
import type { AuthVariables } from "../auth";
import type { BoardStore } from "../board/board-store";
import type { ProfileStore } from "../store";
import { appealContext } from "../work/context";
import type { WorkDeps } from "../work/deps";
import { findTask } from "../work/state";

export type BoardDeps = { tasks: WorkDeps; board: BoardStore; store: ProfileStore };

/** Rules-spec §21: what core says about the open day, with the words the page shows. */
export function boardRoutes({ tasks: { work, now }, board, store }: BoardDeps) {
  return (
    new Hono<{ Variables: AuthVariables }>()
      /** Null without an active contract. */
      .get("/state", async (c) => {
        const userId = c.get("userId");
        const loaded = await work.loadWork(userId);
        // load_work gives the open day and the days around it, oldest first.
        const day = loaded?.days.find((d) => d.settledAt === null);
        if (loaded === null || day === undefined) return c.json({ board: null });
        const at = now();
        const ids = loaded.state.tasks.flatMap((t) => (t.id === undefined ? [] : [t.id]));
        const [texts, streak] = await Promise.all([
          board.taskTexts(userId, ids),
          board.streak(userId, loaded.contractId),
        ]);
        const text = new Map(texts.map((t) => [t.id, t]));
        const { items, ...rest } = dayBoard(
          loaded.state,
          day,
          (id) => text.get(id)?.windowId ?? null,
          appealContext(loaded, at),
          at,
        );
        const { date, tz, startsAt, endsAt, windows, quota } = day;
        return c.json({
          board: {
            ...rest,
            now: at,
            date,
            tz,
            startsAt,
            endsAt,
            windows: windows.map(({ start, end, startsAt, endsAt }) => ({
              start,
              end,
              startsAt,
              endsAt,
            })),
            quota,
            phase: dayPhase(day, at),
            threshold: bankruptcyThreshold(day.quotaRef),
            streak,
            inSession: openSession(loaded.state, at)?.taskId ?? null,
            tasks: items.flatMap(({ taskId, blocked, closed }) => {
              const task = findTask(loaded.state, taskId);
              if (task === null) return [];
              const { title, status, isDebt, debtSince, attempts, timeboxMin } = task;
              const why = text.get(taskId)?.why ?? null;
              const shown = { title, why, status, isDebt, debtSince, attempts, timeboxMin };
              return [{ id: taskId, blocked, closed, ...shown }];
            }),
          },
        });
      })
      /** REP-08: numbers only; the page has the words. */
      .get("/reports", async (c) => c.json({ reports: await board.reports(c.get("userId")) }))
      /** BOARD-05. The log and the record are of the user, not of one contract. */
      .get("/record", async (c) => {
        const userId = c.get("userId");
        const loaded = await work.loadWork(userId);
        const day = loaded?.days.find((d) => d.settledAt === null);
        const { streak, ledger, discipline } = await board.record(
          userId,
          loaded?.contractId ?? null,
        );
        return c.json({
          record: {
            // Without a contract there is no day (OUT-06).
            tz: day?.tz ?? (await store.getProfile(userId))?.timezone ?? "UTC",
            streak,
            threshold: day === undefined ? null : bankruptcyThreshold(day.quotaRef),
            debts: openDebts(loaded?.state.tasks ?? []).map((t) => ({
              id: t.id,
              title: findTask(loaded?.state ?? { tasks: [] }, t.id ?? "")?.title ?? "",
              debtSince: t.debtSince,
            })),
            ledger,
            discipline,
          },
        });
      })
  );
}
