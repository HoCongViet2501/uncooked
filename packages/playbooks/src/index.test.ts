import { describe, expect, it } from "vitest";
import { PACKAGE } from "./index";

describe("@repo/playbooks", () => {
  it("exports its package name", () => {
    expect(PACKAGE).toBe("@repo/playbooks");
  });
});
