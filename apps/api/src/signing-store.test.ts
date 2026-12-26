import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { supabaseSigningStore } from "./signing-store";

describe("devices of a user", () => {
  it("ONB-16, OUT-04: a browser that lost the extension does not count", async () => {
    let asked = new URLSearchParams();
    const db = createClient("http://db.test", "key", {
      global: {
        fetch: async (input) => {
          asked = new URL(String(input)).searchParams;
          return Response.json([
            { incognito_allowed: true, last_sync_at: "2026-12-07T13:00:00+00:00" },
          ]);
        },
      },
    });
    expect(await supabaseSigningStore(db as never).getDevices("u1")).toEqual([
      { incognitoAllowed: true, lastSyncAt: "2026-12-07T13:00:00+00:00" },
    ]);
    expect(Object.fromEntries(asked)).toMatchObject({
      user_id: "eq.u1",
      token_hash: "not.is.null",
    });
  });
});
