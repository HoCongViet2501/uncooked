import type { Outline } from "@repo/ai";
import type { ConnectionProvider } from "@repo/core";
import { z } from "zod";
import { removeFiles, type ServiceClient } from "./store";

export type Connection = {
  provider: ConnectionProvider;
  username: string;
  verified: boolean;
  /** Waiting to be found in the LeetCode About Me (ONB-06). */
  code: string | null;
  repo: string | null;
};
export type Material = {
  id: string;
  title: string;
  path: string;
  domains: string[];
  pageCount: number | null;
  outline: Outline | null;
};
export type RoadmapWeek = {
  weekIndex: number;
  title: string;
  items: string[];
  chapterIds: string[];
};
export type Provenance = { model: string; promptVersion: string };

/** Data of onboarding step 3. Every query is scoped to the user (service role skips RLS). */
export type SourcesStore = {
  getSources(
    userId: string,
    draftId: string,
  ): Promise<{
    connections: Connection[];
    materials: Material[];
    roadmap: RoadmapWeek[];
    /** Step 4 has a result (ONB-07). */
    placementDone: boolean;
  }>;
  saveConnection(userId: string, connection: Connection, now: string): Promise<void>;
  /** Creates the row and a one-time upload URL for its file. */
  addMaterial(
    userId: string,
    draftId: string,
    input: { title: string; domains: string[] },
  ): Promise<{ id: string; path: string; token: string }>;
  /** Null if the file was never uploaded. */
  readMaterial(path: string): Promise<Uint8Array | null>;
  /** False if the material was deleted meanwhile. */
  saveOutline(
    userId: string,
    materialId: string,
    saved: { outline: Outline; pageCount: number; source: Provenance },
  ): Promise<boolean>;
  removeMaterial(userId: string, material: Material): Promise<void>;
  saveRoadmap(
    userId: string,
    draftId: string,
    weeks: RoadmapWeek[],
    source: Provenance,
  ): Promise<void>;
  clearRoadmap(userId: string, draftId: string): Promise<void>;
};

/** jsonb columns are parsed at the boundary (CLAUDE.md: Zod at every boundary). */
const StoredOutline = z.object({
  chapters: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      topics: z.array(z.string()),
      pages: z.tuple([z.number(), z.number()]).nullable(),
    }),
  ),
});
const StoredObjectives = z.object({
  title: z.string(),
  items: z.array(z.string()),
  chapterIds: z.array(z.string()),
});

export function supabaseSourcesStore(db: ServiceClient): SourcesStore {
  return {
    async getSources(userId, draftId) {
      const [connections, materials, roadmap, placement] = await Promise.all([
        db
          .from("connections")
          .select("provider, external_username, verified_at, verification_code, repo")
          .eq("user_id", userId)
          .order("provider"),
        db
          .from("materials")
          .select("id, title, storage_path, domains, page_count, extracted_outline")
          .eq("user_id", userId)
          .eq("contract_id", draftId)
          .order("created_at"),
        db
          .from("roadmap_weeks")
          .select("week_index, objectives")
          .eq("user_id", userId)
          .eq("contract_id", draftId)
          .order("week_index"),
        db
          .from("assessments")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .eq("contract_id", draftId)
          .eq("kind", "placement")
          .not("result", "is", null),
      ]);
      if (connections.error) throw connections.error;
      if (materials.error) throw materials.error;
      if (roadmap.error) throw roadmap.error;
      if (placement.error) throw placement.error;
      return {
        connections: connections.data.map((c) => ({
          provider: c.provider,
          username: c.external_username,
          verified: c.verified_at !== null,
          code: c.verification_code,
          repo: c.repo,
        })),
        materials: materials.data.map((m) => ({
          id: m.id,
          title: m.title,
          path: m.storage_path,
          domains: m.domains,
          pageCount: m.page_count,
          outline: StoredOutline.safeParse(m.extracted_outline).data ?? null,
        })),
        roadmap: roadmap.data.map((w) => ({
          weekIndex: w.week_index,
          ...StoredObjectives.parse(w.objectives),
        })),
        placementDone: (placement.count ?? 0) > 0,
      };
    },
    async saveConnection(userId, connection, now) {
      const { error } = await db.from("connections").upsert(
        {
          user_id: userId,
          provider: connection.provider,
          external_username: connection.username,
          verified_at: connection.verified ? now : null,
          verification_code: connection.code,
          repo: connection.repo,
        },
        { onConflict: "user_id,provider" },
      );
      if (error) throw error;
    },
    async addMaterial(userId, draftId, input) {
      const id = crypto.randomUUID();
      const path = `${userId}/${draftId}/${id}.pdf`;
      const upload = await db.storage.from("materials").createSignedUploadUrl(path);
      if (upload.error) throw upload.error;
      const { error } = await db.from("materials").insert({
        id,
        user_id: userId,
        contract_id: draftId,
        storage_path: path,
        title: input.title,
        domains: input.domains,
      });
      if (error) throw error;
      return { id, path, token: upload.data.token };
    },
    async readMaterial(path) {
      const { data, error } = await db.storage.from("materials").download(path);
      if (error) {
        // Storage answers 400 or 404 for a missing object; anything else is a real failure.
        const status = "status" in error ? Number(error.status) : 0;
        if (status === 400 || status === 404) return null;
        throw error;
      }
      return new Uint8Array(await data.arrayBuffer());
    },
    async saveOutline(userId, materialId, saved) {
      const { data, error } = await db
        .from("materials")
        .update({
          extracted_outline: saved.outline,
          page_count: saved.pageCount,
          model: saved.source.model,
          prompt_version: saved.source.promptVersion,
        })
        .eq("id", materialId)
        .eq("user_id", userId)
        .select("id");
      if (error) throw error;
      return data.length > 0;
    },
    async removeMaterial(userId, material) {
      const { error } = await db
        .from("materials")
        .delete()
        .eq("id", material.id)
        .eq("user_id", userId);
      if (error) throw error;
      await removeFiles(db, [material.path]);
    },
    async saveRoadmap(userId, draftId, weeks, source) {
      // Upsert, then trim: two rebuilds at once cannot collide or leave the draft without weeks.
      const { error } = await db.from("roadmap_weeks").upsert(
        weeks.map(({ weekIndex, ...objectives }) => ({
          contract_id: draftId,
          user_id: userId,
          week_index: weekIndex,
          objectives,
          model: source.model,
          prompt_version: source.promptVersion,
        })),
        { onConflict: "contract_id,week_index" },
      );
      if (error) throw error;
      const trimmed = await db
        .from("roadmap_weeks")
        .delete()
        .eq("contract_id", draftId)
        .eq("user_id", userId)
        .gte("week_index", weeks.length);
      if (trimmed.error) throw trimmed.error;
    },
    async clearRoadmap(userId, draftId) {
      const { error } = await db
        .from("roadmap_weeks")
        .delete()
        .eq("contract_id", draftId)
        .eq("user_id", userId);
      if (error) throw error;
    },
  };
}

/** GitHub login linked to the auth user, as reported by GitHub to Supabase; null if not linked. */
export function supabaseGithubUsername(
  db: ServiceClient,
): (userId: string) => Promise<string | null> {
  const IdentityData = z.object({ user_name: z.string().min(1) });
  return async (userId) => {
    const { data, error } = await db.auth.admin.getUserById(userId);
    if (error) throw error;
    const identity = data.user.identities?.find((i) => i.provider === "github");
    return IdentityData.safeParse(identity?.identity_data).data?.user_name ?? null;
  };
}
