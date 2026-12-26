import { LOCALES } from "@repo/config";
import { describe, expect, it } from "vitest";
import { commitmentSentence } from "./commitment";

describe("commitment sentence", () => {
  it("ONB-17: has no syllable that keyboards spell in two ways (khóa, khoá)", () => {
    // Open syllables with oa, oe or uy: the tone mark moves with the keyboard setting.
    const ambiguous =
      /(?:o[àáảãạ]|[òóỏõọ]a|o[èéẻẽẹ]|[òóỏõọ]e|(?<!q)u[ỳýỷỹỵ]|(?<!q)[ùúủũụ]y)(?!\p{L})/iu;
    expect("bị khóa").toMatch(ambiguous);
    for (const locale of LOCALES) expect(commitmentSentence(locale)).not.toMatch(ambiguous);
  });
});
