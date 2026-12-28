/**
 * What went wrong, for the logs. supabase-js throws plain objects; of those only the code and the
 * message are safe, `details` may hold row data.
 */
export function reasonOf(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  if (typeof error !== "object" || error === null) return String(error);
  const { code, message } = error as { code?: unknown; message?: unknown };
  return [code, message].filter((part) => typeof part === "string" && part !== "").join(" ");
}
