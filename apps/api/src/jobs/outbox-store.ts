import { EMAIL, LOCALES, RULES } from "@repo/config";
import { addHours, addMinutes, type Instant } from "@repo/core";
import { z } from "zod";
import { Life, Work } from "../contract/exit-store";
import type { ServiceClient } from "../store";
import { readRows } from "./watch-store";

/** One mail that is due, with all that its text needs. */
const Row = z.object({
  id: z.string(),
  kind: z.string(),
  locale: z.enum(LOCALES),
  /** Null if the user never confirmed the address. */
  to: z.string().nullable(),
  /** The user works under another contract by now. */
  signedAgain: z.boolean(),
  contract: Life.extend({ work: Work }).nullable(),
});
export type DueMail = z.output<typeof Row>;

/** jsonb of claim_emails. */
export const parseOutbox = (value: unknown, broken: () => void): DueMail[] =>
  readRows(Row, value, broken);

export type OutboxStore = {
  /** Mail that this run may send; other runs leave it alone for a while (OUT-07 to OUT-09). */
  claim(now: Instant): Promise<DueMail[]>;
  /** What is not named stays pending. */
  finish(
    rows: { id: string; status: "sent" | "failed" | "suppressed" }[],
    now: Instant,
  ): Promise<void>;
};

export function supabaseOutboxStore(
  db: ServiceClient,
  log: (message: string, info: Record<string, unknown>) => void,
): OutboxStore {
  return {
    async claim(now) {
      const { data, error } = await db.rpc("claim_emails", {
        p_now: now,
        p_since: addHours(now, -EMAIL.MAX_AGE_H),
        p_tried_before: addMinutes(now, -EMAIL.RETRY_MIN),
        p_days: RULES.EXIT_FACTS_DAYS,
        p_limit: EMAIL.BATCH,
      });
      if (error) throw error;
      return parseOutbox(data, () => log("row not readable", { kind: "email" }));
    },
    async finish(rows, now) {
      const { error } = await db.rpc("finish_emails", { p_rows: rows, p_now: now });
      if (error) throw error;
    },
  };
}
