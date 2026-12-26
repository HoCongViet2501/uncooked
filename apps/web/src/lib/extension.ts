import { z } from "zod";

const Hello = z.object({
  userId: z.string().nullable(),
  deviceId: z.string().nullable(),
  incognitoAllowed: z.boolean(),
});
const Done = z.object({ ok: z.boolean() });
type Hello = z.output<typeof Hello>;
/** What POST /me/devices gives: the second token is for the uninstall page only (SIG-09). */
export type DeviceTokens = { deviceId: string; token: string; uninstallToken: string };
type Connection = DeviceTokens & { userId: string };

/** The part of chrome.runtime that a web page gets when an extension listens to it. */
type Runtime = {
  sendMessage: (id: string, message: { type: string }, reply: (value: unknown) => void) => void;
  lastError?: { message?: string | undefined } | undefined;
};
declare global {
  var chrome: { runtime?: Runtime } | undefined;
}

export type Extension = {
  /** Null if there is no extension in this browser. */
  hello: () => Promise<Hello | null>;
  connect: (connection: Connection) => Promise<boolean>;
  /** Something changed on the server: the extension asks for it now, not in a few minutes. False only if
   *  it says that the server does not know it any more. */
  sync: () => Promise<boolean>;
  /** Whether this browser could have the extension at all (SIG-10). */
  installable: () => boolean;
};

type Agent = { userAgentData?: { mobile: boolean } };
/** Only Chrome and its relatives say this about themselves, and only on a computer they take it. */
export const canInstall = (agent: Agent | undefined): boolean =>
  agent?.userAgentData?.mobile === false;

const HELLO_MS = 2_000;
/** The extension calls the server before it answers, for 10 seconds at most. */
const WORK_MS = 12_000;

/** Rules-spec EXT-10. An extension that is missing or silent is never an error here. */
export function createExtension(
  id: string,
  runtime: () => Runtime | undefined = () => globalThis.chrome?.runtime,
): Extension {
  const ask = (message: { type: string }, ms: number) =>
    new Promise<unknown>((resolve) => {
      const chrome = runtime();
      if (chrome === undefined) return resolve(null);
      const timer = setTimeout(() => resolve(null), ms);
      try {
        chrome.sendMessage(id, message, (value) => {
          clearTimeout(timer);
          // Chrome logs an error that nobody has read.
          resolve(chrome.lastError === undefined ? value : null);
        });
      } catch {
        clearTimeout(timer);
        resolve(null);
      }
    });
  return {
    hello: async () => Hello.safeParse(await ask({ type: "hello" }, HELLO_MS)).data ?? null,
    connect: async (connection) => {
      const answer = await ask({ type: "connect", ...connection }, WORK_MS);
      return Done.safeParse(answer).data?.ok ?? false;
    },
    sync: async () => Done.safeParse(await ask({ type: "sync" }, WORK_MS)).data?.ok ?? true,
    installable: () => canInstall(globalThis.navigator as Agent | undefined),
  };
}

/** Two tabs that open together must not register two devices. */
function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  return locks === undefined ? work() : locks.request("extension", work);
}

/** EXT-01: gives this browser's extension a token for `userId`. False if there is no extension. */
export function connectExtension(
  extension: Extension,
  connectDevice: (deviceId: string | null) => Promise<DeviceTokens>,
  userId: string,
): Promise<boolean> {
  return oneAtATime(async () => {
    const hello = await extension.hello();
    if (hello === null) return false;
    const mine = hello.userId === userId;
    if (mine && (await extension.sync())) return true;
    return extension.connect({ userId, ...(await connectDevice(mine ? hello.deviceId : null)) });
  });
}
