import { POOL_FILTERS } from "@repo/config";
import { z } from "zod";
import { fetchJson } from "./http";
import { leetcodeGraphql } from "./leetcode";

/**
 * Shared candidate pools (plan §11). Titles and descriptions are written by strangers: ids must
 * match a strict pattern because code builds links from them, and texts are cleaned and cut.
 */
export type PoolRow = {
  id: string;
  title: string;
  difficulty: "easy" | "medium" | "hard" | null;
  tags: string[];
  detail: string;
};

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const OWNER_NAME = /^[A-Za-z0-9][\w-]*\/[A-Za-z0-9_][\w.-]*$/;
const MAX_DETAIL = 200;
const MAX_TITLE = 120;
const DAY_MS = 86_400_000;

const clean = (text: string, max: number) =>
  text
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/[\p{Cc}\p{Cf}<>]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

const PROBLEMS_QUERY = `query problems($limit: Int!, $filters: QuestionListFilterInput) {
  list: questionList(categorySlug: "", limit: $limit, skip: 0, filters: $filters) {
    questions: data { titleSlug title difficulty isPaidOnly topicTags { slug } }
  }
}`;
const PROBLEMS_PER_TAG = 100;

const ProblemsResponse = z.object({
  data: z.object({
    list: z.object({
      questions: z.array(
        z.object({
          titleSlug: z.string(),
          title: z.string(),
          difficulty: z
            .string()
            .toLowerCase()
            .pipe(z.enum(["easy", "medium", "hard"])),
          isPaidOnly: z.boolean(),
          topicTags: z.array(z.object({ slug: z.string() })),
        }),
      ),
    }),
  }),
});

/** Free LeetCode problems of one tag, the classic ones first (LeetCode's own order). */
export async function fetchProblemsByTag(
  tag: string,
  fetchFn: typeof fetch = fetch,
): Promise<PoolRow[]> {
  const variables = { limit: PROBLEMS_PER_TAG, filters: { tags: [tag] } };
  const body = await leetcodeGraphql(PROBLEMS_QUERY, variables, ProblemsResponse, fetchFn);
  return (body?.data.list.questions ?? [])
    .filter((q) => !q.isPaidOnly && SLUG.test(q.titleSlug))
    .map((q) => ({
      id: q.titleSlug,
      title: clean(q.title, MAX_TITLE),
      difficulty: q.difficulty,
      tags: q.topicTags.map((t) => t.slug).filter((t) => SLUG.test(t)),
      detail: "",
    }));
}

const ModelsResponse = z.array(
  z.object({
    id: z.string(),
    gated: z.union([z.boolean(), z.string()]).optional(),
    pipeline_tag: z.string().optional(),
    tags: z.array(z.string()).default([]),
    safetensors: z.object({ total: z.number() }).optional(),
  }),
);
const UNWANTED_MODEL = /uncensored|abliterated|nsfw|jailbreak|heretic|erotic/i;
const MODEL_FIELDS = ["safetensors", "pipeline_tag", "tags", "gated"];

/** Trending models a learner can run and may use (decisions 2026-12-27). */
export async function fetchModels(fetchFn: typeof fetch = fetch): Promise<PoolRow[]> {
  const url = new URL("https://huggingface.co/api/models");
  url.searchParams.set("sort", "trendingScore");
  url.searchParams.set("limit", "100");
  url.searchParams.set("filter", "safetensors");
  for (const field of MODEL_FIELDS) url.searchParams.append("expand[]", field);
  const models = await fetchJson(
    "huggingface",
    { url: url.href, init: {} },
    ModelsResponse,
    fetchFn,
  );
  return (models ?? []).flatMap((m) => {
    const licence = m.tags.find((t) => t.startsWith("license:"))?.slice("license:".length);
    const size = m.safetensors?.total ?? Number.POSITIVE_INFINITY;
    const wanted =
      OWNER_NAME.test(m.id) &&
      !UNWANTED_MODEL.test(m.id) &&
      !m.tags.includes("not-for-all-audiences") &&
      !m.gated &&
      licence !== undefined &&
      size <= POOL_FILTERS.MODEL_MAX_PARAMETERS;
    if (!wanted) return [];
    const kind = clean(m.pipeline_tag ?? "", 40);
    const about = `${(size / 1e9).toFixed(1)}B parameters, license ${clean(licence, 40)}`;
    return {
      id: m.id,
      title: m.id,
      difficulty: null,
      tags: kind === "" ? [] : [kind],
      detail: kind === "" ? about : `${kind}, ${about}`,
    };
  });
}

const ReposResponse = z.object({
  items: z.array(
    z.object({
      full_name: z.string(),
      description: z.string().nullable(),
      language: z.string().nullable(),
      topics: z.array(z.string()).default([]),
      license: z.object({ spdx_id: z.string().nullable() }).nullable(),
    }),
  ),
});

const daysBefore = (today: string, days: number) =>
  new Date(Date.parse(`${today}T00:00:00Z`) - days * DAY_MS).toISOString().slice(0, 10);

/** Established, maintained AI repositories (decisions 2026-12-27). One unauthenticated call. */
export async function fetchRepos(today: string, fetchFn: typeof fetch = fetch): Promise<PoolRow[]> {
  const url = new URL("https://api.github.com/search/repositories");
  const query = [
    "topic:llm",
    `stars:>=${POOL_FILTERS.REPO_MIN_STARS}`,
    `created:<${daysBefore(today, POOL_FILTERS.REPO_MIN_AGE_DAYS)}`,
    `pushed:>${daysBefore(today, POOL_FILTERS.REPO_MAX_IDLE_DAYS)}`,
    "archived:false",
  ];
  url.searchParams.set("q", query.join(" "));
  url.searchParams.set("sort", "updated");
  url.searchParams.set("per_page", "100");
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "learning-log-check" };
  const body = await fetchJson(
    "github",
    { url: url.href, init: { headers } },
    ReposResponse,
    fetchFn,
  );
  return (body?.items ?? []).flatMap((r) => {
    const licence = r.license?.spdx_id ?? "NOASSERTION";
    if (!OWNER_NAME.test(r.full_name) || licence === "NOASSERTION") return [];
    const about = clean(r.description ?? "", MAX_DETAIL);
    return {
      id: r.full_name,
      title: r.full_name,
      difficulty: null,
      tags: r.topics.filter((t) => SLUG.test(t)).slice(0, 8),
      detail: r.language === null ? about : `${clean(r.language, 30)}. ${about}`,
    };
  });
}
