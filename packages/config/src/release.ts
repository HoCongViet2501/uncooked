/**
 * What a release build needs (M15c). The config files of Vite and WXT import this file by its
 * relative path, so it imports nothing.
 */
type BuildEnv = Record<string, string | undefined>;

const ADDRESSES = {
  web: ["VITE_SUPABASE_URL", "VITE_API_ORIGIN"],
  extension: ["VITE_SUPABASE_URL", "VITE_API_ORIGIN", "VITE_APP_ORIGIN"],
} as const;
/** The same pattern as `z.email()`, with which the web app reads the address when it starts. */
const EMAIL =
  /^(?!\.)(?!.*\.\.)([A-Za-z0-9_'+\-.]*)[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;
/** Names with a dot. No `*`, `;` or `,`, which would mean something in a header. */
const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/** An https address on the internet, written exactly as scheme and host (it goes into headers). */
function isPublicOrigin(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  const host = url.hostname;
  const local = /\.(local|localhost|internal|test)$/.test(host);
  const ip = /^[\d.]+$/.test(host);
  return url.protocol === "https:" && url.origin === value && HOST.test(host) && !local && !ip;
}

/** Supabase has two kinds of keys, old and new; the secret one opens the whole database. */
function isPublicKey(key: string): boolean {
  if (key.startsWith("sb_publishable_")) return true;
  try {
    const part = (key.split(".")[1] ?? "").replaceAll("-", "+").replaceAll("_", "/");
    const claims: unknown = JSON.parse(atob(part));
    return (
      typeof claims === "object" && claims !== null && "role" in claims && claims.role === "anon"
    );
  } catch {
    return false;
  }
}

/** Values that may be missing, but with which the app would not start if they were wrong. */
const OPTIONAL: [name: string, valid: (value: string) => boolean, problem: string][] = [
  ["VITE_EXTENSION_ID", (v) => /^[a-p]{32}$/.test(v), "is not the id of an extension"],
  [
    "VITE_EXTENSION_URL",
    (v) => URL.canParse(v) && new URL(v).protocol === "https:",
    "must be an https address",
  ],
  [
    "VITE_AUTH_PROVIDERS",
    (v) => v.split(",").every((name) => ["", "github", "google"].includes(name.trim())),
    "may contain github and google only",
  ],
];

/** Why this environment cannot be released; empty when it can. Never contains a value. */
export function releaseProblems(kind: keyof typeof ADDRESSES, env: BuildEnv): string[] {
  const problems: string[] = [];
  const check = (name: string, valid: (value: string) => boolean, problem: string) => {
    const value = env[name] ?? "";
    if (value.trim() === "") problems.push(`${name} is missing`);
    else if (!valid(value)) problems.push(`${name} ${problem}`);
  };
  for (const name of ADDRESSES[kind])
    check(name, isPublicOrigin, "must be a public address like https://app.example, nothing after");
  if (kind === "web") {
    check("VITE_SUPABASE_ANON_KEY", isPublicKey, "is not a public key of Supabase");
    check("VITE_CONTACT_EMAIL", (value) => EMAIL.test(value), "must be an email address");
    for (const [name, valid, problem] of OPTIONAL)
      if (env[name] && !valid(env[name])) problems.push(`${name} ${problem}`);
  }
  return problems;
}

/** Stops the build, so that the defaults of a developer never reach a user. */
export function requireRelease(kind: keyof typeof ADDRESSES, env: BuildEnv): void {
  const problems = releaseProblems(kind, env);
  if (problems.length > 0) throw new Error(`Not a release:\n- ${problems.join("\n- ")}`);
}

/** The `_headers` file of the web app, in the format of Cloudflare static assets. */
export function webHeaders(env: BuildEnv): string {
  const policy = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    // blob: is the preview of a photo before it is sent.
    "img-src 'self' data: blob:",
    `connect-src ${env.VITE_API_ORIGIN} ${env.VITE_SUPABASE_URL}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ];
  const headers = {
    "Content-Security-Policy": policy.join("; "),
    "Permissions-Policy": "camera=(), geolocation=(), microphone=(), payment=()",
    "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=31536000",
    "X-Content-Type-Options": "nosniff",
  };
  const lines = Object.entries(headers).map(([name, value]) => `  ${name}: ${value}\n`);
  return `/*\n${lines.join("")}`;
}
