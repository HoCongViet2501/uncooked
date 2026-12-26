import { LEETCODE_EASY_PROBLEMS } from "./leetcode";
import type { SourceId, TaskType } from "./schema";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const OWNER_NAME = /^[A-Za-z0-9][\w-]*\/(?!\.+$)[\w.-]+$/;

/** The link of a candidate. Only code builds links (architecture rule 4); null if it has none. */
export function candidateUrl(source: SourceId, id: string): string | null {
  switch (source) {
    case "leetcode_pool":
    case "review_queue":
      return SLUG.test(id) ? `https://leetcode.com/problems/${id}/` : null;
    case "hf_models":
      return OWNER_NAME.test(id) ? `https://huggingface.co/${id}` : null;
    case "github_repos":
      return OWNER_NAME.test(id) ? `https://github.com/${id}` : null;
    case "user_materials":
      return null;
  }
}

/** A quiz-only task on the user's material asks about earlier work (PLAN-08). */
export const isRecallType = (type: Pick<TaskType, "source" | "verify">): boolean =>
  type.source === "user_materials" && type.verify.every((m) => m.type === "quiz");

/**
 * Questions the planner writes together with a task. Null for models and repositories: it knows
 * one line about them, so their quiz is written from the work handed in (decisions 2026-12-27).
 */
export function quizWithPlan(type: Pick<TaskType, "source" | "verify">): number | null {
  if (type.source === "hf_models" || type.source === "github_repos") return null;
  return type.verify.find((m) => m.type === "quiz")?.questions ?? null;
}

/**
 * Whether the planner writes the steps of a task. Not for LeetCode problems: the steps are always
 * the same, and in tests the models kept naming the technique to use.
 */
export const needsSteps = (type: Pick<TaskType, "source">): boolean =>
  type.source !== "leetcode_pool" && type.source !== "review_queue";

export type FallbackCandidate = {
  id: string;
  title: string;
  difficulty: "easy" | "medium" | "hard" | null;
  tags: string[];
  detail: string;
};

const problem = (
  id: string,
  title: string,
  difficulty: "medium" | "hard",
  ...tags: string[]
): FallbackCandidate => ({ id, title, difficulty, tags, detail: "" });
const link = (id: string, detail: string): FallbackCandidate => ({
  id,
  title: id,
  difficulty: null,
  tags: [],
  detail,
});

/** Used while a shared pool is empty, so there is always work to give (checked 2026-12-27). */
export const FALLBACK_CANDIDATES: Record<
  "leetcode_pool" | "hf_models" | "github_repos",
  readonly FallbackCandidate[]
> = {
  leetcode_pool: [
    ...LEETCODE_EASY_PROBLEMS.map((p) => ({
      id: p.slug,
      title: p.title,
      difficulty: "easy" as const,
      tags: [],
      detail: "",
    })),
    problem("3sum", "3Sum", "medium", "array", "two-pointers", "sorting"),
    problem(
      "container-with-most-water",
      "Container With Most Water",
      "medium",
      "two-pointers",
      "greedy",
    ),
    problem("group-anagrams", "Group Anagrams", "medium", "hash-table", "string"),
    problem(
      "number-of-islands",
      "Number of Islands",
      "medium",
      "depth-first-search",
      "breadth-first-search",
    ),
    problem("coin-change", "Coin Change", "medium", "dynamic-programming"),
    problem("course-schedule", "Course Schedule", "medium", "graph"),
    problem("subsets", "Subsets", "medium", "backtracking"),
    problem("daily-temperatures", "Daily Temperatures", "medium", "stack"),
    problem(
      "search-in-rotated-sorted-array",
      "Search in Rotated Sorted Array",
      "medium",
      "binary-search",
    ),
    problem("trapping-rain-water", "Trapping Rain Water", "hard", "two-pointers", "stack"),
    problem(
      "minimum-window-substring",
      "Minimum Window Substring",
      "hard",
      "sliding-window",
      "hash-table",
    ),
    problem("merge-k-sorted-lists", "Merge k Sorted Lists", "hard", "linked-list"),
  ],
  hf_models: [
    link("sentence-transformers/all-MiniLM-L6-v2", "sentence embeddings, very small"),
    link("openai/whisper-tiny", "speech recognition, very small"),
    link("distilbert/distilbert-base-uncased", "masked language model"),
    link("google/vit-base-patch16-224", "image classification"),
    link("facebook/bart-large-cnn", "summarisation"),
    link("HuggingFaceTB/SmolLM2-360M-Instruct", "small chat model"),
    link("Qwen/Qwen2.5-0.5B-Instruct", "small chat model"),
    link("microsoft/resnet-50", "image classification"),
  ],
  github_repos: [
    link("ollama/ollama", "run language models locally"),
    link("ggml-org/llama.cpp", "language model inference in C and C++"),
    link("huggingface/transformers", "model library"),
    link("vllm-project/vllm", "fast model serving"),
    link("karpathy/nanoGPT", "small GPT training code"),
    link("langchain-ai/langgraph", "agents as graphs"),
    link("run-llama/llama_index", "retrieval over your own data"),
    link("openai/whisper", "speech recognition"),
  ],
};
