import { describe, expect, it } from "vitest";
import { PACKAGE } from "./index";

describe("@repo/core", () => {
  it("exports its package name", () => {
    expect(PACKAGE).toBe("@repo/core");
  });
});
