import { PLAYBOOKS } from "@repo/playbooks";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n/I18nProvider";
import { GoalForm } from "./GoalForm";
import { GoalReview } from "./GoalReview";
import { assumptionLines, nextGoalRequest } from "./goalFlow";
import { PlaybookPicker } from "./PlaybookPicker";

const render = (node: React.ReactNode, locale: "vi" | "en" = "vi") =>
  renderToString(<I18nProvider initialLocale={locale}>{node}</I18nProvider>);
const noop = async () => {};
const sent = async () => true;

describe("onboarding pages", () => {
  it("the picker lists every playbook by its name in the user's language", () => {
    const vi = render(<PlaybookPicker playbooks={PLAYBOOKS} current={null} onPick={noop} />);
    expect(vi).toContain("Thuật toán / LeetCode");
    expect(vi).toContain("Ôn thi");
    expect(
      render(<PlaybookPicker playbooks={PLAYBOOKS} current={null} onPick={noop} />, "en"),
    ).toContain("Algorithms / LeetCode");
  });

  it("every step says where it stands", () => {
    const pick = <PlaybookPicker playbooks={PLAYBOOKS} current={null} onPick={noop} />;
    const goal = <GoalForm examples={[]} questions={[]} error={null} onSubmit={sent} />;
    expect(render(pick)).toContain("Bước 1/7");
    expect(render(goal, "en")).toContain("Step 2 of 7");
  });

  it("the goal form shows the template examples and the AI's questions with answer fields", () => {
    const html = render(
      <GoalForm
        examples={["70% medium trước 15/03"]}
        questions={["Ngôn ngữ nào?", "Đã giải bao nhiêu bài?"]}
        error={null}
        onSubmit={sent}
      />,
    );
    expect(html).toContain("70% medium trước 15/03");
    expect(html).toContain("Ngôn ngữ nào?");
    expect(html).toContain("Đã giải bao nhiêu bài?");
    expect(html.match(/<textarea/g)?.length).toBe(3);
  });

  it("the goal form explains errors in the user's language", () => {
    const soon = render(
      <GoalForm examples={[]} questions={[]} error="DEADLINE_TOO_SOON" onSubmit={sent} />,
      "en",
    );
    expect(soon).toContain("at least 7 days");
    const limit = render(
      <GoalForm examples={[]} questions={[]} error="CLARIFY_LIMIT" onSubmit={sent} />,
      "en",
    );
    expect(limit).toContain("3 rounds");
    const down = render(
      <GoalForm examples={[]} questions={[]} error="AI_UNAVAILABLE" onSubmit={sent} />,
    );
    expect(down).toContain("thử lại");
    // ONB-18: trying again today does not help.
    const used = render(<GoalForm examples={[]} questions={[]} error="AI_LIMIT" onSubmit={sent} />);
    expect(used).toContain("Mai quay lại");
  });

  it("ONB-03: the proposed goal is shown in editable fields before it is confirmed", () => {
    const goal = {
      statement: "Thi cuối kỳ",
      metric: "điểm",
      target: "8/10 chương",
      deadline: "2027-03-15",
      assumptions: ["a", "b"],
    };
    const review = (over: object = {}) =>
      render(
        <GoalReview
          goal={goal}
          confirmed={false}
          hasRoadmap={false}
          error={null}
          onConfirm={noop}
          onRewrite={() => {}}
          {...over}
        />,
      );
    const html = review();
    expect(html).toContain('value="8/10 chương"');
    expect(html).toContain('value="2027-03-15"');
    expect(html).toContain("Chốt mục tiêu");
    expect(html).not.toContain("Giữ nguyên");
    expect(html).not.toContain("lộ trình và bài kiểm tra đầu vào bị xóa");
    const again = review({ confirmed: true, hasRoadmap: true, error: "GOAL_INCOMPLETE" });
    expect(again).toContain("Giữ nguyên");
    expect(again).toContain("lộ trình và bài kiểm tra đầu vào bị xóa");
    expect(again).toContain("không được để trống");
  });

  it("plan §20: the goal page says the text goes to a free-tier AI provider", () => {
    const html = render(<GoalForm examples={[]} questions={[]} error={null} onSubmit={sent} />);
    expect(html).toContain("free tier");
  });
});

describe("assumption lines", () => {
  it("drops empty lines and reports more or longer lines than the API accepts", () => {
    expect(assumptionLines("a\n\n b \n")).toEqual({ lines: ["a", "b"], ok: true });
    expect(assumptionLines("1\n2\n3\n4\n5\n6").ok).toBe(false);
    expect(assumptionLines("x".repeat(121)).ok).toBe(false);
    expect(assumptionLines("x".repeat(120)).ok).toBe(true);
  });
});

describe("goal flow", () => {
  it("carries earlier answers forward and counts answered rounds (ONB-02)", () => {
    const first = nextGoalRequest({ text: "t", history: [], questions: [], answers: [], round: 0 });
    expect(first).toEqual({ text: "t", answers: [], round: 0 });
    const second = nextGoalRequest({
      text: "t",
      history: [{ question: "Q1", answer: "A1" }],
      questions: ["Q2", "Q3"],
      answers: ["A2"],
      round: 1,
    });
    expect(second).toEqual({
      text: "t",
      answers: [
        { question: "Q1", answer: "A1" },
        { question: "Q2", answer: "A2" },
        { question: "Q3", answer: "" },
      ],
      round: 2,
    });
  });
});
