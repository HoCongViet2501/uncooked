import { ACCOUNT } from "@repo/config";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../app";
import { USER_GONE } from "../auth";
import { type ServiceClient, supabaseTokenVerifier } from "../store";
import { step3 } from "../test-stubs";
import { type AccountStore, removeOrphans, type StoredFile, supabaseAccountStore } from "./account";

const USER = "00000000-0000-4000-8000-00000000000a";
const FILES: StoredFile[] = [
  { bucket: "materials", path: `${USER}/d/book.pdf` },
  { bucket: "submissions", path: `${USER}/t/1.jpg` },
  { bucket: "submissions", path: `${USER}/t/2.jpg` },
];
const unused = async () => {
  throw new Error("unused");
};

function setup(change: Partial<AccountStore> = {}) {
  const steps: string[] = [];
  const logs: unknown[][] = [];
  const accounts: AccountStore = {
    filesOf: async (userId) => {
      steps.push(`files of ${userId}`);
      return FILES;
    },
    orphans: async (before) => {
      steps.push(`orphans before ${before}`);
      return FILES;
    },
    remove: async (files) => {
      steps.push(`remove ${files.length}`);
    },
    deleteUser: async (userId) => {
      steps.push(`delete ${userId}`);
    },
    ...change,
  };
  const tasks = { ...step3.tasks, log: (...entry: unknown[]) => void logs.push(entry) };
  const app = createApp({
    ...step3,
    tasks,
    accounts,
    allowedOrigin: "http://localhost:5173",
    verifyToken: async (token) => (token === "good" ? USER : token === "gone" ? USER_GONE : null),
    // Nobody confirmed 18+ here, and every other lookup fails: deleting must not need them.
    store: { getProfile: unused, saveProfile: unused, hasActiveContract: unused },
    onboarding: { getDraft: unused, startDraft: unused, saveGoal: unused },
    normalizeGoal: unused,
    now: () => "2026-12-25T02:00:00.000Z",
  });
  const send = (body: unknown, token = "good") =>
    app.request("/account/delete", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
  return { send, steps, logs, accounts };
}

describe("deleting an account", () => {
  it.each(["delete account", " Delete  Account ", "xóa tài khoản"])(
    "ACC-01, ACC-02: %s removes the user, then the files",
    async (phrase) => {
      const { send, steps } = setup();
      const res = await send({ phrase });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ deleted: true });
      expect(steps).toEqual([`files of ${USER}`, `delete ${USER}`, "remove 3"]);
    },
  );

  it.each([
    ["ACC-01: another phrase", { phrase: "end contract" }, "good", 409, "PHRASE_MISMATCH"],
    ["no phrase", {}, "good", 400, "INVALID_BODY"],
    ["ACC-03: a user who is gone", { phrase: "delete account" }, "gone", 401, "USER_GONE"],
    ["a user in the body", { phrase: "delete account", userId: "x" }, "good", 400, "INVALID_BODY"],
    [
      "ACC-01: not a session, such as a device",
      { phrase: "delete account" },
      "x",
      401,
      "UNAUTHORIZED",
    ],
  ])("%s deletes nothing", async (_name, body, token, status, error) => {
    const { send, steps } = setup();
    const res = await send(body, token);
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error });
    expect(steps).toEqual([]);
  });

  it.each(["filesOf", "remove"] as const)(
    "ACC-02: the user goes also when %s fails, and the log names no file",
    async (part) => {
      const { send, steps, logs } = setup({ [part]: unused });
      expect((await send({ phrase: "delete account" })).status).toBe(200);
      expect(steps).toContain(`delete ${USER}`);
      expect(logs).toHaveLength(1);
      expect(JSON.stringify(logs)).not.toContain("book.pdf");
    },
  );

  it("ACC-02: says so if the user could not be deleted", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const { send, steps } = setup({ deleteUser: unused });
    expect((await send({ phrase: "delete account" })).status).toBe(500);
    // Nothing is lost then.
    expect(steps).toEqual([`files of ${USER}`]);
    quiet.mockRestore();
  });
});

