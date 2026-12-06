import type { CoreEvent } from "./types";

/** Business outcome: success with a value, or a domain error code (never thrown). */
export type Result<T, C extends string> = { ok: true; value: T } | { ok: false; code: C };

/** State transition output (architecture rule 1). */
export type Output<S> = { state: S; events: CoreEvent[] };

export function ok<T>(value: T): { ok: true; value: T } {
  return { ok: true, value };
}

export function err<C extends string>(code: C): { ok: false; code: C } {
  return { ok: false, code };
}
