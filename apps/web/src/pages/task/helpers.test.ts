import { GRADING } from "@repo/config";
import { describe, expect, it } from "vitest";
import { clearDraft, loadDraft, saveDraft } from "./draft";
import { insertText, reportedPaste } from "./paste";
import { fitWithin, shrinkToJpeg } from "./photo";

function memory(): Storage {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  } as unknown as Storage;
}

describe("draft", () => {
  it("survives a reload, per task, until the task is closed", () => {
    const store = memory();
    saveDraft(store, "t1", { text: "đạo hàm", pasted: 3 });
    expect(loadDraft(store, "t1")).toEqual({ text: "đạo hàm", pasted: 3 });
    expect(loadDraft(store, "t2")).toEqual({ text: "", pasted: 0 });
    clearDraft(store, "t1");
    expect(loadDraft(store, "t1")).toEqual({ text: "", pasted: 0 });
  });

  it("works without storage, with a full one and with garbage in it", () => {
    expect(loadDraft(null, "t1")).toEqual({ text: "", pasted: 0 });
    const store = memory();
    store.setItem("draft:t1", "{oops");
    expect(loadDraft(store, "t1")).toEqual({ text: "", pasted: 0 });
    const full = {
      ...store,
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    } as unknown as Storage;
    expect(() => saveDraft(full, "t1", { text: "a", pasted: 0 })).not.toThrow();
  });
});

describe("VER-03: what counts as pasted", () => {
  const rule = { max: 40, own: "" };
  it("counts text from elsewhere and blocks what goes over the limit", () => {
    expect(insertText("x".repeat(30), 0, rule)).toEqual({ allowed: true, pasted: 30 });
    expect(insertText("x".repeat(11), 30, rule)).toEqual({ allowed: false, pasted: 30 });
    expect(insertText("x".repeat(10), 30, rule)).toEqual({ allowed: true, pasted: 40 });
  });

  it("moving one's own text around is not pasting", () => {
    const own = "a sentence that is longer than forty characters in total";
    expect(insertText(own, 0, { max: 40, own })).toEqual({ allowed: true, pasted: 0 });
    // Windows puts other line ends on the clipboard.
    expect(insertText("a\r\nb", 0, { max: 1, own: "a\nb" })).toEqual({ allowed: true, pasted: 0 });
    expect(insertText("", 40, rule)).toEqual({ allowed: true, pasted: 40 });
  });

  it("text that was undone or deleted cannot be counted more than what is there", () => {
    expect(reportedPaste("", 40)).toBe(0);
    expect(reportedPaste("abc", 40)).toBe(3);
    expect(reportedPaste("a longer text", 4)).toBe(4);
  });
});

describe("photo", () => {
  it("fits the long side and never enlarges", () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 1600)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600, 1600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(5000, 1, 1600)).toEqual({ width: 1600, height: 1 });
  });

  it("VER-04: gets under the size limit by lowering quality, then size", async () => {
    const tried: [number, number][] = [];
    const blob = await shrinkToJpeg({ width: 4000, height: 3000 }, async (size, quality) => {
      tried.push([size.width, quality]);
      return new Blob([new Uint8Array(Math.round(size.width * 400 * quality))]);
    });
    expect(blob?.size).toBeLessThanOrEqual(GRADING.IMAGE_MAX_BYTES);
    expect(tried[0]?.[0]).toBe(1600);
    expect(tried.length).toBeGreaterThan(1);
  });

  it("gives up on a photo that cannot be drawn or made small enough", async () => {
    expect(await shrinkToJpeg({ width: 10, height: 10 }, async () => null)).toBeNull();
    const big = new Blob([new Uint8Array(GRADING.IMAGE_MAX_BYTES + 1)]);
    expect(await shrinkToJpeg({ width: 10, height: 10 }, async () => big)).toBeNull();
    expect(await shrinkToJpeg({ width: 0, height: 0 }, async () => new Blob(["a"]))).toBeNull();
  });
});