describe("files without a row", () => {
  const now = () => "2026-12-25T19:15:00.000Z";

  it("ACC-04: removes those that are older than a day", async () => {
    const { accounts, steps } = setup();
    const log = vi.fn();
    await removeOrphans({ accounts, now, log });
    expect(steps).toEqual(["orphans before 2026-12-24T19:15:00.000Z", "remove 3"]);
    expect(log).toHaveBeenCalledWith("orphans removed", { files: 3 });
  });

  it("ACC-04: a failure is logged and stops nothing else", async () => {
    const { accounts } = setup({ remove: unused });
    const log = vi.fn();
    await removeOrphans({ accounts, now, log });
    expect(log).toHaveBeenCalledWith("cleanup failed", {
      part: "orphans",
      reason: "Error: unused",
    });
  });
});

describe("the account store", () => {
  function client(answers: { rpc?: unknown; removed?: object | null; deleted?: object | null }) {
    const calls: unknown[][] = [];
    const db = {
      rpc: async (...args: unknown[]) => {
        calls.push(["rpc", ...args]);
        return { data: answers.rpc, error: null };
      },
      storage: {
        from: (bucket: string) => ({
          remove: async (paths: string[]) => {
            calls.push(["remove", bucket, paths]);
            return { error: answers.removed ?? null };
          },
        }),
      },
      auth: {
        admin: {
          deleteUser: async (id: string) => {
            calls.push(["deleteUser", id]);
            return { error: answers.deleted ?? null };
          },
        },
      },
    } as unknown as ServiceClient;
    return { store: supabaseAccountStore(db), calls };
  }

  it("ACC-02: asks for one batch and removes bucket by bucket", async () => {
    const { store, calls } = client({ rpc: FILES });
    expect(await store.filesOf(USER)).toEqual(FILES);
    await store.remove(FILES);
    expect(calls).toEqual([
      ["rpc", "user_files", { p_user_id: USER, p_limit: ACCOUNT.FILES_BATCH }],
      ["remove", "materials", [`${USER}/d/book.pdf`]],
      ["remove", "submissions", [`${USER}/t/1.jpg`, `${USER}/t/2.jpg`]],
    ]);
  });

  it("does not ask Storage for nothing, and throws what it answers", async () => {
    const { store, calls } = client({ removed: new Error("down") });
    await store.remove([]);
    expect(calls).toEqual([]);
    await expect(store.remove(FILES)).rejects.toThrow("down");
    // The other bucket had its turn all the same.
    expect(calls.map((c) => c[1])).toEqual(["materials", "submissions"]);
  });

  it("ACC-03: a user who is gone already counts as deleted; other errors do not", async () => {
    await client({ deleted: { status: 404 } }).store.deleteUser(USER);
    await expect(client({ deleted: { status: 500 } }).store.deleteUser(USER)).rejects.toEqual({
      status: 500,
    });
  });
});

describe("whose token it is", () => {
  const verify = (answer: object) =>
    supabaseTokenVerifier({
      auth: { getUser: async () => answer },
    } as unknown as ServiceClient)("token");
  const refused = (status: number | undefined, code?: string) => ({
    data: { user: null },
    error: { status, code },
  });

  it("ACC-03: tells a deleted user from a session that is over", async () => {
    expect(await verify({ data: { user: { id: USER } }, error: null })).toBe(USER);
    expect(await verify(refused(403, "user_not_found"))).toBe(USER_GONE);
    expect(await verify(refused(403, "session_not_found"))).toBeNull();
    expect(await verify(refused(401, "bad_jwt"))).toBeNull();
  });

  it.each([0, undefined, 429, 500, 503])("an outage (%s) is no refusal", async (status) => {
    await expect(verify(refused(status))).rejects.toMatchObject({ status });
  });
});
