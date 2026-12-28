import type { JSONSchema7 } from "ai";
import { z } from "zod";

type Node = { [key: string]: unknown };

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function range(min: unknown, max: unknown, unit: string): string | null {
  const suffix = unit === "" ? "" : ` ${unit}`;
  if (typeof min === "number" && typeof max === "number") return `${min} to ${max}${suffix}`;
  if (typeof max === "number") return `at most ${max}${suffix}`;
  if (typeof min === "number") return `at least ${min}${suffix}`;
  return null;
}

/** One schema node without its limits, which move into the description. */
function loosen(node: Node): Node {
  const {
    minItems,
    maxItems,
    minLength,
    maxLength,
    minimum,
    maximum,
    exclusiveMinimum: _exclusiveMinimum,
    exclusiveMaximum: _exclusiveMaximum,
    pattern,
    format: _format,
    description,
    ...rest
  } = node;
  // z.int() carries the safe-integer bounds, which say nothing to a model.
  const bound = (n: unknown) =>
    typeof n === "number" && Math.abs(n) < Number.MAX_SAFE_INTEGER ? n : undefined;
  const notes = [
    description,
    range(minItems, maxItems, "items"),
    range(minLength, maxLength, "characters"),
    range(bound(minimum), bound(maximum), ""),
    typeof pattern === "string" ? `matches ${pattern}` : null,
  ].filter((n) => typeof n === "string");
  const out: Node = notes.length > 0 ? { ...rest, description: notes.join("; ") } : rest;
  if (isNode(out.items)) out.items = loosen(out.items);
  if (Array.isArray(out.anyOf)) out.anyOf = out.anyOf.map((n) => (isNode(n) ? loosen(n) : n));
  if (isNode(out.properties)) {
    out.properties = Object.fromEntries(
      Object.entries(out.properties).map(([k, v]) => [k, isNode(v) ? loosen(v) : v]),
    );
  }
  return out;
}

/**
 * JSON schema for the model. Gemini refuses schemas with nested length and number limits (HTTP
 * 400, "too many states"), so limits are only described here; Zod enforces them on the answer.
 */
export function wireSchema(schema: z.ZodType): JSONSchema7 {
  return loosen(z.toJSONSchema(schema, { io: "input" })) as JSONSchema7;
}
