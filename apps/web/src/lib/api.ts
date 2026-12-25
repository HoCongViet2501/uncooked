import { LOCALES } from "@repo/config";
import { z } from "zod";

const Profile = z.object({
  displayName: z.string().nullable(),
  timezone: z.string(),
  ageConfirmed: z.boolean(),
  locale: z.enum(LOCALES),
});
export const AcceptedGoal = z.object({
  statement: z.string(),
  metric: z.string(),
  target: z.string(),
  deadline: z.string(),
  assumptions: z.array(z.string()),
});
export type AcceptedGoal = z.output<typeof AcceptedGoal>;
const Onboarding = z.object({
  contractId: z.string(),
  playbookSlug: z.string(),
  step: z.string(),
  goal: AcceptedGoal.nullable().optional(),
});
const MeResponse = z.object({
  profile: Profile,
  ready: z.boolean(),
  hasActiveContract: z.boolean().optional(),
  onboarding: Onboarding.nullable().optional(),
});
const ProfileResponse = z.object({ profile: Profile, ready: z.boolean() });
const StartResponse = z.object({ onboarding: Onboarding });
const GoalResponse = z.discriminatedUnion("status", [
  z.object({ status: z.literal("questions"), questions: z.array(z.string()) }),
  z.object({ status: z.literal("accepted"), goal: AcceptedGoal }),
]);
export type GoalResponse = z.output<typeof GoalResponse>;
export type MeResponse = z.output<typeof MeResponse>;
export type ProfileBody = Partial<z.output<typeof Profile>>;

const ErrorBody = z.object({ error: z.string() });

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`${status} ${code}`);
  }
}

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** Client for apps/api; every response is parsed with Zod (CLAUDE.md: Zod at every boundary). */
export function createApiClient(
  origin: string,
  getToken: () => Promise<string | null>,
  fetchFn: Fetch = (input, init) => fetch(input, init),
) {
  async function call<T>(path: string, schema: z.ZodType<T>, init: RequestInit = {}): Promise<T> {
    const token = await getToken();
    if (token === null) throw new ApiError(401, "UNAUTHORIZED");
    const res = await fetchFn(`${origin}${path}`, {
      ...init,
      headers: {
        ...init.headers,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    });
    const json: unknown = await res.json().catch(() => null);
    if (!res.ok) {
      const parsed = ErrorBody.safeParse(json);
      throw new ApiError(res.status, parsed.success ? parsed.data.error : "UNKNOWN");
    }
    return schema.parse(json);
  }
  return {
    getMe: () => call("/me", MeResponse),
    saveProfile: (body: ProfileBody) =>
      call("/me/profile", ProfileResponse, { method: "PUT", body: JSON.stringify(body) }),
    startOnboarding: (playbookSlug: string) =>
      call("/onboarding/start", StartResponse, {
        method: "POST",
        body: JSON.stringify({ playbookSlug }),
      }),
    submitGoal: (body: {
      text: string;
      answers: { question: string; answer: string }[];
      round: number;
    }) => call("/onboarding/goal", GoalResponse, { method: "POST", body: JSON.stringify(body) }),
  };
}
export type ApiClient = ReturnType<typeof createApiClient>;
