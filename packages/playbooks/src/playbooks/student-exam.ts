import { definePlaybook } from "../define";

export const studentExam = definePlaybook({
  slug: "student-exam",
  version: 1,
  role: "student",
  name: { vi: "Ôn thi", en: "Exam preparation" },
  goalTemplates: [
    {
      label: { vi: "Ôn thi", en: "Exam prep" },
      metric: { vi: "số chương đã ôn xong", en: "chapters fully reviewed" },
      example: {
        vi: "8/10 chương trước kỳ thi 20/01",
        en: "8 of 10 chapters before the 20 January exam",
      },
    },
  ],
  connections: [],
  acceptsMaterials: true,
  placement: { kind: "quiz", minutes: 15 },
  taskTypes: [
    {
      id: "exam_practice",
      description:
        "Solve the given exercises on paper (chapter and pages from the user's material), photograph the work with the handwritten session code, then a short quiz.",
      source: "user_materials",
      verify: [
        { type: "ai_image", rubricId: "handwritten_solution" },
        { type: "quiz", questions: 3, minCorrect: 2 },
      ],
      timeboxMin: [25, 60],
      allowedDomains: [],
    },
    {
      id: "exam_explain",
      description:
        "Explain one concept from the user's material in their own words with an example, then a short quiz.",
      source: "user_materials",
      verify: [
        { type: "ai_text", rubricId: "concept_explanation", minWords: 150 },
        { type: "quiz", questions: 3, minCorrect: 2 },
      ],
      timeboxMin: [20, 45],
      allowedDomains: [],
    },
    {
      id: "exam_recall",
      description: "A quick recall quiz on material studied earlier.",
      source: "user_materials",
      verify: [{ type: "quiz", questions: 5, minCorrect: 4 }],
      timeboxMin: [10, 20],
      allowedDomains: [],
    },
  ],
  rubrics: [
    {
      id: "handwritten_solution",
      criteria: [
        { name: "correct_answer", weight: 40, passHint: "The final answers are correct." },
        {
          name: "valid_steps",
          weight: 40,
          passHint: "Every step follows from the previous one and none is skipped.",
        },
        {
          name: "legible",
          weight: 20,
          passHint:
            "The work is readable. (The session code is checked separately before grading.)",
        },
      ],
      passScore: 70,
    },
    {
      id: "concept_explanation",
      criteria: [
        { name: "accuracy", weight: 50, passHint: "The explanation is factually correct." },
        {
          name: "own_words",
          weight: 30,
          passHint: "It is in the learner's own words and includes a concrete example.",
        },
        { name: "structure", weight: 20, passHint: "It is clear and logically ordered." },
      ],
      passScore: 70,
    },
  ],
  effortModel:
    "Estimate per chapter from the outline: about 2 practice tasks, 1 explanation and 1 recall quiz, roughly 2.5 hours per chapter of average length.",
  defaults: { tasksPerHour: 1 },
});
