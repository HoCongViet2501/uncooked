import { APP_NAME } from "@repo/config";
import { Hono } from "hono";

export const app = new Hono();

app.get("/health", (c) => c.json({ ok: true, app: APP_NAME }));
