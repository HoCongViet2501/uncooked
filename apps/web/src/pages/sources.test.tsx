import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n/I18nProvider";
import type { SourcesView } from "../lib/api";
import { SourcesPage } from "./SourcesPage";
import { groupWeeks, splitDomains, stepPath, titleForFile } from "./sourcesView";

const noop = async () => {};
const handlers = {
  onLeetcodeStart: noop,
  onLeetcodeVerify: noop,
  onGithubConnect: noop,
  onRepoSave: noop,
  onUpload: noop,
  onOutline: noop,
  onRemove: noop,
  onRoadmap: noop,
};
const base: SourcesView = {
  step: "sources",
  missing: [],
  needs: { connections: [], repo: false, materials: false },
  connections: [],
  materials: [],
  roadmap: [],
};
const render = (view: Partial<SourcesView>, locale: "vi" | "en" = "vi", github = true) =>
  renderToString(
    <I18nProvider initialLocale={locale}>
      <SourcesPage
        view={{ ...base, ...view }}
        githubEnabled={github}
        githubError={null}
        {...handlers}
      />
    </I18nProvider>,
  );
const leetcode = { connections: ["leetcode" as const], repo: false, materials: false };
const github = { connections: ["github" as const], repo: true, materials: false };
const connection = { username: "alice", verified: false, code: null, repo: null };

describe("sources page", () => {
  it("shows only the sources the playbook needs (ONB-04)", () => {
    const html = render({ needs: leetcode, missing: ["leetcode"] });
    expect(html).toContain("Tài khoản LeetCode");
    expect(html).not.toContain("Tài khoản GitHub");
    expect(html).not.toContain("Tài liệu học");
    expect(html).toContain("Còn thiếu: tài khoản LeetCode.");
  });

  it("ONB-06: shows the code to paste until the account is verified", () => {
    const pending = render({
      needs: leetcode,
      connections: [{ ...connection, provider: "leetcode", code: "uncooked-ab12" }],
    });
    expect(pending).toContain("uncooked-ab12");
    expect(pending).toContain("Kiểm tra mã");
    const done = render({
      needs: leetcode,
      connections: [{ ...connection, provider: "leetcode", verified: true }],
    });
    expect(done).toContain("Đã xác minh: alice");
    expect(done).not.toContain("Kiểm tra mã");
  });

  it("links to the placement result from every later step (ONB-04)", () => {
    for (const step of ["schedule", "blocking"])
      expect(render({ step })).toContain("Xem kết quả bài kiểm tra đầu vào");
    expect(render({ step: "sources" })).not.toContain('href="/onboarding/placement"');
  });

  it("asks for the notes repo once GitHub is connected, and says when GitHub is off", () => {
    expect(render({ needs: github })).toContain("Kết nối GitHub");
    expect(render({ needs: github }, "vi", false)).toContain("chưa bật");
    const connected = render({
      needs: github,
      connections: [{ ...connection, provider: "github", verified: true }],
    });
    expect(connected).toContain("Repo ghi chú");
  });

  it("plan §20: the upload form says the file's text goes to a free-tier AI provider", () => {
    const html = render({ needs: { connections: [], repo: false, materials: true } });
    expect(html).toContain("free tier");
    expect(html).toContain("10 MB");
  });

  it("lists materials with their outline or a way to retry and remove", () => {
    const html = render(
      {
        needs: { connections: [], repo: false, materials: true },
        materials: [
          {
            id: "a",
            title: "Calculus",
            domains: [],
            pageCount: 12,
            outline: { chapters: [{ id: "a:1", title: "Limits", topics: [], pages: [1, 4] }] },
          },
          { id: "b", title: "Broken", domains: [], pageCount: null, outline: null },
        ],
      },
      "en",
    );
    expect(html).toContain("1 chapters, 12 pages");
    expect(html).toContain("Limits");
    expect(html).toContain("Not read yet.");
    expect(html).toContain("Read again");
  });

  it("shows the roadmap by week ranges and what comes next", () => {
    const week = (weekIndex: number, title: string) => ({
      weekIndex,
      title,
      items: ["x"],
      chapterIds: [],
    });
    const html = render({
      step: "placement",
      roadmap: [week(0, "Nền"), week(1, "Nền"), week(2, "Ôn")],
    });
    expect(html).toContain("Tuần 1–2");
    expect(html).toContain("Tuần 3");
    expect(html).toContain("bài kiểm tra đầu vào");
  });
});

describe("sources view helpers", () => {
  it("groups neighbouring weeks of the same phase only", () => {
    const week = (weekIndex: number, title: string, items = ["x"]) => ({
      weekIndex,
      title,
      items,
      chapterIds: [],
    });
    const groups = groupWeeks([
      week(0, "A"),
      week(1, "A"),
      week(2, "B"),
      week(3, "A"),
      week(4, "A", ["y"]),
    ]);
    expect(groups.map((g) => [g.title, g.from, g.to])).toEqual([
      ["A", 1, 2],
      ["B", 3, 3],
      ["A", 4, 4],
      ["A", 5, 5],
    ]);
  });

  it("splits typed domains and drops scheme, path and duplicates", () => {
    expect(splitDomains(" https://ToanMath.com/lop-12, khanacademy.org ,, toanmath.com")).toEqual([
      "toanmath.com",
      "khanacademy.org",
    ]);
    expect(splitDomains("https://example.com:8080/x example.org.")).toEqual([
      "example.com",
      "example.org",
    ]);
    expect(splitDomains("")).toEqual([]);
  });

  it("names the material after the chosen file until the user types a title", () => {
    expect(titleForFile("", null, "Algebra.PDF")).toBe("Algebra");
    expect(titleForFile("broken", "broken.pdf", "Algebra.pdf")).toBe("Algebra");
    expect(titleForFile("My notes", "broken.pdf", "Algebra.pdf")).toBe("My notes");
    expect(titleForFile("", null, `${"a".repeat(200)}.pdf`)).toHaveLength(120);
  });

  it("ONB-03, ONB-04: resumes at the page of the current step", () => {
    expect(stepPath("goal")).toBe("/onboarding/goal");
    expect(stepPath("sources")).toBe("/onboarding/sources");
    expect(stepPath("placement")).toBe("/onboarding/placement");
  });
});
