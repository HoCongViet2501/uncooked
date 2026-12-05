import { z } from "zod";

export const LEETCODE_GRAPHQL = "https://leetcode.com/graphql";

export const RECENT_AC_QUERY = `query recentAc($username: String!, $limit: Int!) {
  recentAcSubmissionList(username: $username, limit: $limit) { id title titleSlug timestamp }
}`;

export const PROFILE_QUERY = `query profile($username: String!) {
  matchedUser(username: $username) { username profile { aboutMe } }
}`;

export type RecentAc = { id: string; title: string; titleSlug: string; timestamp: number };

export type ProbeResult<T> =
  | { ok: true; data: T; status: number; ms: number }
  | { ok: false; status: number; ms: number; error: string; bodySnippet: string };

const RecentAcResponse = z.object({
  data: z.object({
    recentAcSubmissionList: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        titleSlug: z.string(),
        timestamp: z.coerce.number().int(),
      }),
    ),
  }),
});

const ProfileResponse = z.object({
  data: z.object({
    matchedUser: z
      .object({ username: z.string(), profile: z.object({ aboutMe: z.string().nullable() }) })
      .nullable(),
  }),
});

async function postGraphql<T>(
  query: string,
  variables: Record<string, unknown>,
  parse: (json: unknown) => T,
  fetchFn: typeof fetch,
): Promise<ProbeResult<T>> {
  const started = performance.now();
  const elapsed = (): number => Math.round(performance.now() - started);
  let status = 0;
  let text = "";
  try {
    const res = await fetchFn(LEETCODE_GRAPHQL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Referer: "https://leetcode.com/" },
      body: JSON.stringify({ query, variables }),
    });
    status = res.status;
    text = await res.text();
    if (!res.ok) {
      return { ok: false, status, ms: elapsed(), error: `HTTP ${status}`, bodySnippet: text.slice(0, 300) };
    }
    return { ok: true, data: parse(JSON.parse(text)), status, ms: elapsed() };
  } catch (err) {
    const error = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return { ok: false, status, ms: elapsed(), error, bodySnippet: text.slice(0, 300) };
  }
}

export function fetchRecentAc(
  username: string,
  limit: number,
  fetchFn: typeof fetch = fetch,
): Promise<ProbeResult<RecentAc[]>> {
  return postGraphql(
    RECENT_AC_QUERY,
    { username, limit },
    (json) => RecentAcResponse.parse(json).data.recentAcSubmissionList,
    fetchFn,
  );
}

export function fetchAboutMe(
  username: string,
  fetchFn: typeof fetch = fetch,
): Promise<ProbeResult<string | null>> {
  return postGraphql(
    PROFILE_QUERY,
    { username },
    (json) => ProfileResponse.parse(json).data.matchedUser?.profile.aboutMe ?? null,
    fetchFn,
  );
}
