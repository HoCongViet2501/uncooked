import { definePlaybook } from "../define";

export const devAiOss = definePlaybook({
  slug: "dev-ai-oss",
  version: 1,
  role: "developer",
  name: { vi: "Khám phá AI mã nguồn mở", en: "Open-source AI exploration" },
  goalTemplates: [
    {
      label: { vi: "Theo kịp AI mã nguồn mở", en: "Keep up with open-source AI" },
      metric: {
        vi: "số model hoặc repo đã thử và ghi chú",
        en: "models or repos tried and written up",
      },
      example: { vi: "40 ghi chú trước 31/03", en: "40 notes by 31 March" },
    },
  ],
  connections: ["github"],
  acceptsMaterials: false,
  placement: { kind: "quiz", minutes: 10 },
  taskTypes: [
    {
      id: "oss_model_try",
      description:
        "Run a new model from Hugging Face on a small example and commit notes (setup, results, limits) to the learning-log repo, then a short quiz on the model itself.",
      source: "hf_models",
      verify: [
        { type: "github_commit", pathGlob: "notes/**" },
        { type: "quiz", questions: 3, minCorrect: 2 },
      ],
      timeboxMin: [30, 60],
      allowedDomains: ["huggingface.co", "github.com", "colab.research.google.com"],
    },
    {
      id: "oss_repo_read",
      description:
        "Read a trending AI repository and commit notes on its architecture and how to use it to the learning-log repo, then a short quiz on the repository itself.",
      source: "github_repos",
      verify: [
        { type: "github_commit", pathGlob: "notes/**" },
        { type: "quiz", questions: 3, minCorrect: 2 },
      ],
      timeboxMin: [30, 60],
      allowedDomains: ["github.com"],
    },
  ],
  rubrics: [],
  effortModel:
    "Each model try or repo read with notes takes about 45 minutes. Estimate hours as the number of notes in the goal times 0.75.",
  defaults: { tasksPerHour: 1 },
});
