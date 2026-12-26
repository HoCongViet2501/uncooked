import { EMAIL } from "@repo/config";
import { lastWarningEmail } from "@repo/voice";
import { beforeEach, describe, expect, it } from "vitest";
import type { Mail, SendResult } from "../email/resend";
import { type OutboxStore, parseOutbox } from "./outbox-store";
import { sendEmails } from "./send-emails";

const NOW = "2026-12-10T13:07:00.000Z";
const work = {
  signedAt: "2026-12-01T12:07:00+00:00",
  streak: 6,
  passed: 9,
  debts: 2,
  // Still open when the contract ended; an hour later it would count for more.
  sessions: [
    { startedAt: "2026-12-10T11:57:00+00:00", endedAt: null, timeboxMin: 45, active: true },
  ],
};
/** As claim_emails gives it. */
const row = (id: string, over: object = {}, contract: object | null = {}) => ({
  id,
  kind: "LAST_WARNING",
  locale: "vi",
  to: `${id}@b.example`,
  contract: contract && {
    status: "abandoned",
    signedAt: "2026-10-01T03:00:00+00:00",
    lastWarningSentAt: "2026-12-10T12:07:00+00:00",
    work,
    ...contract,
  },
  signedAgain: false,
  ...over,
});

let rows: unknown[];
let sent: Mail[];
let answers: Record<string, SendResult>;
let finished: { id: string; status: string }[][];
let logs: string;
let claims: unknown[];

const outbox: OutboxStore = {
  claim: async (now) => {
    claims.push(now);
    return parseOutbox(rows, () => {
      logs += "broken";
    });
  },
  finish: async (list) => {
    finished.push(list);
  },
};
const run = () =>
  sendEmails({
    outbox,
    send: async (mail) => {
      sent.push(mail);
      return answers[mail.id] ?? { outcome: "sent" };
    },
    now: () => NOW,
    log: (...args) => {
      logs += JSON.stringify(args);
    },
  });

beforeEach(() => {
  rows = [];
  sent = [];
  answers = {};
  finished = [];
  logs = "";
  claims = [];
});

describe("sending mail", () => {
  it("HB-02, OUT-07: the last warning of a contract that ended, with its numbers of that day", async () => {
    rows = [row("m1"), row("m2", { locale: "en" })];
    expect(await run()).toBe(2);
    const facts = { days: 9, minutes: 10, passed: 9, debts: 2, streak: 6 };
    expect(sent).toEqual([
      { id: "m1", to: "m1@b.example", ...lastWarningEmail("vi", facts) },
      { id: "m2", to: "m2@b.example", ...lastWarningEmail("en", facts) },
    ]);
    expect(finished).toEqual([
      [
        { id: "m1", status: "sent" },
        { id: "m2", status: "sent" },
      ],
    ]);
  });

  it("EXIT-04, OUT-07: filtered again right before sending", async () => {
    rows = [
      row("over", { kind: "WEEKLY_REPORT" }),
      row("nobody", { to: null }),
      row("orphan", {}, null),
      row("unknown", { kind: "PRAISE" }, { status: "active" }),
      // Never tell somebody who works under a contract that it is over.
      row("active", {}, { status: "active" }),
      row("again", { signedAgain: true }),
    ];
    await run();
    expect(sent).toEqual([]);
    expect(finished[0]).toEqual(
      ["over", "nobody", "orphan", "unknown", "active", "again"].map((id) => ({
        id,
        status: "suppressed",
      })),
    );
  });

  it("OUT-08: what failed waits, what was refused is over, the others go on", async () => {
    rows = [row("m1"), row("m2"), row("m3")];
    answers = {
      m1: { outcome: "later", reason: "500 application_error" },
      m2: { outcome: "refused", reason: "422 invalid" },
    };
    await run();
    expect(finished).toEqual([
      [
        { id: "m2", status: "failed" },
        { id: "m3", status: "sent" },
      ],
    ]);
    expect(logs).toContain("500 application_error");
  });

  it("OUT-08: a used-up quota or a wrong key ends the run", async () => {
    rows = [row("m1"), row("m2"), row("m3")];
    answers = { m2: { outcome: "stop", reason: "429 daily_quota_exceeded" } };
    await run();
    expect(sent.map((m) => m.id)).toEqual(["m1", "m2"]);
    expect(finished).toEqual([[{ id: "m1", status: "sent" }]]);
  });

  it("OUT-11: no address and no text in a log", async () => {
    rows = [row("m1"), row("m2"), row("m3")];
    answers = {
      m1: { outcome: "later", reason: "500" },
      m2: { outcome: "refused", reason: "422" },
    };
    await run();
    expect(logs).not.toContain("b.example");
    expect(logs).not.toContain("đứng bếp");
  });

  it("nothing to send: nothing is written; a row that cannot be read stops nobody", async () => {
    expect(await run()).toBe(0);
    expect(finished).toEqual([]);
    rows = [{ id: "bad" }, row("m1")];
    await run();
    expect(sent.map((m) => m.id)).toEqual(["m1"]);
    expect(logs).toContain("broken");
  });

  it("OUT-10: mail gets too old before the provider forgets its key", () => {
    expect(EMAIL.MAX_AGE_H).toBeLessThan(24);
    expect(EMAIL.RETRY_MIN).toBeLessThan(60);
  });
});
