import { describe, expect, it } from "vitest";
import { APP_NAME, PERSONA_NAME } from "./brand";

describe("config brand", () => {
  it("exposes the app and persona names", () => {
    expect(APP_NAME).toBe("Uncooked");
    expect(PERSONA_NAME).toBe("Chef");
  });
});
