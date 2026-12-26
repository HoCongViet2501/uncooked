import { describe, expect, it } from "vitest";
import { z } from "zod";
import { RawOutline } from "./prompts/outline";
import { roadmapSchema } from "./prompts/roadmap";
import { wireSchema } from "./wire-schema";

const LIMIT_KEYS =
  /"(minItems|maxItems|minLength|maxLength|minimum|maximum|exclusiveMinimum|exclusiveMaximum|pattern|format)"/;

describe("wireSchema", () => {
  it("removes hard limits at every level (Gemini refuses nested ones with HTTP 400)", () => {
    for (const schema of [RawOutline, roadmapSchema(8, ["m:1"])]) {
      expect(JSON.stringify(wireSchema(schema))).not.toMatch(LIMIT_KEYS);
    }
  });

  it("tells the model the limits in descriptions instead", () => {
    const schema = z.object({
      title: z.string().min(1).max(80),
      weeks: z.number().int().min(1).max(104),
      items: z.array(z.string().max(160)).min(1).max(4).describe("Goals"),
      date: z.string().regex(/^\d{4}$/),
      free: z.boolean(),
    });
    expect(wireSchema(schema)).toMatchObject({
      type: "object",
      required: ["title", "weeks", "items", "date", "free"],
      properties: {
        title: { type: "string", description: "1 to 80 characters" },
        weeks: { type: "integer", description: "1 to 104" },
        items: {
          type: "array",
          description: "Goals; 1 to 4 items",
          items: { type: "string", description: "at most 160 characters" },
        },
        date: { type: "string", description: "matches ^\\d{4}$" },
        free: { type: "boolean" },
      },
    });
  });

  it("does not mistake a property called like a limit for a limit", () => {
    const schema = z.object({ pattern: z.string(), format: z.number() });
    expect(wireSchema(schema)).toMatchObject({
      properties: { pattern: { type: "string" }, format: { type: "number" } },
    });
  });
});
