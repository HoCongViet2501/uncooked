import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAi } from "./ai";

/** What goes over the wire to the models, with the network replaced. */
const requests: { model: string; body: string }[] = [];
const feedback = "Bài làm thiếu ví dụ của riêng bạn.";
const task = { title: "t", instructions: ["i"], acceptance: ["a"] };
const criteria = [{ name: "accuracy", passHint: "p" }];
let answer: object;

beforeEach(() => {
  requests.length = 0;
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.stubGlobal("fetch", async (url: string | URL, init: RequestInit) => {
    const model = /models\/([^:]+):/.exec(String(url))?.[1] ?? "?";
    requests.push({ model, body: String(init.body) });
    const parts = [{ text: JSON.stringify(answer) }];
    return Response.json({
      candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }],
      usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 },
    });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("grading calls", () => {
  const ai = createAi({ GEMINI_API_KEY: "k" });

  it("APL-08: the model that graded first is not asked again", async () => {
    answer = { scores: { accuracy: 80 }, feedback };
    const input = { task, criteria, locale: "vi" as const, text: "bài" };
    const first = await ai.gradeText(input);
    const second = await ai.gradeText({ ...input, except: first.model });
    expect(requests[0]?.model).toBe(first.model);
    expect(second.model).not.toBe(first.model);
    expect(requests).toHaveLength(2);
  });

  it("VER-04: the photo reaches the model", async () => {
    answer = { codeSeen: "K7PQ", scores: { accuracy: 80 }, feedback };
    const data = new Uint8Array([1, 2, 3, 4, 5]);
    const image = { data, mediaType: "image/png" };
    const graded = await ai.gradeImage({ task, criteria, locale: "vi", image });
    expect(graded.value.codeSeen).toBe("K7PQ");
    expect(JSON.parse(requests[0]?.body ?? "")).toMatchObject({
      contents: [
        {
          parts: [
            {},
            { inlineData: { mimeType: "image/png", data: btoa("\x01\x02\x03\x04\x05") } },
          ],
        },
      ],
    });
  });
});
