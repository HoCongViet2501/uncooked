import { describe, expect, it } from "vitest";
import { createModelChain } from "./models";

describe("createModelChain", () => {
  it("follows AI_MODELS and skips providers without a key", () => {
    expect(createModelChain({ gemini: "g", openrouter: "o" }).map((m) => m.id)).toEqual([
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite",
      "nvidia/nemotron-3.5-super-vl:free",
    ]);
    expect(createModelChain({ openrouter: "o" }).map((m) => m.id)).toEqual([
      "nvidia/nemotron-3.5-super-vl:free",
    ]);
    expect(createModelChain({})).toEqual([]);
  });

  it("sets thinkingLevel low and 503 retries on the primary model only", () => {
    const [primary, lite] = createModelChain({ gemini: "g" });
    expect(primary?.retries503).toBe(2);
    expect(primary?.providerOptions).toEqual({
      google: { thinkingConfig: { thinkingLevel: "low" } },
    });
    expect(lite?.providerOptions).toBeUndefined();
    // The fast model gets two more tries while the user waits; the slow one does not.
    expect([primary?.interactiveRetries503, lite?.interactiveRetries503]).toEqual([0, 2]);
  });
});
