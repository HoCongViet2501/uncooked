import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  AiUnavailableError,
  type ChainModel,
  generateStructured,
  looksVietnamese,
} from "./generate";

const Schema = z.object({ statement: z.string().max(40) });
const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 5, text: 5, reasoning: 0 },
};
const text = (t: string) => ({
  content: [{ type: "text" as const, text: t }],
  finishReason: { unified: "stop" as const, raw: "stop" },
  usage,
  warnings: [],
});
const fail = (status: number) =>
  new APICallError({
    message: `HTTP ${status}`,
    url: "https://x.test",
    requestBodyValues: {},
    statusCode: status,
  });

function model(
  id: string,
  results: (ReturnType<typeof text> | Error)[],
  retries503 = 0,
): ChainModel & { calls: () => number } {
  let n = 0;
  const mock = new MockLanguageModelV4({
    modelId: id,
    doGenerate: async () => {
      const r = results[Math.min(n, results.length - 1)];
      n++;
      if (r instanceof Error) throw r;
      if (r === undefined) throw new Error("no result");
      return r;
    },
  });
  return { id, model: mock, retries503, calls: () => n };
}

const request = (chain: ChainModel[], locale: "vi" | "en" = "en") => ({
  chain,
  schema: Schema,
  system: "s",
  prompt: "p",
  locale,
  promptVersion: "goal-normalize@1",
  sleep: async () => {},
});

