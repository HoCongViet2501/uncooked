import { LOCALES } from "@repo/config";
import { z } from "zod";

const Profile = z.object({
  displayName: z.string().nullable(),
  timezone: z.string(),
  ageConfirmed: z.boolean(),
  locale: z.enum(LOCALES),
});
const MeResponse = z.object({ profile: Profile, ready: z.boolean() });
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
      call("/me/profile", MeResponse, { method: "PUT", body: JSON.stringify(body) }),
  };
}
export type ApiClient = ReturnType<typeof createApiClient>;
