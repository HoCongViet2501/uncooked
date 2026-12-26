import { GRADING } from "@repo/config";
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

const FULL_NAME = /^[A-Za-z0-9][\w-]*\/(?!\.+$)[\w.-]+$/;
const HTTP_CONFLICT = 409;
const CommitList = z.array(z.object({ sha: z.string(), parents: z.array(z.unknown()) }));
const CommitDetail = z.object({
  files: z
    .array(
      z.object({
        filename: z.string(),
        additions: z.number(),
        // Missing for binary and very large files.
        patch: z.string().default(""),
      }),
    )
    .default([]),
});

export type Commit = { sha: string; files: { path: string; added: number; patch: string }[] };
export type CommitQuery = {
  repo: string;
  author: string;
  since: string;
  until: string;
  /** Only commits that touch files under this pattern. */
  pathGlob?: string;
  /** A token without permissions raises the limit from 60 to 5000 requests per hour. */
  token?: string;
};

/** The author's latest commits in a time range, without merges (VER-02). */
export async function fetchCommits(
  { repo, author, since, until, pathGlob, token }: CommitQuery,
  fetchFn: typeof fetch = fetch,
): Promise<Commit[]> {
  if (!FULL_NAME.test(repo)) return [];
  const init = {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "learning-log-check",
      ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }),
    },
  };
  const url = new URL(`https://api.github.com/repos/${repo}/commits`);
  const per_page = String(GRADING.COMMITS_MAX);
  // The folder before the first wildcard; the caller still checks each file with matchesGlob.
  const path = pathGlob?.split("*")[0]?.replace(/\/$/, "") ?? "";
  url.search = new URLSearchParams({
    author,
    since,
    until,
    per_page,
    ...(path === "" ? {} : { path }),
  }).toString();
  // 409: the repository has no commit at all.
  const list = await fetchJson(
    "github",
    { url: url.href, init, notFound: [404, HTTP_CONFLICT] },
    CommitList,
    fetchFn,
  );
  const own = (list ?? []).filter((c) => c.parents.length < 2);
  return Promise.all(
    own.map(async ({ sha }) => {
      const detail = await fetchJson(
        "github",
        { url: `https://api.github.com/repos/${repo}/commits/${encodeURIComponent(sha)}`, init },
        CommitDetail,
        fetchFn,
      );
      const files = (detail?.files ?? []).map((f) => ({
        path: f.filename,
        added: f.additions,
        patch: f.patch,
      }));
      return { sha, files };
    }),
  );
}

/** "*" stays inside a folder, "**" does not. No pattern matches every file. */
export function matchesGlob(path: string, glob: string | undefined): boolean {
  if (glob === undefined) return true;
  const pattern = glob
    .split("**")
    .map((part) =>
      part
        .split("*")
        .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("[^/]*"),
    )
    .join(".*");
  return new RegExp(`^${pattern}$`).test(path);
}
