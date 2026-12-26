import {
  confirmEmergency,
  type EmergencyState,
  emergencyView,
  type Instant,
  type Output,
  type Result,
  requestEmergency,
} from "@repo/core";
import { Hono } from "hono";
import { z } from "zod";
import type { AuthVariables } from "../auth";
import type { LoadedLocks, LockStore } from "../extension/lock-store";
import type { WorkDeps } from "../work/deps";
import { locksSince } from "./extension";

const TRIES = 3;
const ConfirmBody = z.strictObject({ id: z.uuid(), sentence: z.string().max(500) });

const stateOf = ({ unlocks, lockdowns, streak }: LoadedLocks): EmergencyState => ({
  unlocks,
  lockdowns,
  streak,
  // New entries only: core appends to what it gets.
  discipline: [],
});

/** Rules-spec §9. Only a signed-in user gets here, never a device (EXT-02). */
export function unlockRoutes({
  locks,
  tasks: { now, emit },
}: {
  locks: LockStore;
  tasks: WorkDeps;
}) {
  const load = (userId: string, at: Instant) => locks.loadLocks(userId, null, locksSince(at));

  async function show(userId: string) {
    const at = now();
    const loaded = await load(userId, at);
    if (loaded === null) return Response.json({ unlock: null });
    const { sentence, tz } = loaded;
    return Response.json({
      unlock: { now: at, tz, sentence, ...emergencyView(stateOf(loaded), at) },
    });
  }

  /** Core decides again if something else was stored in between. */
  async function change(
    userId: string,
    apply: (loaded: LoadedLocks, at: Instant) => Result<Output<EmergencyState>, string>,
  ) {
    for (let i = 0; i < TRIES; i++) {
      const at = now();
      const loaded = await load(userId, at);
      if (loaded === null) return Response.json({ error: "NO_CONTRACT" }, { status: 409 });
      const result = apply(loaded, at);
      if (!result.ok) return Response.json({ error: result.code }, { status: 409 });
      const { state, events } = result.value;
      const unlock = state.unlocks.find((u) => !loaded.unlocks.includes(u));
      if (unlock === undefined) throw new Error("no unlock changed");
      const { streak, discipline } = state;
      const patch = { unlock, streak, discipline };
      if (await locks.saveUnlock(loaded.contractId, loaded.revision, patch)) {
        emit(loaded.contractId, events);
        return show(userId);
      }
    }
    return Response.json({ error: "TRY_AGAIN" }, { status: 503 });
  }

  return new Hono<{ Variables: AuthVariables }>()
    .get("/emergency", (c) => show(c.get("userId")))
    .post("/emergency", (c) =>
      change(c.get("userId"), (loaded, at) => requestEmergency(stateOf(loaded), at)),
    )
    .post("/emergency/confirm", async (c) => {
      const body = ConfirmBody.safeParse(await c.req.json().catch(() => undefined));
      if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
      const { id, sentence } = body.data;
      return change(c.get("userId"), (loaded, at) =>
        confirmEmergency(stateOf(loaded), id, sentence, loaded.sentence, at),
      );
    });
}
