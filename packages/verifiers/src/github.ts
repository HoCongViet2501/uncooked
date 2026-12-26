import { z } from "zod";
import { fetchJson } from "./http";

const RepoResponse = z.object({ full_name: z.string(), private: z.boolean() });

/**
 * A public repository by "owner/name", or null if it is missing or private. No token is sent, so
 * the GitHub limit is 60 requests per hour and IP.
 */
export async function fetchPublicRepo(
  fullName: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ fullName: string } | null> {
  const repo = await fetchJson(
    "github",
    {
      url: `https://api.github.com/repos/${fullName}`,
      // GitHub refuses requests without a User-Agent.
      init: {
        headers: { Accept: "application/vnd.github+json", "User-Agent": "learning-log-check" },
      },
      notFound: 404,
    },
    RepoResponse,
    fetchFn,
  );
  return repo === null || repo.private ? null : { fullName: repo.full_name };
}
