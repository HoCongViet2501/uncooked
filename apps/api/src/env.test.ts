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
});
