import { definePlaybook } from "../define";

export const devLeetcode = definePlaybook({
  slug: "dev-leetcode",
  version: 1,
  role: "developer",
  name: { vi: "Thuật toán / LeetCode", en: "Algorithms / LeetCode" },
  goalTemplates: [
    {
      label: { vi: "Chuẩn bị phỏng vấn", en: "Interview prep" },
      metric: {
        vi: "tỷ lệ giải bài medium trong 35 phút",
        en: "share of medium problems solved within 35 minutes",
      },
      example: { vi: "70% medium trước 15/03", en: "70% of mediums by 15 March" },
    },
    {
      label: { vi: "Phủ chủ đề", en: "Topic coverage" },
      metric: { vi: "số tag đạt mức thành thạo", en: "tags at a solid level" },
      example: { vi: "12/15 tag trước 30/04", en: "12 of 15 tags by 30 April" },
    },
  ],
  connections: ["leetcode"],
  acceptsMaterials: false,
  placement: { kind: "api_stats", minutes: 10 },
  taskTypes: [
    {
      id: "lc_solve",
      description:
        "Solve one problem from the user's weakest tag at the right difficulty, then a short quiz on the approach and complexity.",
      source: "leetcode_pool",
      verify: [{ type: "leetcode_ac" }, { type: "quiz", questions: 3, minCorrect: 2 }],
      timeboxMin: [20, 45],
      allowedDomains: ["leetcode.com"],
    },
    {
      id: "lc_review",
      description:
        "Solve again a problem from the user's history that is due for review, then a short quiz on the approach.",
      source: "review_queue",
      verify: [{ type: "leetcode_ac" }, { type: "quiz", questions: 2, minCorrect: 2 }],
      timeboxMin: [15, 30],
      allowedDomains: ["leetcode.com"],
    },
  ],
  rubrics: [],
  effortModel:
    "Estimate from the target: an intermediate solver needs about 40 minutes per medium problem and about 25 per easy one, including the quiz. Add one review task for every three new problems.",
  defaults: { tasksPerHour: 1.5 },
});
