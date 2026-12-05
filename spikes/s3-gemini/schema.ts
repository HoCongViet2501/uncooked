// Copied verbatim from docs/plan.md §11 "Schema output".
import { z } from "zod";

export const QuizItem = z.object({
  question: z.string(),
  options: z.array(z.string()).length(4),
  answerIndex: z.number().int().min(0).max(3),
});

export const GeneratedTask = z.object({
  candidateId: z.string(),
  taskType: z.string(),
  title: z.string().max(80),
  why: z.string().max(160), // data-based: "tag two-pointers mới giải 3 bài"
  instructions: z.array(z.string()).min(1).max(6),
  timeboxMin: z.number().int().min(5).max(90),
  difficulty: z.enum(["easy", "medium", "hard"]),
  acceptance: z.array(z.string()).min(1).max(4),
  quiz: z.array(QuizItem).max(5).optional(), // empty when the quiz depends on the submission
});

export const DayPlan = z.object({
  date: z.string(),
  tasks: z.array(GeneratedTask).min(1),
});

export type DayPlan = z.infer<typeof DayPlan>;
