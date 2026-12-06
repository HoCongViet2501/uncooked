import { describe, expect, it } from "vitest";
import { app } from "./app";

describe("api app", () => {
  it("GET /health returns ok and app name", async () => {
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, app: "Uncooked" });
  });

  it("unknown route returns 404", async () => {
    const res = await app.request("/nope");
    expect(res.status).toBe(404);
  });
});
