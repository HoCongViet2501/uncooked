import { profileReady } from "@repo/core";
import { createMiddleware } from "hono/factory";
import type { ProfileStore } from "./store";

export type AuthVariables = { userId: string };

/** The token of an `Authorization: Bearer <token>` header. */
export const bearerToken = (header: string | undefined): string | null =>
  /^Bearer (\S+)$/.exec(header ?? "")?.[1] ?? null;

/** Requires `Authorization: Bearer <access token>` that Supabase Auth accepts (Review Focus 2). */
export function requireUser(verifyToken: (token: string) => Promise<string | null>) {
  return createMiddleware<{ Variables: AuthVariables }>(async (c, next) => {
    const token = bearerToken(c.req.header("Authorization"));
    const userId = token === null ? null : await verifyToken(token);
    if (userId === null) return c.json({ error: "UNAUTHORIZED" }, 401);
    c.set("userId", userId);
    await next();
  });
}

/** PROF-01 on the server: routes after the gate need the 18+ confirmation. Use after requireUser. */
export function requireReady(store: ProfileStore) {
  return createMiddleware<{ Variables: AuthVariables }>(async (c, next) => {
    const profile = await store.getProfile(c.get("userId"));
    if (profile === null || !profileReady(profile))
      return c.json({ error: "AGE_NOT_CONFIRMED" }, 422);
    await next();
  });
}
