import { describe, expect, it } from "vitest";
import { routeFor } from "./routing";

const anon = { signedIn: false, ready: null, hasActiveContract: null };
const fresh = { signedIn: true, ready: false, hasActiveContract: false };
const ready = { signedIn: true, ready: true, hasActiveContract: true };
const onboarding = { signedIn: true, ready: true, hasActiveContract: false };

describe("routeFor", () => {
  it("PROF-01: signed-out users go to /login from protected pages", () => {
    expect(routeFor("/app", anon)).toBe("/login");
    expect(routeFor("/setup", anon)).toBe("/login");
    expect(routeFor("/", anon)).toBeNull();
    expect(routeFor("/login", anon)).toBeNull();
  });

  it("PROF-01: without the 18+ confirmation every app page leads to /setup", () => {
    expect(routeFor("/app", fresh)).toBe("/setup");
    expect(routeFor("/app/anything", fresh)).toBe("/setup");
    expect(routeFor("/login", fresh)).toBe("/setup");
    expect(routeFor("/setup", fresh)).toBeNull();
  });

  it("ready users skip /login and /setup", () => {
    expect(routeFor("/login", ready)).toBe("/app");
    expect(routeFor("/setup", ready)).toBe("/app");
    expect(routeFor("/app", ready)).toBeNull();
  });

  it("PROF-01: while the profile is loading, protected pages wait instead of rendering", () => {
    const loading = { signedIn: true, ready: null, hasActiveContract: null };
    expect(routeFor("/app", loading)).toBe("wait");
    expect(routeFor("/app/x", loading)).toBe("wait");
    expect(routeFor("/setup", loading)).toBe("wait");
    expect(routeFor("/login", loading)).toBe("wait");
    expect(routeFor("/", loading)).toBeNull();
  });

  it("OUT-06: the record stays open without a contract, but not without a session or the gate", () => {
    expect(routeFor("/app/record", onboarding)).toBeNull();
    expect(routeFor("/app/record", ready)).toBeNull();
    expect(routeFor("/app/records", onboarding)).toBe("/onboarding");
    expect(routeFor("/app/record", anon)).toBe("/login");
    expect(routeFor("/app/record", fresh)).toBe("/setup");
  });

  it("OUT-05: the page after an uninstall is for everybody", () => {
    for (const state of [anon, fresh, ready, onboarding, { ...ready, ready: null }])
      expect(routeFor("/exit", state)).toBeNull();
  });

  it("without an active contract the app leads to onboarding, and onboarding needs the gate", () => {
    expect(routeFor("/app", onboarding)).toBe("/onboarding");
    expect(routeFor("/onboarding", onboarding)).toBeNull();
    expect(routeFor("/onboarding/goal", onboarding)).toBeNull();
    expect(routeFor("/setup", onboarding)).toBe("/onboarding");
    expect(routeFor("/onboarding", fresh)).toBe("/setup");
    expect(routeFor("/onboarding/goal", anon)).toBe("/login");
    expect(routeFor("/onboarding", ready)).toBe("/app");
  });
});
