/** Read a required environment variable without ever printing its value. */
export function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === "") {
    throw new Error(`Missing env var ${name}. Add it to the repo root .env.`);
  }
  return value;
}
