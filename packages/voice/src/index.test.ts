import { describe, expect, it } from "vitest";
import { PACKAGE } from "./index";

describe("@repo/voice", () => {
  it("exports its package name", () => {
    expect(PACKAGE).toBe("@repo/voice");
  });
});
