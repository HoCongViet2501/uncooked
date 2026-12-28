import { RULES } from "@repo/config";
import type { ContractLife, DisciplineRecord, Instant } from "@repo/core";
import { z } from "zod";
import { instant } from "../jobs/contract-state";
import type { ServiceClient } from "../store";

/** jsonb of exit_work. */
export const Work = z.object({
  signedAt: instant,
  sessions: z.array(
    z.object({
      startedAt: instant,
      endedAt: instant.nullable(),
      timeboxMin: z.number(),
      active: z.boolean(),
    }),
  ),
  passed: z.number(),
  debts: z.number(),
  streak: z.number(),
});
/** What core knows of a contract that ends or has ended. */
export const Life = z.object({
  status: z.enum(["draft", "active", "terminated", "abandoned"]),
  signedAt: instant,
  lastWarningSentAt: instant.nullable(),
});
const Loaded = z.object({
  otherSeenAt: instant.nullable(),
  contract: Life.extend({ id: z.string(), revision: z.number().int(), work: Work }).nullable(),
});
export type LoadedExit = z.output<typeof Loaded>;

/** jsonb of load_exit. */
export const parseExit = (value: unknown): LoadedExit => Loaded.parse(value);

/** What core decided about a contract. */
export type ContractEnd = {
  id: string;
  revision: number;
  contract: ContractLife;
  discipline: DisciplineRecord[];
};

/** Data of OUT-01 to OUT-05. */
export type ExitStore = {
  byUser(userId: string, now: Instant): Promise<LoadedExit>;
  /** Null if no browser has this uninstall token (EXIT-05). */
  byToken(tokenHash: string, now: Instant): Promise<LoadedExit | null>;
  /**
   * All or nothing: false if the contract changed or the token was used. With a token its browser is
   * forgotten (OUT-04); `change` is null if there is no contract, and may leave one active.
   */
  end(change: ContractEnd | null, tokenHash: string | null): Promise<boolean>;
};

export function supabaseExitStore(db: ServiceClient): ExitStore {
  async function load(userId: string | null, tokenHash: string | null, now: Instant) {
    const { data, error } = await db.rpc("load_exit", {
      // The generated types do not know that the functions take null.
      p_user_id: userId as string,
      p_token_hash: tokenHash as string,
      p_now: now,
      p_days: RULES.EXIT_FACTS_DAYS,
    });
    if (error) throw error;
    return data === null ? null : parseExit(data);
  }
  return {
    async byUser(userId, now) {
      return (await load(userId, null, now)) ?? { otherSeenAt: null, contract: null };
    },
    byToken: (tokenHash, now) => load(null, tokenHash, now),
    async end(change, tokenHash) {
      const { data, error } = await db.rpc("end_contract", {
        p_contract_id: (change?.id ?? null) as string,
        p_revision: change?.revision ?? 0,
        p_status: change?.contract.status ?? "active",
        p_warned_at: (change?.contract.lastWarningSentAt ?? null) as string,
        p_discipline: change?.discipline ?? [],
        p_token_hash: tokenHash as string,
      });
      if (error) throw error;
      return data;
    },
  };
}
