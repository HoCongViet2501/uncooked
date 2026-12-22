import type { Locale } from "@repo/config";
import type {
  BlockMode,
  CancelReason,
  ChangeGroup,
  ChangeKind,
  ContractStatus,
  DisciplineRecord,
  LedgerReason,
  Lockdown,
  RestDay,
  TaskStatus,
  Unlock,
} from "@repo/core";
import { describe, expect, expectTypeOf, it } from "vitest";
import { Constants, type Enums, type Tables } from "./index";

describe("database types match @repo/core", () => {
  it("enums are the same unions as the core types", () => {
    expectTypeOf<Enums<"task_status">>().toEqualTypeOf<TaskStatus>();
    expectTypeOf<Enums<"cancel_reason">>().toEqualTypeOf<CancelReason>();
    expectTypeOf<Enums<"ledger_reason">>().toEqualTypeOf<LedgerReason>();
    expectTypeOf<Enums<"contract_status">>().toEqualTypeOf<ContractStatus>();
    expectTypeOf<Enums<"block_mode">>().toEqualTypeOf<BlockMode>();
    expectTypeOf<Enums<"change_group">>().toEqualTypeOf<ChangeGroup>();
    expectTypeOf<Enums<"change_kind">>().toEqualTypeOf<ChangeKind>();
    expectTypeOf<Enums<"discipline_kind">>().toEqualTypeOf<DisciplineRecord["kind"]>();
    expectTypeOf<Enums<"unlock_status">>().toEqualTypeOf<Unlock["status"]>();
    expectTypeOf<Enums<"lockdown_kind">>().toEqualTypeOf<Lockdown["kind"]>();
    expectTypeOf<Enums<"rest_kind">>().toEqualTypeOf<RestDay["kind"]>();
    expectTypeOf<Enums<"rest_status">>().toEqualTypeOf<RestDay["status"]>();
    expectTypeOf<Enums<"locale">>().toEqualTypeOf<Locale>();
  });

  it("task rows carry the fields core needs", () => {
    expectTypeOf<Tables<"tasks">>().toHaveProperty("allowed_domains").toEqualTypeOf<string[]>();
    expectTypeOf<Tables<"tasks">>().toHaveProperty("debt_since").toEqualTypeOf<string | null>();
    expectTypeOf<Tables<"sessions">>().toHaveProperty("overtime_at").toEqualTypeOf<string | null>();
    expectTypeOf<Tables<"notifications">>()
      .toHaveProperty("dedupe_key")
      .toEqualTypeOf<string | null>();
  });

  it("enum values are available at runtime", () => {
    expect(Constants.public.Enums.task_status).toEqual([
      "scheduled",
      "active",
      "submitted",
      "passed",
      "failed",
      "cancelled",
    ]);
  });
});
