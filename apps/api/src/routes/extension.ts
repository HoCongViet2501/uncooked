import { EXTENSION, RULES } from "@repo/config";
import { addHours, heartbeatGap, type Instant } from "@repo/core";
import { Hono } from "hono";
import { z } from "zod";
import { type AuthVariables, bearerToken } from "../auth";
import type { DeviceStore } from "../extension/device-store";
import type { LockStore } from "../extension/lock-store";
import { recordOffTask } from "../extension/off-task";
import { type SyncAnswer, syncAnswer } from "../extension/snapshot";
import { hashToken, newDeviceToken } from "../extension/token";
import type { WorkDeps } from "../work/deps";

export type ExtensionDeps = { devices: DeviceStore; locks: LockStore; tasks: WorkDeps };

/** Unlocks count for a week (EMG-05); a day more covers everything that still runs. */
export const locksSince = (now: Instant): Instant => addHours(now, -(RULES.ROLLING_WINDOW_H + 24));

const ConnectBody = z.strictObject({
  /** What the extension of this browser was called before, if it was connected. */
  deviceId: z.uuid().nullable(),
});
const SyncBody = z.strictObject({
  incognitoAllowed: z.boolean(),
  /** Minutes this browser counted, by day (EXT-07). A day has 25 hours at most. */
  usage: z
    .array(z.strictObject({ date: z.iso.date(), minutes: z.number().int().min(0).max(1500) }))
    .max(4),
  /** Off-task visits by the entry of the user's list, never an address (SIG-04). */
  offTask: z
    .array(
      z.strictObject({
        id: z.uuid(),
        domain: z.string().min(1).max(253),
        at: z.iso.datetime({ offset: true }),
      }),
    )
    .max(EXTENSION.OFFTASK_BATCH)
    .default([]),
});

/** EXT-01, SIG-09: tokens for the extension of the browser the user is signed in with. */
export function deviceRoutes({ devices, tasks }: ExtensionDeps) {
  return new Hono<{ Variables: AuthVariables }>().post("/devices", async (c) => {
    const body = ConnectBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
    const token = newDeviceToken();
    const uninstallToken = newDeviceToken();
    const deviceId = await devices.connect(
      c.get("userId"),
      body.data.deviceId,
      { tokenHash: await hashToken(token), uninstallHash: await hashToken(uninstallToken) },
      tasks.now(),
    );
    return c.json({ deviceId, token, uninstallToken });
  });
}

/** EXT-02: the only routes a device token opens. */
export function extensionRoutes({ devices, locks, tasks }: ExtensionDeps) {
  const { work, now } = tasks;
  return new Hono().post("/sync", async (c) => {
    const token = bearerToken(c.req.header("Authorization"));
    if (token === null) return c.json({ error: "UNAUTHORIZED" }, 401);
    const body = SyncBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
    const at = now();
    const device = await devices.seen(await hashToken(token), body.data.incognitoAllowed, at);
    if (device === null) return c.json({ error: "UNAUTHORIZED" }, 401);

    const nothing: SyncAnswer = { now: at, locale: null, snapshot: null, board: null };
    let loaded = await work.loadWork(device.userId);
    if (loaded === null) {
      await devices.beat(device.id, null, at);
      return c.json(nothing);
    }
    // A window without orders is the fault of the planner, so nobody had to be there (EXT-05).
    const days = loaded.days.filter((d) => d.plannedAt !== null);
    const [gap] = heartbeatGap({ lastHeartbeatAt: device.heartbeatBefore, days }, at);
    await devices.beat(device.id, gap === undefined ? null : device.heartbeatBefore, at);
    if (body.data.offTask.length > 0) {
      const known = await locks.loadLocks(device.userId, device.id, locksSince(at));
      const result = await recordOffTask(
        tasks,
        device.userId,
        body.data.offTask,
        known?.unlocks ?? [],
      );
      // The browser keeps its reports until they are taken.
      if (!result.ok)
        return result.code === "NO_CONTRACT"
          ? c.json(nothing)
          : c.json({ error: result.code }, 409);
      loaded = result.value;
    }
    for (const { date, minutes } of body.data.usage)
      if (loaded.days.some((d) => d.date === date))
        await devices.recordBudget(device.id, date, minutes);
    const locked = await locks.loadLocks(device.userId, device.id, locksSince(at));
    return c.json(locked === null ? nothing : syncAnswer(loaded, locked, at));
  });
}