describe("generateStructured", () => {
  it("uses the first model when it answers with valid output", async () => {
    const a = model("a", [text('{"statement":"Ready for interviews"}')]);
    const b = model("b", [text('{"statement":"unused"}')]);
    expect(await generateStructured(request([a, b]))).toEqual({
      value: { statement: "Ready for interviews" },
      model: "a",
      promptVersion: "goal-normalize@1",
    });
    expect(b.calls()).toBe(0);
  });

  it("retries the first model on 503, then falls back", async () => {
    const a = model("a", [fail(503), fail(503), fail(503)], 2);
    const b = model("b", [text('{"statement":"ok"}')]);
    expect((await generateStructured(request([a, b]))).model).toBe("b");
    expect(a.calls()).toBe(3);
  });

  it("recovers on the same model when a 503 retry succeeds", async () => {
    const a = model("a", [fail(503), text('{"statement":"ok"}')], 2);
    expect((await generateStructured(request([a]))).model).toBe("a");
  });

  it("falls back on 429 without retrying", async () => {
    const a = model("a", [fail(429)], 2);
    const b = model("b", [text('{"statement":"ok"}')]);
    expect((await generateStructured(request([a, b]))).model).toBe("b");
    expect(a.calls()).toBe(1);
  });

  it("falls back when the output breaks the schema", async () => {
    const a = model("a", [text(`{"statement":"${"x".repeat(60)}"}`)]);
    const b = model("b", [text("not json")]);
    const c = model("c", [text('{"statement":"ok"}')]);
    expect((await generateStructured(request([a, b, c]))).model).toBe("c");
  });

  it("judges the language only on the fields the caller names", async () => {
    const only = (statement: string) => ({
      ...request([model("a", [text(JSON.stringify({ statement }))])], "vi"),
      languageFields: (value: { statement: string }) => value.statement.split("|")[0],
    });
    const mixed = "Đạo hàm của hàm số là gì?|2x cos x";
    expect((await generateStructured(only(mixed))).value.statement).toBe(mixed);
    await expect(generateStructured(only("Dao ham cua ham so|đúng rồi nhé"))).rejects.toThrow();
  });

  it("falls back when Vietnamese output has no diacritics (S3)", async () => {
    const a = model("a", [text('{"statement":"San sang phong van thuat toan"}')]);
    const b = model("b", [text('{"statement":"Sẵn sàng phỏng vấn thuật toán"}')]);
    expect((await generateStructured(request([a, b], "vi"))).model).toBe("b");
  });

  it("throws AiUnavailableError with every attempt when all models fail", async () => {
    const a = model("a", [fail(500)]);
    const b = model("b", [text("{}")]);
    await expect(generateStructured(request([a, b]))).rejects.toBeInstanceOf(AiUnavailableError);
    await generateStructured(request([a, b])).catch((e: AiUnavailableError) => {
      expect(e.attempts.map((x) => x.model)).toEqual(["a", "b"]);
    });
  });

  it("throws when the chain is empty (no API keys configured)", async () => {
    await expect(generateStructured(request([]))).rejects.toBeInstanceOf(AiUnavailableError);
  });

  it("gives up on a model that hangs and moves on (per-call timeout)", async () => {
    const hang = new MockLanguageModelV4({
      modelId: "hang",
      doGenerate: (options) =>
        new Promise((_resolve, reject) => {
          options.abortSignal?.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    });
    const b = model("b", [text('{"statement":"ok"}')]);
    const result = await generateStructured({
      ...request([{ id: "hang", model: hang, retries503: 0 }, b]),
      timeoutMs: 20,
    });
    expect(result.model).toBe("b");
  });

  it("reports which model answered and what failed before it", async () => {
    const seen: unknown[] = [];
    const a = model("a", [fail(429)]);
    const b = model("b", [text('{"statement":"ok"}')]);
    await generateStructured({ ...request([a, b]), onResult: (info) => seen.push(info) });
    expect(seen).toEqual([{ model: "b", attempts: [{ model: "a", reason: "rate_limit" }] }]);
  });

  it("caps one model at its own limit, below the limit of the call", async () => {
    const slow: ChainModel = {
      id: "slow",
      retries503: 0,
      timeoutMs: 20,
      model: new MockLanguageModelV4({
        modelId: "slow",
        doGenerate: (options) =>
          new Promise((_resolve, reject) => {
            options.abortSignal?.addEventListener("abort", () => reject(new Error("aborted")));
          }),
      }),
    };
    const seen: unknown[] = [];
    const result = await generateStructured({
      ...request([slow, model("b", [text('{"statement":"ok"}')])]),
      mode: "interactive",
      timeoutMs: 5_000,
      onResult: (info) => seen.push(info),
    });
    expect(result.model).toBe("b");
    expect(seen).toEqual([{ model: "b", attempts: [{ model: "slow", reason: "timeout" }] }]);
  });

  it("records every 503 retry and an empty-output error as invalid output", async () => {
    const seen: unknown[] = [];
    const empty = Object.assign(new Error("No output generated"), {
      name: "AI_NoOutputGeneratedError",
    });
    const a = model("a", [fail(503), fail(503), fail(503)], 2);
    const b = model("b", [empty]);
    const c = model("c", [text('{"statement":"ok"}')]);
    await generateStructured({ ...request([a, b, c]), onResult: (info) => seen.push(info) });
    expect(seen).toEqual([
      {
        model: "c",
        attempts: [
          { model: "a", reason: "unavailable" },
          { model: "a", reason: "unavailable" },
          { model: "a", reason: "unavailable" },
          { model: "b", reason: "invalid_output" },
        ],
      },
    ]);
  });

  it("interactive mode stops the whole chain at its total budget", async () => {
    const hanging = (id: string): ChainModel => ({
      id,
      retries503: 0,
      model: new MockLanguageModelV4({
        modelId: id,
        doGenerate: (options) =>
          new Promise((_resolve, reject) => {
            options.abortSignal?.addEventListener("abort", () => reject(new Error("aborted")));
          }),
      }),
    });
    const started = Date.now();
    await expect(
      generateStructured({
        ...request([hanging("a"), hanging("b"), hanging("c")]),
        mode: "interactive",
        timeoutMs: 200,
        budgetMs: 300,
      }),
    ).rejects.toBeInstanceOf(AiUnavailableError);
    expect(Date.now() - started).toBeLessThan(550); // the chain alone would take 600
  });
});

describe("images", () => {
  it("VER-04: sends the photo with the prompt", async () => {
    const mock = new MockLanguageModelV4({
      modelId: "a",
      doGenerate: async () => text('{"statement":"ok"}'),
    });
    await generateStructured({
      ...request([{ id: "a", model: mock, retries503: 0 }]),
      images: [{ data: new Uint8Array([1, 2]), mediaType: "image/png" }],
    });
    const user = mock.doGenerateCalls[0]?.prompt.find((m) => m.role === "user");
    expect(user?.content).toMatchObject([
      { type: "text", text: "p" },
      { type: "file", mediaType: "image/png" },
    ]);
  });

  it("VER-04: encodes the photo once, whatever its size", async () => {
    // Longer than one chunk of the encoder, and not a multiple of three.
    const data = new Uint8Array(100_000).map((_, i) => i % 251);
    const mock = new MockLanguageModelV4({
      modelId: "a",
      doGenerate: async () => text('{"statement":"ok"}'),
    });
    await generateStructured({
      ...request([{ id: "a", model: mock, retries503: 0 }]),
      images: [{ data, mediaType: "image/png" }],
    });
    const user = mock.doGenerateCalls[0]?.prompt.find((m) => m.role === "user");
    expect(JSON.stringify(user?.content)).toContain(
      btoa(Array.from(data, (b) => String.fromCharCode(b)).join("")),
    );
  });
});

describe("who is to blame", () => {
  const filtered = { ...text(""), finishReason: { unified: "content-filter" as const, raw: "x" } };
  const blame = async (...results: (ReturnType<typeof text> | Error)[]) => {
    const chain = results.map((r, i) => model(`m${i}`, [r as ReturnType<typeof text>]));
    const error = await generateStructured(request(chain)).catch((e: unknown) => e);
    return error instanceof AiUnavailableError ? error.refusal : "no error";
  };

  it("VER-08: a filter on every model that looked blames the content", async () => {
    expect(await blame(filtered as never, filtered as never)).toBe("content");
    expect(await blame(fail(429), filtered as never)).toBe("content");
  });

  it("VER-08: HTTP 400 everywhere may be the content or our own request", async () => {
    expect(await blame(fail(400), fail(400))).toBe("request");
    expect(await blame(fail(429), filtered as never, fail(400))).toBe("request");
  });

  it("VER-08: a model that was out of reach says nothing about the content", async () => {
    // Seen live with a hollow photo: two models refused it, the third was overloaded.
    expect(await blame(fail(429), fail(400), fail(503))).toBe("request");
    expect(await blame(filtered as never, fail(500))).toBe("content");
    expect(await blame(fail(429), fail(503))).toBeNull();
  });

  it("VER-08: a model that answered, however badly, could read it", async () => {
    expect(await blame(fail(400), text("not json"))).toBeNull();
    expect(await blame(filtered as never, text('{"statement":1}'))).toBeNull();
  });
});

describe("retry after unusable output", () => {
  const run = (chain: ChainModel[]) =>
    generateStructured({
      chain,
      schema: Schema,
      system: "s",
      prompt: "p",
      locale: "vi",
      promptVersion: "t@1",
      mode: "interactive",
    });
  const unmarked = text(JSON.stringify({ statement: "on tap giai tich moi ngay" }));
  const marked = text(JSON.stringify({ statement: "Ôn tập giải tích mỗi ngày" }));

  it("asks the same model again when it dropped the diacritics and retriesOutput allows it", async () => {
    const lite = { ...model("lite", [unmarked, marked]), retriesOutput: 1 };
    const result = await run([lite, model("next", [marked])]);
    expect(result.model).toBe("lite");
  });

  it("moves on once the retry is used up, and never retries other failures", async () => {
    const lite = { ...model("lite", [unmarked]), retriesOutput: 1 };
    expect((await run([lite, model("next", [marked])])).model).toBe("next");
    expect(lite.calls()).toBe(2);
    const refused = { ...model("refused", [fail(400)]), retriesOutput: 1 };
    await run([refused, model("next", [marked])]);
    expect(refused.calls()).toBe(1);
  });
});

describe("schema sent to the model", () => {
  it("carries no hard limits, while the answer is still validated against them", async () => {
    let sent = "";
    const long = JSON.stringify({ statement: "x".repeat(41) });
    const mock = new MockLanguageModelV4({
      doGenerate: async (options) => {
        sent = JSON.stringify(options.responseFormat);
        return text(long);
      },
    });
    const run = generateStructured({
      chain: [{ id: "a", model: mock, retries503: 0 }],
      schema: Schema,
      system: "s",
      prompt: "p",
      locale: "en",
      promptVersion: "t@1",
    });
    await expect(run).rejects.toMatchObject({
      attempts: [{ model: "a", reason: "invalid_output" }],
    });
    expect(sent).toContain("at most 40 characters");
    expect(sent).not.toContain("maxLength");
  });

  it("records the HTTP status of other failures, so a refused schema shows up in the logs", async () => {
    const run = generateStructured({
      chain: [model("a", [fail(400)])],
      schema: Schema,
      system: "s",
      prompt: "p",
      locale: "en",
      promptVersion: "t@1",
    });
    await expect(run).rejects.toMatchObject({
      attempts: [{ model: "a", reason: "error", status: 400 }],
    });
  });
});

describe("looksVietnamese", () => {
  it("requires marks in every field with enough words, not just one character", () => {
    expect(
      looksVietnamese({
        statement: "Đạt 70% bài medium",
        metric: "so bai medium giai trong 35 phut",
      }),
    ).toBe(false);
    expect(looksVietnamese({ assumptions: ["Nguoi dung biet Python co ban"] })).toBe(false);
  });

  it("exempts numbers, dates and short technical terms", () => {
    expect(
      looksVietnamese({
        statement: "Sẵn sàng phỏng vấn thuật toán",
        target: "70%",
        deadline: "2027-03-15",
        metric: "LeetCode medium",
        assumptions: [],
      }),
    ).toBe(true);
  });

  it("accepts lists with some English terms when a lower share is asked for", () => {
    const topics = ["Cây nhị phân tìm kiếm", "Binary search tree", "Đồ thị có hướng"];
    expect(looksVietnamese(topics)).toBe(false);
    expect(looksVietnamese(topics, 0.5)).toBe(true);
    expect(looksVietnamese(["Cay nhi phan", "Do thi co huong", "Quy hoạch động"], 0.5)).toBe(false);
  });
});
