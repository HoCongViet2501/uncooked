import { LOCALES } from "@repo/config";
import { exitFacts, exitViaUninstall, isConfirmPhrase, terminateContract } from "@repo/core";
import { exitPhrase } from "@repo/voice";
import { Hono } from "hono";
import { z } from "zod";
import type { AuthVariables } from "../auth";
import type { ExitStore } from "../contract/exit-store";
import { hashToken } from "../extension/token";
import type { WorkDeps } from "../work/deps";

export type ExitDeps = { exits: ExitStore; tasks: Pick<WorkDeps, "now" | "emit"> };

const TRIES = 3;
const TerminateBody = z.strictObject({ phrase: z.string().max(100) });
const LeaveBody = z.strictObject({ token: z.string().regex(/^[\w-]{43}$/) });

/** Under /contract, for a signed-in user (OUT-01, OUT-02). */
export function terminateRoutes({ exits, tasks: { now, emit } }: ExitDeps) {
  return new Hono<{ Variables: AuthVariables }>()
    .get("/exit", async (c) => {
      const at = now();
      const { contract } = await exits.byUser(c.get("userId"), at);
      return c.json({ facts: contract === null ? null : exitFacts(contract.work, at) });
    })
    .post("/terminate", async (c) => {
      const body = TerminateBody.safeParse(await c.req.json().catch(() => undefined));
      if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
      if (!isConfirmPhrase(body.data.phrase, LOCALES.map(exitPhrase)))
        return c.json({ error: "PHRASE_MISMATCH" }, 409);
      for (let i = 0; i < TRIES; i++) {
        const at = now();
        const { contract } = await exits.byUser(c.get("userId"), at);
        if (contract === null) return c.json({ error: "NO_CONTRACT" }, 409);
        const { id, revision, work, ...life } = contract;
        const out = terminateContract({ contract: life, discipline: [] }, at);
        if (!out.ok) return c.json({ error: "NO_CONTRACT" }, 409);
        const { state, events } = out.value;
        if (await exits.end({ id, revision, ...state }, null)) {
          emit(id, events);
          return c.json({ facts: exitFacts(work, at) });
        }
      }
      return c.json({ error: "TRY_AGAIN" }, 503);
    });
}

/**
 * The page that Chrome opens when the extension is removed. There may be no session, so the token
 * of that browser is the only proof (EXIT-02); it can do nothing but this.
 */
export function leaveRoutes({ exits, tasks: { now, emit } }: ExitDeps) {
  return new Hono().post("/", async (c) => {
    const body = LeaveBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
    const hash = await hashToken(body.data.token);
    for (let i = 0; i < TRIES; i++) {
      const at = now();
      const loaded = await exits.byToken(hash, at);
      if (loaded === null) return c.json({ result: "none" });
      const { contract, otherSeenAt } = loaded;
      if (contract === null) {
        await exits.end(null, hash);
        return c.json({ result: "none" });
      }
      const { id, revision, work, ...life } = contract;
      const { state, events } = exitViaUninstall(
        { contract: life, discipline: [] },
        { tokenValid: true, otherSeenAt },
        at,
      );
      // Also when the contract goes on: then nobody else can decide on what was read here, so of two
      // browsers that go at the same moment the second one ends it (OUT-03).
      if (await exits.end({ id, revision, ...state }, hash)) {
        if (state.contract.status === life.status) return c.json({ result: "kept", otherSeenAt });
        emit(id, events);
        return c.json({ result: "ended", facts: exitFacts(work, at) });
      }
    }
    return c.json({ error: "TRY_AGAIN" }, 503);
  });
}
