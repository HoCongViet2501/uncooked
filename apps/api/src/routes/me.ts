import { LOCALES } from "@repo/config";
import { profileReady, validateProfileUpdate } from "@repo/core";
import { Hono } from "hono";
import { z } from "zod";
import type { AuthVariables } from "../auth";
import type { SourcesStore } from "../sources-store";
import type { OnboardingStore, ProfileStore } from "../store";
import { onboardingView } from "./onboarding";

const ProfileBody = z.strictObject({
  displayName: z.string().trim().min(1).max(60).nullable().optional(),
  timezone: z.string().min(1).max(64).optional(),
  ageConfirmed: z.boolean().optional(),
  locale: z.enum(LOCALES).optional(),
});

const STATUS = {
  AGE_NOT_CONFIRMED: 422,
  INVALID_TIMEZONE: 422,
  TZ_CHANGE_REQUIRES_REQUEST: 409,
} as const;

/** Profile routes: parse, call core, write, respond (CLAUDE.md rule 2). */
export function meRoutes(store: ProfileStore, onboarding: OnboardingStore, sources: SourcesStore) {
  return new Hono<{ Variables: AuthVariables }>()
    .get("/", async (c) => {
      const userId = c.get("userId");
      const [profile, hasActiveContract, draft] = await Promise.all([
        store.getProfile(userId),
        store.hasActiveContract(userId),
        onboarding.getDraft(userId),
      ]);
      if (profile === null) return c.json({ error: "PROFILE_NOT_FOUND" }, 404);
      return c.json({
        profile,
        ready: profileReady(profile),
        hasActiveContract,
        onboarding: await onboardingView(sources, userId, draft),
      });
    })
    .put("/profile", async (c) => {
      const raw: unknown = await c.req.json().catch(() => undefined);
      const body = ProfileBody.safeParse(raw);
      if (!body.success) return c.json({ error: "INVALID_BODY" }, 400);
      const userId = c.get("userId");
      const current = await store.getProfile(userId);
      if (current === null) return c.json({ error: "PROFILE_NOT_FOUND" }, 404);
      const patch = Object.fromEntries(
        Object.entries(body.data).filter(([, v]) => v !== undefined),
      );
      const result = validateProfileUpdate(current, patch, {
        hasActiveContract: await store.hasActiveContract(userId),
      });
      if (!result.ok) return c.json({ error: result.code }, STATUS[result.code]);
      await store.saveProfile(userId, result.value);
      return c.json({ profile: result.value, ready: profileReady(result.value) });
    });
}
