import { describe, expect, it } from "vitest";
import { routeFor } from "./routing";

const anon = { signedIn: false, ready: null };
const fresh = { signedIn: true, ready: false };
const ready = { signedIn: true, ready: true };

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
    const loading = { signedIn: true, ready: null };
    expect(routeFor("/app", loading)).toBe("wait");
    expect(routeFor("/app/x", loading)).toBe("wait");
    expect(routeFor("/setup", loading)).toBe("wait");
    expect(routeFor("/login", loading)).toBe("wait");
    expect(routeFor("/", loading)).toBeNull();
  });
});
