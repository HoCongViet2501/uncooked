import { describe, expect, it } from "vitest";
import { createModelChain } from "./models";

const ids = (chain: { id: string }[]) => chain.map((m) => m.id);

describe("createModelChain", () => {
  it("starts with fast models while a user waits and with the strongest ones at night", () => {
    const keys = { gemini: "g", openrouter: "o" };
    expect(ids(createModelChain(keys, "interactive"))).toEqual([
      "gemini-helium",
      "gemini-3.1-flash-lite",
      "gemini-3.5-flash-lite",
      "nvidia/nemotron-3.5-super-vl:free",
    ]);
    expect(ids(createModelChain(keys, "batch"))).toEqual([
      "gemini-3.8-flash",
      "gemini-3.6-flash",
      "gemini-helium",
      "gemini-3.1-flash-lite",
      "gemini-3.5-flash-lite",
      "nvidia/nemotron-3.5-super-vl:free",
    ]);
  });

  it("APL-08: a regrade leaves out the model that graded first", () => {
    const chain = createModelChain({ gemini: "g" }, "interactive", "gemini-helium");
    expect(ids(chain)).toEqual(["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"]);
  });

  it("skips providers without a key", () => {
    expect(ids(createModelChain({ openrouter: "o" }, "interactive"))).toEqual([
      "nvidia/nemotron-3.5-super-vl:free",
    ]);
    expect(createModelChain({}, "batch")).toEqual([]);
  });

  it("caps the first two models while a user waits, and never retries Helium", () => {
    const [helium, lite, last] = createModelChain({ gemini: "g" }, "interactive");
    expect(helium).toMatchObject({ timeoutMs: 10_000, retries503: 0 });
    expect(helium?.providerOptions).toEqual({
      google: { thinkingConfig: { thinkingLevel: "low" } },
    });
    expect(lite?.timeoutMs).toBe(12_000);
    expect(last?.timeoutMs).toBeUndefined();
    expect(lite?.providerOptions).toBeUndefined();
    expect(lite?.retriesOutput).toBe(1);
    expect(createModelChain({ gemini: "g" }, "batch")[0]?.retries503).toBe(2);
  });
});
