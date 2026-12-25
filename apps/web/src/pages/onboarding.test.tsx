import { PLAYBOOKS } from "@repo/playbooks";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n/I18nProvider";
import { GoalForm } from "./GoalForm";
import { nextGoalRequest } from "./goalFlow";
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

  it("the goal form shows the template examples and the AI's questions with answer fields", () => {
    const html = render(
      <GoalForm
        examples={["70% medium trước 15/03"]}
        questions={["Ngôn ngữ nào?", "Đã giải bao nhiêu bài?"]}
        error={null}
        accepted={null}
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
      <GoalForm
        examples={[]}
        questions={[]}
        error="DEADLINE_TOO_SOON"
        accepted={null}
        onSubmit={sent}
      />,
      "en",
    );
    expect(soon).toContain("at least 7 days");
    const limit = render(
      <GoalForm
        examples={[]}
        questions={[]}
        error="CLARIFY_LIMIT"
        accepted={null}
        onSubmit={sent}
      />,
      "en",
    );
    expect(limit).toContain("3 rounds");
    const down = render(
      <GoalForm
        examples={[]}
        questions={[]}
        error="AI_UNAVAILABLE"
        accepted={null}
        onSubmit={sent}
      />,
    );
    expect(down).toContain("thử lại");
  });

  it("an accepted goal is shown back with its deadline", () => {
    const html = render(
      <GoalForm
        examples={[]}
        questions={[]}
        error={null}
        accepted={{
          statement: "Sẵn sàng phỏng vấn",
          metric: "m",
          target: "70%",
          deadline: "2027-03-15",
          assumptions: [],
        }}
        onSubmit={sent}
      />,
    );
    expect(html).toContain("Sẵn sàng phỏng vấn");
    expect(html).toContain("2027-03-15");
  });

  it("plan §20: the goal page says the text goes to a free-tier AI provider", () => {
    const html = render(
      <GoalForm examples={[]} questions={[]} error={null} accepted={null} onSubmit={sent} />,
    );
    expect(html).toContain("free tier");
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
