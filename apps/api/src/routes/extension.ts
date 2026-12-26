import { RULES } from "@repo/config";
import { addHours, type Instant } from "@repo/core";
import { Hono } from "hono";
import { z } from "zod";
import { type AuthVariables, bearerToken } from "../auth";
import type { DeviceStore } from "../extension/device-store";
import type { LockStore } from "../extension/lock-store";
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
});

/** EXT-01: a token for the extension of the browser the user is signed in with. */
export function deviceRoutes({ devices, tasks }: ExtensionDeps) {
  return new Hono<{ Variables: AuthVariables }>().post("/devices", async (c) => {
    const body = ConnectBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
    const token = newDeviceToken();
    const deviceId = await devices.connect(
      c.get("userId"),
      body.data.deviceId,
      await hashToken(token),
      tasks.now(),
    );
    return c.json({ deviceId, token });
  });
}

/** EXT-02: the only routes a device token opens. */
export function extensionRoutes({ devices, locks, tasks: { work, now } }: ExtensionDeps) {
  return new Hono().post("/sync", async (c) => {
    const token = bearerToken(c.req.header("Authorization"));
    if (token === null) return c.json({ error: "UNAUTHORIZED" }, 401);
    const body = SyncBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
    const at = now();
    const device = await devices.seen(await hashToken(token), body.data.incognitoAllowed, at);
    if (device === null) return c.json({ error: "UNAUTHORIZED" }, 401);

    const nothing: SyncAnswer = { now: at, locale: null, snapshot: null, board: null };
    const loaded = await work.loadWork(device.userId);
    if (loaded === null) return c.json(nothing);
    for (const { date, minutes } of body.data.usage)
      if (loaded.days.some((d) => d.date === date))
        await devices.recordBudget(device.id, date, minutes);
    const locked = await locks.loadLocks(device.userId, device.id, locksSince(at));
    return c.json(locked === null ? nothing : syncAnswer(loaded, locked, at));
  });
}
