import { expect, type Page, test } from "@playwright/test";

const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
const profile = {
  displayName: null,
  timezone: "Asia/Ho_Chi_Minh",
  ageConfirmed: true,
  locale: "en",
};
const goal = {
  statement: "Pass",
  metric: "score",
  target: "8/10",
  deadline: "2027-01-31",
  assumptions: [],
};
const ANSWERS: Record<string, unknown> = {
  "/me": {
    profile,
    ready: true,
    hasActiveContract: false,
    onboarding: {
      contractId: "c1",
      playbookSlug: "student-exam",
      step: "blocking",
      goalConfirmed: true,
      goal,
    },
  },
  "/onboarding/blocking": {
    step: "blocking",
    saved: true,
    blockMode: "blacklist",
    presets: ["video"],
    custom: [],
    whitelist: [],
    blockedStudyDomains: [],
    extension: "EXTENSION_REQUIRED",
  },
};

/** What the browser refused or could not run. */
let problems: string[];

test.beforeEach(async ({ page }) => {
  problems = [];
  page.on("pageerror", (error) => problems.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(message.text());
  });
  // Also reports what a library tries and then does without.
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) =>
      console.error("policy", e.violatedDirective, e.blockedURI),
    );
  });
  await page.route(
    (url) => url.hostname !== "localhost",
    (route) => {
      if (route.request().method() === "OPTIONS")
        return route.fulfill({ status: 204, headers: cors });
      const { origin, pathname } = new URL(route.request().url());
      const json = origin === "https://api.app.example" ? ANSWERS[pathname] : undefined;
      if (json === undefined) return route.abort();
      return route.fulfill({ headers: cors, json });
    },
  );
});

/** Signed in the way supabase-js finds it: a session in the storage of the browser. */
const signIn = (page: Page) =>
  page.evaluate(() => {
    const day = 24 * 60 * 60;
    const session = {
      access_token: "a.b.c",
      refresh_token: "r",
      token_type: "bearer",
      expires_in: day,
      expires_at: Math.floor(Date.now() / 1000) + day,
      user: { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated" },
    };
    localStorage.setItem("sb-abc-auth-token", JSON.stringify(session));
  });

test("pages without an account open by their address, inside the security policy", async ({
  page,
}) => {
  for (const [path, text] of [
    ["/login", "GitHub"],
    ["/privacy", "privacy@app.example"],
    ["/exit", "extension"],
  ] as const) {
    const answer = await page.goto(path);
    expect(answer?.status()).toBe(200);
    expect(answer?.headers()["content-security-policy"]).toContain("script-src 'self';");
    await expect(page.locator("body")).toContainText(text);
  }
  expect(problems).toEqual([]);
});

test("a signed-in page reaches the API, and nothing else can be reached or run", async ({
  page,
}) => {
  await page.goto("/privacy");
  await signIn(page);
  await page.goto("/onboarding/blocking");
  await expect(page.getByText("Load unpacked")).toBeVisible();
  expect(problems).toEqual([]);

  // The policy itself works: a connection to another host is refused before it leaves.
  const reached = await page.evaluate(() =>
    fetch("https://evil.example/").then(
      () => true,
      () => false,
    ),
  );
  expect(reached).toBe(false);
  await expect.poll(() => problems.join("\n")).toContain("policy connect-src https://evil.example");
  const inline = await page.evaluate(() => {
    const script = document.createElement("script");
    script.textContent = "window.ran = true";
    document.head.append(script);
    return "ran" in window;
  });
  expect(inline).toBe(false);
});
