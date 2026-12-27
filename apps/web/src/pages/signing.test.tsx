import { commitmentSentence } from "@repo/voice";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n/I18nProvider";
import type { BlockingView, SignView } from "../lib/api";
import { BlockingPage } from "./BlockingPage";
import {
  type BlockingForm,
  blockingInput,
  blockingProblem,
  isBlockingChanged,
  loadBlocking,
  syncBlocking,
} from "./blockingView";
import { SignPage } from "./SignPage";
import { pageOpen, stepPath } from "./sourcesView";

const empty: BlockingView = {
  step: "blocking",
  saved: false,
  blockMode: "blacklist",
  presets: [],
  custom: [],
  whitelist: [],
  blockedStudyDomains: [],
  extension: "ready",
};
const stored: BlockingView = { ...empty, saved: true, presets: ["video"], custom: ["9gag.com"] };

describe("blocklist form", () => {
  const form = (over: Partial<BlockingForm> = {}): BlockingForm => ({
    ...loadBlocking(empty),
    ...over,
  });

  it("ONB-14: turns pasted addresses into sites, without www", () => {
    const input = blockingInput(
      form({ presets: ["video"], custom: "https://www.9gag.com/hot, 9GAG.com\nvoz.vn" }),
    );
    expect(input).toEqual({
      blockMode: "blacklist",
      presets: ["video"],
      custom: ["9gag.com", "voz.vn"],
      whitelist: [],
    });
  });

  it("ONB-14, ENF-19: names the problem while editing (rules from core)", () => {
    expect(blockingProblem(form())).toBe("BLACKLIST_REQUIRED");
    expect(blockingProblem(form({ custom: "facebook" }))).toBe("INVALID_DOMAIN");
    expect(blockingProblem(form({ presets: ["video"] }))).toBeNull();
    const white = form({ presets: ["video"], blockMode: "whitelist" });
    expect(blockingProblem(white)).toBe("WHITELIST_REQUIRED");
    expect(blockingProblem({ ...white, whitelist: "m.youtube.com" })).toBe("DOMAIN_CONFLICT");
    expect(blockingProblem({ ...white, whitelist: "github.com" })).toBeNull();
  });

  it("settles after a save in any order, and hidden whitelist text does not count", () => {
    const edited = form({
      presets: ["video", "social"],
      custom: "b.com a.com",
      whitelist: "c.com",
    });
    expect(isBlockingChanged(edited)).toBe(true);
    const answer = { ...stored, presets: ["social", "video"], custom: ["a.com", "b.com"] };
    const saved = syncBlocking(edited, answer);
    expect(isBlockingChanged(saved)).toBe(false);
    expect(saved.custom).toBe("b.com a.com");
    expect(isBlockingChanged({ ...saved, custom: "a.com" })).toBe(true);
  });

  it("takes over a save from another tab, unless there are edits here", () => {
    const loaded = loadBlocking(stored);
    const other = { ...stored, custom: ["voz.vn"] };
    expect(syncBlocking(loaded, other).custom).toBe("voz.vn");
    const kept = syncBlocking({ ...loaded, custom: "mine.com" }, other);
    expect(kept.custom).toBe("mine.com");
    expect(isBlockingChanged(kept)).toBe(true);
    expect(syncBlocking(kept, other)).toBe(kept);
  });
});

const renderBlocking = (
  view: Partial<BlockingView>,
  locale: "vi" | "en" = "vi",
  extensionUrl?: string,
) =>
  renderToString(
    <I18nProvider initialLocale={locale}>
      <BlockingPage
        view={{ ...stored, ...view }}
        extensionUrl={extensionUrl}
        onSave={async () => {}}
        onCheck={async () => {}}
      />
    </I18nProvider>,
  ).replaceAll("<!-- -->", "");

