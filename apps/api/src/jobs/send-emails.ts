import { canSend, exitFacts, type Instant } from "@repo/core";
import { lastWarningEmail } from "@repo/voice";
import type { Mail, Mailer } from "../email/resend";
import type { DueMail, OutboxStore } from "./outbox-store";

export type EmailDeps = {
  outbox: OutboxStore;
  send: Mailer;
  now: () => Instant;
  log: (message: string, info: Record<string, unknown>) => void;
};

/** Null if it may not or cannot be sent (EXIT-04, OUT-07). */
function mailFor(due: DueMail, now: Instant): Mail | null {
  const { id, kind, locale, to, contract, signedAgain } = due;
  if (to === null || contract === null || !canSend(contract, kind)) return null;
  if (kind !== "LAST_WARNING") return null;
  // Never tell somebody who works under a contract that it is over.
  if (contract.status === "active" || signedAgain) return null;
  const facts = exitFacts(contract.work, contract.lastWarningSentAt ?? now);
  return { id, to, ...lastWarningEmail(locale, facts) };
}

/** Sends what waits in the outbox; answers how many went out (OUT-07 to OUT-11). */
export async function sendEmails({ outbox, send, now, log }: EmailDeps): Promise<number> {
  const at = now();
  const done: Parameters<OutboxStore["finish"]>[0] = [];
  for (const due of await outbox.claim(at)) {
    const mail = mailFor(due, at);
    if (mail === null) {
      done.push({ id: due.id, status: "suppressed" });
      continue;
    }
    const result = await send(mail);
    if (result.outcome === "sent") {
      done.push({ id: due.id, status: "sent" });
      continue;
    }
    log("email not sent", { id: due.id, outcome: result.outcome, reason: result.reason });
    if (result.outcome === "refused") done.push({ id: due.id, status: "failed" });
    if (result.outcome === "stop") break;
  }
  if (done.length > 0) await outbox.finish(done, now());
  return done.filter((d) => d.status === "sent").length;
}
