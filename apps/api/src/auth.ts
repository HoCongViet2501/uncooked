import { createMiddleware } from "hono/factory";

export type AuthVariables = { userId: string };

/** Requires `Authorization: Bearer <access token>` that Supabase Auth accepts (Review Focus 2). */
export function requireUser(verifyToken: (token: string) => Promise<string | null>) {
  return createMiddleware<{ Variables: AuthVariables }>(async (c, next) => {
    const header = c.req.header("Authorization") ?? "";
    const match = /^Bearer (\S+)$/.exec(header);
    const userId = match?.[1] ? await verifyToken(match[1]) : null;
    if (userId === null) return c.json({ error: "UNAUTHORIZED" }, 401);
    c.set("userId", userId);
    await next();
  });
}
