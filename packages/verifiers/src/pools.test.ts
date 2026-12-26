import { describe, expect, it } from "vitest";
import { ExternalApiError, fetchModels, fetchProblemsByTag, fetchRepos } from "./index";

function fakeFetch(body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

describe("fetchProblemsByTag", () => {
  const question = (over: object = {}) => ({
    titleSlug: "two-sum",
    title: "Two Sum",
    difficulty: "Easy",
    isPaidOnly: false,
    topicTags: [{ slug: "array" }, { slug: "hash-table" }],
    ...over,
  });
  const answer = (...questions: object[]) => ({ data: { list: { questions } } });

  it("keeps free problems and sends the tag as a variable", async () => {
    const f = fakeFetch(answer(question(), question({ titleSlug: "paid", isPaidOnly: true })));
    expect(await fetchProblemsByTag("array", f.fn)).toEqual([
      {
        id: "two-sum",
        title: "Two Sum",
        difficulty: "easy",
        tags: ["array", "hash-table"],
        detail: "",
      },
    ]);
    const body = JSON.parse(String(f.calls[0]?.init.body));
    expect(body.variables).toMatchObject({ filters: { tags: ["array"] } });
    expect(body.query).not.toContain("array");
  });

  it("drops a slug that is not a slug and fails on another schema", async () => {
    const bad = fakeFetch(answer(question({ titleSlug: "../../evil" })));
    expect(await fetchProblemsByTag("array", bad.fn)).toEqual([]);
    await expect(fetchProblemsByTag("array", fakeFetch({ data: {} }).fn)).rejects.toThrow(
      ExternalApiError,
    );
  });
});

describe("fetchModels", () => {
  const model = (id: string, over: object = {}) => ({
    id,
    gated: false,
    pipeline_tag: "text-generation",
    tags: ["safetensors", "license:apache-2.0"],
    safetensors: { total: 4_000_000_000 },
    ...over,
  });

  it("keeps small, licensed, open models with a plain description", async () => {
    const f = fakeFetch([model("Qwen/Qwen3.5-4B")]);
    expect(await fetchModels(f.fn)).toEqual([
      {
        id: "Qwen/Qwen3.5-4B",
        title: "Qwen/Qwen3.5-4B",
        difficulty: null,
        tags: ["text-generation"],
        detail: "text-generation, 4.0B parameters, license apache-2.0",
      },
    ]);
    expect(f.calls[0]?.url).toContain("filter=safetensors");
  });

  it.each([
    ["too large", model("a/b", { safetensors: { total: 30_000_000_000 } })],
    ["unknown size", model("a/b", { safetensors: undefined })],
    ["no licence", model("a/b", { tags: ["safetensors"] })],
    ["gated", model("a/b", { gated: "manual" })],
    ["adult", model("a/b", { tags: ["license:mit", "not-for-all-audiences"] })],
    ["uncensored", model("a/Some-Uncensored-4B")],
    ["abliterated", model("a/some-abliterated")],
    ["odd id", model("a/b/../c")],
  ])("drops a model: %s", async (_, m) => {
    expect(await fetchModels(fakeFetch([m]).fn)).toEqual([]);
  });
});

describe("fetchRepos", () => {
  const repo = (over: object = {}) => ({
    full_name: "ollama/ollama",
    description: "Get up and running with models.",
    private: false,
    language: "Go",
    topics: ["llm", "go"],
    license: { spdx_id: "MIT" },
    ...over,
  });

  it("asks only for old, popular, maintained repositories", async () => {
    const f = fakeFetch({ items: [repo()] });
    expect(await fetchRepos("2026-12-27", f.fn)).toEqual([
      {
        id: "ollama/ollama",
        title: "ollama/ollama",
        difficulty: null,
        tags: ["llm", "go"],
        detail: "Go. Get up and running with models.",
      },
    ]);
    const q = new URL(f.calls[0]?.url ?? "").searchParams.get("q");
    expect(q).toBe("topic:llm stars:>=2000 created:<2026-06-30 pushed:>2026-09-28 archived:false");
  });

  it("drops repositories without an open licence and cleans the description", async () => {
    const f = fakeFetch({
      items: [
        repo({ license: { spdx_id: "NOASSERTION" } }),
        repo({ license: null }),
        repo({
          full_name: "a/b",
          description: `Visit https://evil.test/x\u0000\n<b>now</b> ${"y".repeat(400)}`,
        }),
      ],
    });
    const [only, ...rest] = await fetchRepos("2026-12-27", f.fn);
    expect(rest).toEqual([]);
    expect(only?.detail).toMatch(/^Go\. Visit b now \/b y+$/);
    expect(only?.detail.length).toBeLessThanOrEqual(204);
  });
});
