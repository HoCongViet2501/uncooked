import { EMAIL } from "@repo/config";
import { z } from "zod";

/** `id`: of the outbox row; the provider sends the same id once (OUT-10). */
export type Mail = { id: string; to: string; subject: string; text: string };
/**
 * OUT-08. later: try again in the next run; stop: the same, and no other mail will do better now;
 * refused: never again. The reason holds no address and no text.
 */
export type SendResult =
  | { outcome: "sent" }
  | { outcome: "later" | "stop" | "refused"; reason: string };
export type Mailer = (mail: Mail) => Promise<SendResult>;

const ENDPOINT = "https://api.resend.com/emails";
/** Only the name: the message next to it can quote the address. */
const Refusal = z.object({ name: z.string().regex(/^[a-z_]{1,60}$/) });

/** Resend's HTTP API (docs read 2026-12-27; decisions.md M14a). */
export function resendMailer(options: {
  apiKey: string;
  from: string;
  fetch: typeof fetch;
}): Mailer {
  const { apiKey, from, fetch } = options;
  return async ({ id, to, subject, text }) => {
    let answer: Response;
    try {
      answer = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": id,
        },
        body: JSON.stringify({ from, to: [to], subject, text }),
        signal: AbortSignal.timeout(EMAIL.TIMEOUT_MS),
      });
    } catch (error) {
      return { outcome: "later", reason: error instanceof Error ? error.name : "unknown" };
    }
    if (answer.ok) return { outcome: "sent" };
    const { status } = answer;
    const name = Refusal.safeParse(await answer.json().catch(() => null)).data?.name;
    const reason = name === undefined ? `${status}` : `${status} ${name}`;
    // The key, the sender or the quota: the same for every mail.
    if ([401, 403, 429].includes(status) || name === "invalid_from_address")
      return { outcome: "stop", reason };
    if (status >= 500 || name === "concurrent_idempotent_requests")
      return { outcome: "later", reason };
    return { outcome: "refused", reason };
  };
}
