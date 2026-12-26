import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canInstall, connectExtension, createExtension, type Extension } from "./extension";

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const DEVICE = "33333333-3333-4333-8333-333333333333";
const TOKEN = "t".repeat(43);
const BYE = "b".repeat(43);

/** Chrome's side of the messages. */
function runtime(answer: (message: { type: string }) => unknown) {
  const sent: unknown[] = [];
  const api = {
    lastError: undefined as { message: string } | undefined,
    sendMessage: (id: string, message: { type: string }, reply: (value: unknown) => void) => {
      sent.push([id, message]);
      const value = answer(message);
      if (value !== undefined) setTimeout(() => reply(value), 1);
    },
  };
  return { api, sent };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
const soon = async <T>(promise: Promise<T>): Promise<T> => {
  await vi.advanceTimersByTimeAsync(20_000);
  return promise;
};

describe("messages to the extension", () => {
  it("asks who is connected, at the id of the extension", async () => {
    const hello = { userId: ME, deviceId: DEVICE, incognitoAllowed: true };
    const { api, sent } = runtime(() => hello);
    expect(await soon(createExtension("abc", () => api).hello())).toEqual(hello);
    expect(sent).toEqual([["abc", { type: "hello" }]]);
  });

  it("finds nothing without Chrome, without an answer, or with a strange one", async () => {
    expect(await soon(createExtension("abc", () => undefined).hello())).toBeNull();
    expect(
      await soon(createExtension("abc", () => runtime(() => undefined).api).hello()),
    ).toBeNull();
    expect(await soon(createExtension("abc", () => runtime(() => "?").api).hello())).toBeNull();
    const throws = {
      sendMessage: () => {
        throw new Error("Invalid extension id");
      },
    };
    expect(await soon(createExtension("abc", () => throws).hello())).toBeNull();
  });
});

describe("connecting", () => {
  type Hello = NonNullable<Awaited<ReturnType<Extension["hello"]>>>;
  function setup(answer: (Omit<Hello, "canExit"> & { canExit?: boolean }) | null, known = true) {
    const hello = answer === null ? null : { canExit: true, ...answer };
    const extension = {
      hello: vi.fn(async () => hello),
      connect: vi.fn(async () => true),
      sync: vi.fn(async () => known),
      installable: () => true,
    };
    const connectDevice = vi.fn(async (_id: string | null) => ({
      deviceId: DEVICE,
      token: TOKEN,
      uninstallToken: BYE,
    }));
    return { extension, connectDevice, run: () => connectExtension(extension, connectDevice, ME) };
  }

  it("EXT-01: a fresh extension gets a device of its own", async () => {
    const x = setup({ userId: null, deviceId: null, incognitoAllowed: false });
    expect(await soon(x.run())).toBe(true);
    expect(x.connectDevice.mock.calls).toEqual([[null]]);
    expect(x.extension.connect.mock.calls).toEqual([
      [{ userId: ME, deviceId: DEVICE, token: TOKEN, uninstallToken: BYE }],
    ]);
  });

  it("only syncs when it is connected to this user already", async () => {
    const x = setup({ userId: ME, deviceId: DEVICE, incognitoAllowed: true });
    expect(await soon(x.run())).toBe(true);
    expect(x.connectDevice).not.toHaveBeenCalled();
    expect(x.extension.sync).toHaveBeenCalledOnce();
  });

  it("connects again when the server does not know the device any more", async () => {
    const x = setup({ userId: ME, deviceId: DEVICE, incognitoAllowed: true }, false);
    expect(await soon(x.run())).toBe(true);
    expect(x.connectDevice.mock.calls).toEqual([[DEVICE]]);
    expect(x.extension.connect).toHaveBeenCalledOnce();
  });

  it("SIG-09: connects again when it has no token for the uninstall page", async () => {
    const x = setup({ userId: ME, deviceId: DEVICE, incognitoAllowed: true, canExit: false });
    await soon(x.run());
    expect(x.connectDevice.mock.calls).toEqual([[DEVICE]]);
    expect(x.extension.connect).toHaveBeenCalledOnce();
  });

  it("an older extension, which refuses the second token, does not get it", async () => {
    const old = { userId: null, deviceId: null, incognitoAllowed: true };
    const { api, sent } = runtime(({ type }) => (type === "hello" ? old : { ok: true }));
    const extension = createExtension("abc", () => api);
    const { connectDevice } = setup(null);
    expect(await soon(connectExtension(extension, connectDevice, ME))).toBe(true);
    expect(sent.at(-1)).toEqual([
      "abc",
      { type: "connect", userId: ME, deviceId: DEVICE, token: TOKEN },
    ]);
  });

  it("a slow extension is not a lost connection", async () => {
    const sync = (reply: unknown) =>
      soon(createExtension("abc", () => runtime(() => reply).api).sync());
    expect(await sync(undefined)).toBe(true);
    expect(await sync({ ok: true })).toBe(true);
    expect(await sync({ ok: false })).toBe(false);
  });

  it("takes over from another user, without their device id", async () => {
    const x = setup({ userId: OTHER, deviceId: DEVICE, incognitoAllowed: true });
    await soon(x.run());
    expect(x.connectDevice.mock.calls).toEqual([[null]]);
  });

  it("asks the server for nothing when there is no extension", async () => {
    const x = setup(null);
    expect(await soon(x.run())).toBe(false);
    expect(x.connectDevice).not.toHaveBeenCalled();
  });
});

describe("where it can be installed", () => {
  it("SIG-10: Chrome and its relatives on a computer; phones and other browsers have none", () => {
    expect(canInstall({ userAgentData: { mobile: false } })).toBe(true);
    expect(canInstall({ userAgentData: { mobile: true } })).toBe(false);
    expect(canInstall({})).toBe(false);
    expect(canInstall(undefined)).toBe(false);
  });
});
