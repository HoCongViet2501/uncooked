import { describe, expect, it } from "vitest";
import worker from "./index";

describe("worker entry", () => {
  it("answers a JSON 500 without details when the bindings are invalid", async () => {
    const res = await worker.fetch(
      new Request("http://api.test/health"),
      {},
      {} as ExecutionContext,
    );
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "CONFIGURATION" });
  });
});
