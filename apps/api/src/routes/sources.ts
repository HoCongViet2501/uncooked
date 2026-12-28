import {
  AiUnavailableError,
  condensePages,
  documentLocale,
  type RawOutline,
  type Roadmap,
  type RoadmapPromptInput,
  type StructuredResult,
  toOutline,
} from "@repo/ai";
import { type Locale, MATERIAL_LIMITS } from "@repo/config";
import {
  layoutRoadmap,
  localDate,
  missingSources,
  onboardingStep,
  ownershipProven,
  type Profile,
  roadmapWeekCount,
  studyDomains,
} from "@repo/core";
import { getPlaybook, Hostname, type Playbook, sourceNeeds } from "@repo/playbooks";
import { ExternalApiError, type LeetcodeProfile } from "@repo/verifiers";
import { type Context, Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { type AiCallDeps, mayCallAi } from "../ai-calls";
import type { AuthVariables } from "../auth";
import type { PdfText } from "../pdf";
import type { PlacementStore } from "../placement-store";
import { type SigningStore, savedLists } from "../signing-store";
import type { Material, SourcesStore } from "../sources-store";
import type { Draft, OnboardingStore, ProfileStore, StoredGoal } from "../store";

/** What every step after the goal needs to load the caller's draft. */
export type DraftDeps = {
  store: ProfileStore;
  onboarding: OnboardingStore;
  sources: SourcesStore;
};
export type SourcesDeps = DraftDeps &
  AiCallDeps & {
    placements: PlacementStore;
    signing: SigningStore;
    now: () => string;
    newCode: () => string;
    leetcodeProfile: (username: string) => Promise<LeetcodeProfile | null>;
    /** GitHub login from the user's linked identity, never from the client. */
    githubUsername: (userId: string) => Promise<string | null>;
    publicRepo: (fullName: string) => Promise<{ fullName: string } | null>;
    readPdf: (bytes: Uint8Array) => Promise<PdfText>;
    outlineMaterial: (input: {
      title: string;
      text: string;
      locale: Locale;
    }) => Promise<StructuredResult<RawOutline>>;
    planRoadmap: (input: RoadmapPromptInput) => Promise<StructuredResult<Roadmap>>;
  };

export type Sources = Awaited<ReturnType<SourcesStore["getSources"]>>;
type ConfirmedDraft = Draft & { goal: StoredGoal };
export type DraftVariables = AuthVariables & {
  draft: ConfirmedDraft;
  playbook: Playbook;
  profile: Profile;
};

export const outlined = (materials: Material[]) => materials.filter((m) => m.outline !== null);

/**
 * ONB-04 progress of a draft whose goal is confirmed or not. Without `later` it answers
 * for the earlier steps only: "schedule" then means "everything before it is done".
 */
export function progress(
  draft: Draft,
  playbook: Playbook,
  sources: Sources,
  later = { scheduleAccepted: false, blockingDone: false },
) {
  const missing = missingSources(sourceNeeds(playbook), {
    connections: sources.connections,
    outlinedMaterials: outlined(sources.materials).length,
  });
  const step = onboardingStep({
    goalConfirmed: draft.goal?.confirmed ?? false,
    missing,
    roadmapWeeks: sources.roadmap.length,
    placementDone: sources.placementDone,
    ...later,
  });
  return { missing, step };
}

/** Logs and answers for failures of outside services; rethrows everything else. */
export function outsideFailure(error: unknown): { error: string } {
  if (error instanceof AiUnavailableError) {
    // Model ids and failure reasons only; never prompt or user content.
    console.warn("ai unavailable", { attempts: error.attempts });
    return { error: "AI_UNAVAILABLE" };
  }
  if (error instanceof ExternalApiError) {
    console.warn("external api unavailable", { service: error.service, reason: error.reason });
    return { error: `${error.service.toUpperCase()}_UNAVAILABLE` };
  }
  throw error;
}

const LeetcodeBody = z.strictObject({ username: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/) });
/** "owner/name" or the repo's github.com address. */
const RepoBody = z.strictObject({
  repo: z
    .string()
    .trim()
    .max(200)
    .transform((s) => s.replace(/^https:\/\/github\.com\//, "").replace(/(\.git)?\/?$/, ""))
    .pipe(z.string().regex(/^[A-Za-z0-9-]+\/(?!\.+$)[A-Za-z0-9._-]+$/)),
});
const MaterialBody = z.strictObject({
  title: z.string().trim().min(1).max(120),
  size: z.number().int().positive(),
  domains: z.array(z.string().trim().toLowerCase().pipe(Hostname)).max(MATERIAL_LIMITS.MAX_DOMAINS),
});

/** Steps 3 and 4 work on the caller's own draft with a confirmed goal (ONB-03). */
export const confirmedDraft = (deps: DraftDeps) =>
  createMiddleware<{ Variables: DraftVariables }>(async (c, next) => {
    const userId = c.get("userId");
    const [draft, profile, active] = await Promise.all([
      deps.onboarding.getDraft(userId),
      deps.store.getProfile(userId),
      deps.store.hasActiveContract(userId),
    ]);
    if (active) return c.json({ error: "CONTRACT_ACTIVE" }, 409);
    if (draft === null || profile === null) return c.json({ error: "NO_DRAFT" }, 409);
    if (draft.goal === null || !draft.goal.confirmed)
      return c.json({ error: "GOAL_NOT_CONFIRMED" }, 409);
    const playbook = getPlaybook(draft.playbookSlug, draft.playbookVersion);
    if (playbook === undefined) return c.json({ error: "UNKNOWN_PLAYBOOK" }, 409);
    c.set("draft", { ...draft, goal: draft.goal });
    c.set("playbook", playbook);
    c.set("profile", profile);
    await next();
  });

/** Plan §7 step 3. Handlers parse, call core, packages/ai or packages/verifiers, write (rule 2). */
export function sourcesRoutes(deps: SourcesDeps) {
  type C = Context<{ Variables: DraftVariables }>;

  const load = (c: C) => deps.sources.getSources(c.get("userId"), c.get("draft").id);

  /** The roadmap and the placement test were built from other material (ONB-07). */
  async function sourcesChanged(c: C) {
    const [userId, draftId] = [c.get("userId"), c.get("draft").id];
    await deps.sources.clearRoadmap(userId, draftId);
    await deps.placements.deletePlacement(userId, draftId);
  }

  /** The state of step 3 after a request; the web app renders only this. */
  async function view(c: C) {
    const sources = await load(c);
    const playbook = c.get("playbook");
    return c.json({
      ...progress(c.get("draft"), playbook, sources),
      needs: sourceNeeds(playbook),
      connections: sources.connections,
      materials: sources.materials.map(({ path: _path, ...material }) => material),
      roadmap: sources.roadmap,
    });
  }

  return new Hono<{ Variables: DraftVariables }>()
    .use("*", confirmedDraft(deps))
    .get("/sources", view)
    .post("/connections/leetcode", async (c) => {
      const body = LeetcodeBody.safeParse(await c.req.json().catch(() => undefined));
      if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
      let profile: LeetcodeProfile | null;
      try {
        profile = await deps.leetcodeProfile(body.data.username);
      } catch (error) {
        return c.json(outsideFailure(error), 503);
      }
      if (profile === null) return c.json({ error: "LEETCODE_USER_NOT_FOUND" }, 422);
      const current = (await load(c)).connections.find((x) => x.provider === "leetcode");
      // ONB-06: the same account keeps its verification or pending code; another one starts over.
      if (current?.username !== profile.username) {
        await deps.sources.saveConnection(
          c.get("userId"),
          {
            provider: "leetcode",
            username: profile.username,
            verified: false,
            code: deps.newCode(),
            repo: null,
          },
          deps.now(),
        );
        // ONB-07: the statistics were those of the other account.
        await deps.placements.deletePlacement(c.get("userId"), c.get("draft").id);
      }
      return view(c);
    })
    .post("/connections/leetcode/verify", async (c) => {
      const current = (await load(c)).connections.find((x) => x.provider === "leetcode");
      if (current === undefined) return c.json({ error: "NO_CONNECTION" }, 409);
      if (current.verified) return view(c);
      let profile: LeetcodeProfile | null;
      try {
        profile = await deps.leetcodeProfile(current.username);
      } catch (error) {
        return c.json(outsideFailure(error), 503);
      }
      if (!ownershipProven(profile?.aboutMe ?? null, current.code ?? ""))
        return c.json({ error: "CODE_NOT_FOUND" }, 422);
      await deps.sources.saveConnection(
        c.get("userId"),
        { ...current, verified: true, code: null },
        deps.now(),
      );
      return view(c);
    })
    .post("/connections/github", async (c) => {
      const username = await deps.githubUsername(c.get("userId"));
      if (username === null) return c.json({ error: "GITHUB_NOT_LINKED" }, 409);
      const current = (await load(c)).connections.find((x) => x.provider === "github");
      await deps.sources.saveConnection(
        c.get("userId"),
        {
          provider: "github",
          username,
          verified: true,
          code: null,
          repo: current?.username === username ? current.repo : null,
        },
        deps.now(),
      );
      return view(c);
    })
    .put("/connections/github/repo", async (c) => {
      const body = RepoBody.safeParse(await c.req.json().catch(() => undefined));
      if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
      const current = (await load(c)).connections.find((x) => x.provider === "github");
      if (current === undefined || !current.verified)
        return c.json({ error: "NO_CONNECTION" }, 409);
      let repo: { fullName: string } | null;
      try {
        repo = await deps.publicRepo(body.data.repo);
      } catch (error) {
        return c.json(outsideFailure(error), 503);
      }
      if (repo === null) return c.json({ error: "REPO_NOT_FOUND" }, 422);
      await deps.sources.saveConnection(
        c.get("userId"),
        { ...current, repo: repo.fullName },
        deps.now(),
      );
      return view(c);
    })
    .post("/materials", async (c) => {
      const body = MaterialBody.safeParse(await c.req.json().catch(() => undefined));
      if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
      if (!c.get("playbook").acceptsMaterials)
        return c.json({ error: "MATERIALS_NOT_ACCEPTED" }, 422);
      if (body.data.size > MATERIAL_LIMITS.MAX_BYTES)
        return c.json({ error: "MATERIAL_TOO_LARGE" }, 422);
      if ((await load(c)).materials.length >= MATERIAL_LIMITS.MAX_PER_DRAFT)
        return c.json({ error: "TOO_MANY_MATERIALS" }, 422);
      // ONB-15: a site on the saved blocklist cannot become a study site.
      const blocklist = await deps.signing.getBlocklist(c.get("userId"), c.get("draft").id);
      const blacklist = savedLists(blocklist)?.blacklist ?? [];
      if (studyDomains(body.data.domains, blacklist).blocked.length > 0)
        return c.json({ error: "DOMAIN_BLOCKED" }, 422);
      const { id, path, token } = await deps.sources.addMaterial(
        c.get("userId"),
        c.get("draft").id,
        { title: body.data.title, domains: body.data.domains },
      );
      return c.json({ materialId: id, upload: { path, token } });
    })
    .post("/materials/:id/outline", async (c) => {
      const material = (await load(c)).materials.find((m) => m.id === c.req.param("id"));
      if (material === undefined) return c.json({ error: "MATERIAL_NOT_FOUND" }, 404);
      if (material.outline !== null) return view(c);
      const bytes = await deps.sources.readMaterial(material.path);
      if (bytes === null) return c.json({ error: "MATERIAL_NOT_UPLOADED" }, 409);
      const pdf = await deps.readPdf(bytes);
      if (!pdf.ok) return c.json({ error: pdf.code }, 422);
      const text = condensePages(pdf.pages, MATERIAL_LIMITS.PROMPT_CHARS);
      const letters = pdf.pages.join("").match(/\p{L}/gu)?.length ?? 0;
      if (letters < MATERIAL_LIMITS.MIN_TEXT_LETTERS)
        return c.json({ error: "MATERIAL_NO_TEXT" }, 422);
      if (!(await mayCallAi(deps, c.get("userId")))) return c.json({ error: "AI_LIMIT" }, 429);
      let result: StructuredResult<RawOutline>;
      try {
        result = await deps.outlineMaterial({
          title: material.title,
          text,
          locale: documentLocale(text),
        });
      } catch (error) {
        return c.json(outsideFailure(error), 503);
      }
      const userId = c.get("userId");
      const saved = await deps.sources.saveOutline(userId, material.id, {
        outline: toOutline(result.value, pdf.pages.length, material.id),
        pageCount: pdf.pages.length,
        source: { model: result.model, promptVersion: result.promptVersion },
      });
      if (!saved) return c.json({ error: "MATERIAL_NOT_FOUND" }, 404);
      await sourcesChanged(c);
      return view(c);
    })
    .delete("/materials/:id", async (c) => {
      const material = (await load(c)).materials.find((m) => m.id === c.req.param("id"));
      if (material === undefined) return c.json({ error: "MATERIAL_NOT_FOUND" }, 404);
      const userId = c.get("userId");
      await deps.sources.removeMaterial(userId, material);
      if (material.outline !== null) await sourcesChanged(c);
      return view(c);
    })
    .post("/roadmap", async (c) => {
      const userId = c.get("userId");
      const [draft, playbook, profile] = [c.get("draft"), c.get("playbook"), c.get("profile")];
      const before = await load(c);
      if (progress(draft, playbook, before).missing.length > 0)
        return c.json({ error: "SOURCES_INCOMPLETE" }, 422);
      const { locale, timezone: tz } = profile;
      const now = deps.now();
      const { confirmed: _confirmed, source: _source, ...goal } = draft.goal;
      const chapters = outlined(before.materials).flatMap((m) => m.outline?.chapters ?? []);
      const totalWeeks = roadmapWeekCount(goal.deadline, { now, tz });
      if (!totalWeeks.ok) return c.json({ error: totalWeeks.code }, 422);
      if (!(await mayCallAi(deps, userId))) return c.json({ error: "AI_LIMIT" }, 429);
      let result: StructuredResult<Roadmap>;
      try {
        result = await deps.planRoadmap({
          goal,
          playbook: {
            name: playbook.name[locale],
            effortModel: playbook.effortModel,
            taskTypes: playbook.taskTypes.map((t) => t.description),
          },
          chapters,
          totalWeeks: totalWeeks.value,
          today: localDate(now, tz),
          locale,
        });
      } catch (error) {
        return c.json(outsideFailure(error), 503);
      }
      const weeks = layoutRoadmap(result.value.phases, totalWeeks.value);
      if (!weeks.ok) return c.json({ error: weeks.code }, 422);
      // The AI took seconds: the goal, the playbook or the materials may have changed meanwhile.
      const ids = (s: Sources) => outlined(s.materials).map((m) => m.id);
      const changed = async () => {
        const [current, after] = await Promise.all([deps.onboarding.getDraft(userId), load(c)]);
        return (
          current?.id !== draft.id ||
          JSON.stringify(current.goal) !== JSON.stringify(draft.goal) ||
          JSON.stringify(ids(after)) !== JSON.stringify(ids(before))
        );
      };
      if (await changed()) return c.json({ error: "DRAFT_CHANGED" }, 409);
      const saved = await deps.sources.saveRoadmap(
        userId,
        draft.id,
        weeks.value.map((phase, weekIndex) => ({
          weekIndex,
          title: phase.title,
          items: phase.objectives,
          chapterIds: phase.chapterIds,
        })),
        { model: result.model, promptVersion: result.promptVersion },
      );
      if (!saved) return c.json({ error: "DRAFT_CHANGED" }, 409);
      // A change that landed between the check and the save cleared nothing, so undo the save.
      if (await changed()) {
        await deps.sources.clearRoadmap(userId, draft.id);
        return c.json({ error: "DRAFT_CHANGED" }, 409);
      }
      return view(c);
    });
}
