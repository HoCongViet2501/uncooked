import { z } from "zod";
import { Playbook, type PlaybookInput } from "./schema";

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

/**
 * Parse a playbook once at import: defaults are filled, a broken playbook fails loudly, and the
 * result is frozen so a published version cannot change at runtime.
 */
export function definePlaybook(input: PlaybookInput): Playbook {
  const result = Playbook.safeParse(input);
  if (!result.success) {
    throw new Error(`Invalid playbook ${String(input.slug)}:\n${z.prettifyError(result.error)}`);
  }
  return deepFreeze(result.data);
}
