import type {
  ContractChange,
  ContractSetup,
  DayPlanState,
  DisciplineRecord,
  Instant,
  Lockdown,
  RestDay,
  TimezoneChange,
} from "@repo/core";
import type { Json } from "@repo/db";
import { z } from "zod";
import { Contract, contractSetup, Day, instant, RestDays, Span } from "../jobs/contract-state";
import type { LabeledBlock } from "../schedule-store";
import type { ServiceClient } from "../store";
import type { WorkPatch } from "../work/state";
import { PlanFacts } from "./feasibility";

const Terms = Contract.extend({
  ...PlanFacts.shape,
  protectedBlocks: z.array(Span.extend({ label: z.string().nullable() })),
  restDays: RestDays,
  lockdowns: z.array(
    z.object({ kind: z.enum(["bankrupt", "voluntary"]), startsAt: instant, endsAt: instant }),
  ),
  days: z.array(Day),
  studyDomains: z.array(z.string()),
});

export type LoadedTerms = Pick<
  z.output<typeof Terms>,
  "contractId" | "revision" | "estimate" | "worked" | "studyDomains"
> & {
  setup: ContractSetup;
  protectedBlocks: LabeledBlock[];
  /** Those that are not over. */
  lockdowns: Lockdown[];
  days: DayPlanState[];
};

/** jsonb of load_terms. */
export function parseTerms(value: unknown): LoadedTerms {
  const t = Terms.parse(value);
  const { contractId, revision, estimate, worked, studyDomains } = t;
  const { protectedBlocks, lockdowns, days, restDays } = t;
  const setup = { ...contractSetup(t), restDays };
  return {
    contractId,
    revision,
    estimate,
    worked,
    studyDomains,
    protectedBlocks,
    lockdowns,
    days,
    setup,
  };
}

/** What core decided; only the parts that are there are stored. */
export type TermsPatch = {
  changes?: ContractChange[];
  cancelChange?: { id: string; at: Instant };
  /** All of them: they take the place of the old ones. */
  protectedBlocks?: LabeledBlock[];
  restDays?: Pick<RestDay, "date" | "kind" | "requestedAt">[];
  cancelRestDay?: string;
  lockdowns?: Lockdown[];
  timezone?: TimezoneChange;
  /** TERM-08: together with `restDays`. */
  sick?: {
    work: WorkPatch;
    day: Pick<DayPlanState, "date" | "quota" | "windows">;
    discipline: DisciplineRecord[];
  };
};

export type TermsStore = {
  /** Null without an active contract. */
  loadTerms(userId: string, now: Instant): Promise<LoadedTerms | null>;
  /** All or nothing: false if the contract changed since it was loaded (TERM-09). */
  saveTerms(contractId: string, revision: number, patch: TermsPatch): Promise<boolean>;
};

export function supabaseTermsStore(db: ServiceClient): TermsStore {
  return {
    async loadTerms(userId, now) {
      const { data, error } = await db.rpc("load_terms", { p_user_id: userId, p_now: now });
      if (error) throw error;
      return data === null ? null : parseTerms(data);
    },
    async saveTerms(contractId, revision, patch) {
      const { data, error } = await db.rpc("save_terms", {
        p_contract_id: contractId,
        p_revision: revision,
        // Only `goal` ops hold a value of unknown shape, and it came out of jsonb.
        p_patch: patch as Json,
      });
      if (error) throw error;
      return data;
    },
  };
}
