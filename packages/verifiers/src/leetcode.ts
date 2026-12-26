import { z } from "zod";
import { fetchJson } from "./http";

const LEETCODE_GRAPHQL = "https://leetcode.com/graphql";

// Raw GraphQL, as measured from Workers in spike S1. The API is unofficial (plan §12).
const PROFILE_QUERY = `query profile($username: String!) {
  matchedUser(username: $username) { username profile { aboutMe } }
}`;

const ProfileResponse = z.object({
  data: z.object({
    matchedUser: z
      .object({ username: z.string(), profile: z.object({ aboutMe: z.string().nullable() }) })
      .nullable(),
  }),
});

export type LeetcodeProfile = { username: string; aboutMe: string | null };

/** One GraphQL call; values travel as variables, never inside the query text. */
export async function leetcodeGraphql<T>(
  query: string,
  variables: Record<string, unknown>,
  schema: z.ZodType<T>,
  fetchFn: typeof fetch,
): Promise<T | null> {
  return fetchJson(
    "leetcode",
    {
      url: LEETCODE_GRAPHQL,
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json", Referer: "https://leetcode.com/" },
        body: JSON.stringify({ query, variables }),
      },
    },
    schema,
    fetchFn,
  );
}

/** Public profile of a LeetCode user, or null if the name does not exist (ONB-06). */
export async function fetchLeetcodeProfile(
  username: string,
  fetchFn: typeof fetch = fetch,
): Promise<LeetcodeProfile | null> {
  const body = await leetcodeGraphql(PROFILE_QUERY, { username }, ProfileResponse, fetchFn);
  const user = body?.data.matchedUser ?? null;
  return user === null ? null : { username: user.username, aboutMe: user.profile.aboutMe };
}

const STATS_QUERY = `query stats($username: String!) {
  matchedUser(username: $username) {
    submitStatsGlobal { acSubmissionNum { difficulty count } }
    tagProblemCounts {
      advanced { tagSlug problemsSolved }
      intermediate { tagSlug problemsSolved }
      fundamental { tagSlug problemsSolved }
    }
  }
}`;

const TagCounts = z.array(z.object({ tagSlug: z.string(), problemsSolved: z.number() }));
const StatsResponse = z.object({
  data: z.object({
    matchedUser: z
      .object({
        submitStatsGlobal: z.object({
          acSubmissionNum: z
            .array(z.object({ difficulty: z.string(), count: z.number() }))
            .transform((rows) => Object.fromEntries(rows.map((r) => [r.difficulty, r.count])))
            .pipe(z.object({ Easy: z.number(), Medium: z.number(), Hard: z.number() })),
        }),
        tagProblemCounts: z.object({
          advanced: TagCounts,
          intermediate: TagCounts,
          fundamental: TagCounts,
        }),
      })
      .nullable(),
  }),
});

export type LeetcodeStats = {
  easy: number;
  medium: number;
  hard: number;
  /** Solved problems by tag slug; tags without any are absent. */
  tagSolved: Record<string, number>;
};

/** Solved problems of a user by difficulty and tag, or null if the name does not exist (ONB-10). */
export async function fetchLeetcodeStats(
  username: string,
  fetchFn: typeof fetch = fetch,
): Promise<LeetcodeStats | null> {
  const body = await leetcodeGraphql(STATS_QUERY, { username }, StatsResponse, fetchFn);
  const user = body?.data.matchedUser ?? null;
  if (user === null) return null;
  const solved = user.submitStatsGlobal.acSubmissionNum;
  const { advanced, intermediate, fundamental } = user.tagProblemCounts;
  return {
    easy: solved.Easy,
    medium: solved.Medium,
    hard: solved.Hard,
    tagSolved: Object.fromEntries(
      [...advanced, ...intermediate, ...fundamental].map((t) => [t.tagSlug, t.problemsSolved]),
    ),
  };
}

const RECENT_AC_QUERY = `query recentAc($username: String!, $limit: Int!) {
  recentAcSubmissionList(username: $username, limit: $limit) { titleSlug timestamp }
}`;
/** LeetCode returns at most 20 accepted submissions (S1). */
const RECENT_LIMIT = 20;

const RecentAcResponse = z.object({
  data: z.object({
    recentAcSubmissionList: z.array(
      z.object({ titleSlug: z.string(), timestamp: z.coerce.number().int().positive() }),
    ),
  }),
});

export type AcceptedSubmission = { slug: string; at: string };

/** The latest accepted submissions of a user, newest first. */
export async function fetchRecentAccepted(
  username: string,
  fetchFn: typeof fetch = fetch,
): Promise<AcceptedSubmission[]> {
  const variables = { username, limit: RECENT_LIMIT };
  const body = await leetcodeGraphql(RECENT_AC_QUERY, variables, RecentAcResponse, fetchFn);
  return (body?.data.recentAcSubmissionList ?? []).map((s) => ({
    slug: s.titleSlug,
    at: new Date(s.timestamp * 1000).toISOString(),
  }));
}
