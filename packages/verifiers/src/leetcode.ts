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

/** Public profile of a LeetCode user, or null if the name does not exist (ONB-06). */
export async function fetchLeetcodeProfile(
  username: string,
  fetchFn: typeof fetch = fetch,
): Promise<LeetcodeProfile | null> {
  const body = await fetchJson(
    "leetcode",
    {
      url: LEETCODE_GRAPHQL,
      init: {
        method: "POST",
        headers: { "Content-Type": "application/json", Referer: "https://leetcode.com/" },
        body: JSON.stringify({ query: PROFILE_QUERY, variables: { username } }),
      },
    },
    ProfileResponse,
    fetchFn,
  );
  const user = body?.data.matchedUser ?? null;
  return user === null ? null : { username: user.username, aboutMe: user.profile.aboutMe };
}
