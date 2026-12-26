import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

describe("env", () => {
  it("parses the required bindings and rejects missing ones", () => {
    const env = {
      SUPABASE_URL: "http://127.0.0.1:54521",
      SUPABASE_SERVICE_ROLE_KEY: "key",
      APP_ORIGIN: "http://localhost:5173",
    };
    expect(parseEnv(env)).toEqual(env);
    expect(() => parseEnv({ ...env, SUPABASE_SERVICE_ROLE_KEY: "" })).toThrow();
    expect(() => parseEnv({ ...env, APP_ORIGIN: "not a url" })).toThrow();
  });

  it("normalises APP_ORIGIN to a bare origin (a trailing slash would break CORS)", () => {
    expect(
      parseEnv({
        SUPABASE_URL: "http://x.test",
        SUPABASE_SERVICE_ROLE_KEY: "k",
        APP_ORIGIN: "http://localhost:5173/",
      }).APP_ORIGIN,
    ).toBe("http://localhost:5173");
  });

  it("OUT-07, OUT-11: an empty line is no mail account; a sender with a line break is refused", () => {
    const env = {
      SUPABASE_URL: "http://x.test",
      SUPABASE_SERVICE_ROLE_KEY: "k",
      APP_ORIGIN: "http://localhost:5173",
    };
    const parsed = parseEnv({ ...env, EMAIL_API_KEY: "", EMAIL_FROM: "" });
    expect([parsed.EMAIL_API_KEY, parsed.EMAIL_FROM]).toEqual([undefined, undefined]);
    expect(parseEnv({ ...env, EMAIL_FROM: "Chef <c@x.example>" }).EMAIL_FROM).toBe(
      "Chef <c@x.example>",
    );
    expect(() => parseEnv({ ...env, EMAIL_FROM: "c@x.example\nBcc: d@x.example" })).toThrow();
    expect(parseEnv({ ...env, EMAIL_FROM: "c@x.example" }).EMAIL_FROM).toBe("c@x.example");
    for (const wrong of ["chef", "Chef c@x.example", "Chef <c@x.example", "<c@x>, <d@x.example>"])
      expect(() => parseEnv({ ...env, EMAIL_FROM: wrong })).toThrow();
  });
});
