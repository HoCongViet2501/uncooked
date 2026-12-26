import { describe, expect, it } from "vitest";
import {
  confirmEmergency,
  type EmergencyState,
  emergencyView,
  expireUnlocks,
  requestEmergency,
} from "./emergency";
import { addHours, addMinutes } from "./time";
import type { Lockdown, Unlock } from "./types";

const REQ = "2026-12-07T13:00:00.000Z"; // 20:00 in Vietnam
const SENTENCE = "Tôi chịu trách nhiệm với thời gian của mình";
const at = (m: number) => addMinutes(REQ, m);

const state = (over: Partial<EmergencyState> = {}): EmergencyState => ({
  unlocks: [],
  lockdowns: [],
  streak: { current: 4, best: 6 },
  discipline: [],
  ...over,
});
const granted = (grantedAt: string, id = `g-${grantedAt}`): Unlock => ({
  id,
  status: "expired",
  requestedAt: addMinutes(grantedAt, -35),
  eligibleAt: addMinutes(grantedAt, -5),
  grantedAt,
  expiresAt: addMinutes(grantedAt, 15),
});
const pending = (requestedAt = REQ): Unlock => ({
  id: "p1",
  status: "pending",
  requestedAt,
  eligibleAt: addMinutes(requestedAt, 30),
  grantedAt: null,
  expiresAt: null,
});
const lockdown = (kind: Lockdown["kind"]): Lockdown => ({
  kind,
  startsAt: addHours(REQ, -1),
  endsAt: addHours(REQ, 5),
});
function ok<T>(r: { ok: true; value: T } | { ok: false; code: string }): T {
  if (!r.ok) throw new Error(r.code);
  return r.value;
}