describe("blocking page", () => {
  it("ONB-14: lists the presets with their sites", () => {
    const html = renderBlocking({});
    expect(html).toContain("Mạng xã hội");
    expect(html).toContain("facebook.com");
    expect(html).toContain("9gag.com");
  });

  it("ONB-15: names study sites that stay closed", () => {
    expect(renderBlocking({})).not.toContain("m.youtube.com");
    const html = renderBlocking({ blockedStudyDomains: ["m.youtube.com"] });
    expect(html).toContain("m.youtube.com");
    expect(html).toContain("danh sách chặn được ưu tiên");
  });

  it("ONB-16: leads on only with a working extension", () => {
    const missing = renderBlocking({ extension: "EXTENSION_REQUIRED" });
    expect(missing).toContain("Chưa thấy extension");
    expect(missing).not.toContain('href="/onboarding/sign"');
    expect(renderBlocking({ extension: "INCOGNITO_REQUIRED" }, "en")).toContain(
      "Allow in Incognito",
    );
    expect(renderBlocking({ step: "sign" })).toContain('href="/onboarding/sign"');
  });

  it("ONB-16: says how to install the extension while it is missing", () => {
    const url = "https://chromewebstore.google.com/detail/x";
    const store = renderBlocking({ extension: "EXTENSION_REQUIRED" }, "en", url);
    expect(store).toContain(`href="${url}"`);
    expect(store).toContain("Allow in Incognito");
    expect(store).not.toContain("Load unpacked");
    const unpacked = renderBlocking({ extension: "EXTENSION_REQUIRED" }, "en");
    expect(unpacked).toContain("Load unpacked");
    expect(unpacked).not.toContain("chromewebstore");
    for (const extension of ["ready", "INCOGNITO_REQUIRED"] as const)
      expect(renderBlocking({ extension }, "en", url)).not.toContain(url);
  });
});

const summary: SignView = {
  goal: {
    statement: "Đạt 8/10 Giải tích",
    metric: "điểm",
    target: "8/10",
    deadline: "2027-01-31",
    assumptions: [],
  },
  level: "beginner",
  phases: ["Giới hạn", "Tích phân"],
  timezone: "Asia/Ho_Chi_Minh",
  firstDay: "2027-01-04",
  windows: [
    { weekday: 1, start: "20:00", end: "22:00" },
    { weekday: 2, start: "20:00", end: "22:00" },
  ],
  protectedBlocks: [{ weekday: 7, start: "23:00", end: "24:00", label: "Ngủ" }],
  tasksPerWeek: 4,
  verdict: "ok_with_warning",
  budgetMin: 60,
  blocklist: { blockMode: "blacklist", presets: ["video"], custom: ["9gag.com"], whitelist: [] },
  blockedStudyDomains: ["m.youtube.com"],
  sentence: commitmentSentence("vi"),
  version: "v",
};

describe("sign page", () => {
  it("ONB-17: shows every term and the sentence to type", () => {
    const html = renderToString(
      <I18nProvider initialLocale="vi">
        <SignPage view={summary} onSign={async () => {}} />
      </I18nProvider>,
    ).replaceAll("<!-- -->", "");
    for (const text of [
      "Đạt 8/10 Giải tích",
      "31/01/2027",
      "04/01/2027",
      "Cơ bản",
      "T2, T3 20:00–22:00",
      "Ngủ",
      "4 task",
      "60 phút",
      "Video",
      "9gag.com",
      "m.youtube.com",
      "Sát giờ",
      "Asia/Ho_Chi_Minh",
      commitmentSentence("vi"),
    ])
      expect(html).toContain(text);
  });
});

describe("resuming at the last steps", () => {
  it("ONB-04: steps 7 and 8 have their own pages", () => {
    expect(stepPath("blocking")).toBe("/onboarding/blocking");
    expect(stepPath("sign")).toBe("/onboarding/sign");
    expect(pageOpen("sign", "/onboarding/schedule")).toBe(true);
    expect(pageOpen("blocking", "/onboarding/sign")).toBe(false);
  });
});