describe("emergency unlock", () => {
  it("EMG-01: request at 20:00, confirm at 20:35 opens [20:35, 20:50), streak 0, recorded", () => {
    const requested = ok(requestEmergency(state(), REQ));
    expect(requested.state.unlocks).toEqual([
      {
        status: "pending",
        requestedAt: REQ,
        eligibleAt: at(30),
        grantedAt: null,
        expiresAt: null,
      },
    ]);
    expect(requested.events).toEqual([{ type: "EMERGENCY_REQUESTED", eligibleAt: at(30) }]);
    const withId = state({ unlocks: [pending()] });
    const out = ok(confirmEmergency(withId, "p1", SENTENCE, SENTENCE, at(35)));
    expect(out.state.unlocks[0]).toMatchObject({
      status: "granted",
      grantedAt: at(35),
      expiresAt: at(50),
    });
    expect(out.state.streak).toEqual({ current: 0, best: 6 });
    expect(out.state.discipline).toEqual([{ kind: "emergency_unlock", at: at(35) }]);
    expect(out.events).toEqual([
      { type: "EMERGENCY_GRANTED", unlockId: "p1", expiresAt: at(50) },
      { type: "STREAK_CHANGED", from: 4, to: 0 },
    ]);
  });

  it("EMG-02: confirming at 20:20 is too early", () => {
    expect(
      confirmEmergency(state({ unlocks: [pending()] }), "p1", SENTENCE, SENTENCE, at(20)),
    ).toEqual({
      ok: false,
      code: "NOT_YET_ELIGIBLE",
    });
  });

  it("EMG-03: confirming at exactly 20:40 is too late", () => {
    const s = state({ unlocks: [pending()] });
    expect(confirmEmergency(s, "p1", SENTENCE, SENTENCE, at(40))).toEqual({
      ok: false,
      code: "REQUEST_EXPIRED",
    });
    expect(confirmEmergency(s, "p1", SENTENCE, SENTENCE, addMinutes(at(40), -0.001)).ok).toBe(true);
  });

  it("EMG-04: a wrong sentence is rejected and the request stays valid", () => {
    const s = state({ unlocks: [pending()] });
    expect(confirmEmergency(s, "p1", "tôi chịu trách nhiệm", SENTENCE, at(33))).toEqual({
      ok: false,
      code: "SENTENCE_MISMATCH",
    });
    expect(confirmEmergency(s, "p1", SENTENCE.toUpperCase(), SENTENCE, at(33))).toEqual({
      ok: false,
      code: "SENTENCE_MISMATCH",
    });
    expect(confirmEmergency(s, "p1", SENTENCE, SENTENCE, at(38)).ok).toBe(true);
  });

  it("EMG-04: Unicode form and extra spaces do not matter", () => {
    const typed = `  ${SENTENCE.normalize("NFD").replace(/ /g, "   ")} `;
    expect(
      confirmEmergency(state({ unlocks: [pending()] }), "p1", typed, SENTENCE, at(31)).ok,
    ).toBe(true);
  });

  it("EMG-05: two grants in the rolling 7 days block a new request", () => {
    const s = state({ unlocks: [granted(addHours(REQ, -100)), granted(addHours(REQ, -2))] });
    expect(requestEmergency(s, REQ)).toEqual({ ok: false, code: "LIMIT_REACHED" });
  });

  it("EMG-06: a grant exactly 168 hours ago no longer counts", () => {
    const s = state({ unlocks: [granted(addHours(REQ, -168)), granted(addHours(REQ, -2))] });
    expect(requestEmergency(s, REQ).ok).toBe(true);
    const almost = state({
      unlocks: [granted(addMinutes(addHours(REQ, -168), 1)), granted(addHours(REQ, -2))],
    });
    expect(requestEmergency(almost, REQ)).toEqual({ ok: false, code: "LIMIT_REACHED" });
  });

  it("EMG-06: New York, 168 real hours across the DST end", () => {
    // Granted Thu 2026-10-29 20:00 EDT (00:00Z on 10-30); 168h later is Thu 2026-11-05 19:00 EST.
    const s = state({
      unlocks: [granted("2026-10-30T00:00:00.000Z"), granted("2026-11-04T00:00:00.000Z")],
    });
    expect(requestEmergency(s, "2026-11-06T00:00:00.000Z").ok).toBe(true);
    expect(requestEmergency(s, "2026-11-05T23:59:00.000Z")).toEqual({
      ok: false,
      code: "LIMIT_REACHED",
    });
  });

  it("EMG-07: requests that expired without a grant do not count", () => {
    const lapsed = (h: number): Unlock => ({
      ...pending(addHours(REQ, -h)),
      id: `l${h}`,
      status: "expired",
    });
    expect(requestEmergency(state({ unlocks: [lapsed(5), lapsed(30), lapsed(60)] }), REQ).ok).toBe(
      true,
    );
  });

  it("EMG-08: a second request while one is pending is rejected", () => {
    expect(requestEmergency(state({ unlocks: [pending()] }), at(5))).toEqual({
      ok: false,
      code: "REQUEST_PENDING",
    });
    expect(requestEmergency(state({ unlocks: [pending()] }), at(40)).ok).toBe(true);
  });

  it("EMG-09: no request during a voluntary or bankrupt lockdown", () => {
    for (const kind of ["voluntary", "bankrupt"] as const) {
      expect(requestEmergency(state({ lockdowns: [lockdown(kind)] }), REQ)).toEqual({
        ok: false,
        code: "LOCKDOWN_ACTIVE",
      });
    }
  });

  it("BANK-04: an emergency request during a bankrupt lockdown gives LOCKDOWN_ACTIVE", () => {
    expect(requestEmergency(state({ lockdowns: [lockdown("bankrupt")] }), REQ)).toEqual({
      ok: false,
      code: "LOCKDOWN_ACTIVE",
    });
  });

  it("EMG-09: a lockdown starting after the request blocks the confirmation", () => {
    const later: Lockdown = { kind: "voluntary", startsAt: at(10), endsAt: addHours(REQ, 3) };
    expect(
      confirmEmergency(
        state({ unlocks: [pending()], lockdowns: [later] }),
        "p1",
        SENTENCE,
        SENTENCE,
        at(35),
      ),
    ).toEqual({ ok: false, code: "LOCKDOWN_ACTIVE" });
  });

  it("EMG-10: a grant with debt leaves debt unchanged (no ledger or task in the state)", () => {
    const out = ok(
      confirmEmergency(state({ unlocks: [pending()] }), "p1", SENTENCE, SENTENCE, at(35)),
    );
    expect(Object.keys(out.state).sort()).toEqual(["discipline", "lockdowns", "streak", "unlocks"]);
    expect(out.events.map((e) => e.type)).not.toContain("DEBT_PAID");
  });

  it("confirming twice: the second confirmation finds no pending request", () => {
    const once = ok(
      confirmEmergency(state({ unlocks: [pending()] }), "p1", SENTENCE, SENTENCE, at(35)),
    );
    expect(confirmEmergency(once.state, "p1", SENTENCE, SENTENCE, at(36))).toEqual({
      ok: false,
      code: "NOT_FOUND",
    });
  });

  it("a grant with streak already 0 emits no STREAK_CHANGED", () => {
    const s = state({ unlocks: [pending()], streak: { current: 0, best: 3 } });
    expect(
      ok(confirmEmergency(s, "p1", SENTENCE, SENTENCE, at(35))).events.map((e) => e.type),
    ).toEqual(["EMERGENCY_GRANTED"]);
  });

  it("expireUnlocks closes lapsed requests silently and finished grants with an event", () => {
    const g: Unlock = {
      ...pending(),
      id: "g",
      status: "granted",
      grantedAt: at(35),
      expiresAt: at(50),
    };
    const out = expireUnlocks([pending(), g], at(50));
    expect(out.state.map((u) => u.status)).toEqual(["expired", "expired"]);
    expect(out.events).toEqual([{ type: "EMERGENCY_EXPIRED", unlockId: "g" }]);
    expect(expireUnlocks([pending()], at(39)).state[0]?.status).toBe("pending");
  });
});

describe("emergencyView", () => {
  const grantedAt = (m: number): Unlock => ({ ...granted(at(m)), status: "granted" });

  it("EMG-11: what a new request would be refused with, and what is left", () => {
    expect(emergencyView(state(), REQ)).toEqual({
      blocked: null,
      left: 2,
      pending: null,
      openUntil: null,
    });
    const two = state({ unlocks: [granted(at(-60)), granted(at(-600))] });
    expect(emergencyView(two, REQ)).toMatchObject({ blocked: "LIMIT_REACHED", left: 0 });
    expect(emergencyView(two, addHours(at(-600), 168))).toMatchObject({ blocked: null, left: 1 });
    const locked = state({ lockdowns: [lockdown("bankrupt")] });
    expect(emergencyView(locked, REQ).blocked).toBe("LOCKDOWN_ACTIVE");
  });

  it("EMG-11: an open request with its two times, until it expires", () => {
    const s = state({ unlocks: [pending()] });
    expect(emergencyView(s, at(39))).toEqual({
      blocked: "REQUEST_PENDING",
      left: 2,
      pending: { id: "p1", eligibleAt: at(30), confirmBy: at(40) },
      openUntil: null,
    });
    expect(emergencyView(s, at(40))).toMatchObject({ blocked: null, pending: null });
  });

  it("EMG-11: the end of an unlock that is running", () => {
    const s = state({ unlocks: [grantedAt(0)] });
    expect(emergencyView(s, at(14))).toMatchObject({ openUntil: at(15), left: 1 });
    expect(emergencyView(s, at(15)).openUntil).toBeNull();
  });
});
