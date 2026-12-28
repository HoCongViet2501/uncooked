import type { StructuredResult, TaskQuizInput } from "@repo/ai";
import type { Locale } from "@repo/config";
import type { AcceptedSubmission, Commit, CommitQuery } from "@repo/verifiers";
import type { OfferDeps } from "../jobs/plan-day";
import type { ChangeDeps } from "./change";

type Graded = { scores: Record<string, number>; feedback: string };
type GradeInput = {
  task: { title: string; instructions: string[]; acceptance: string[] };
  criteria: { name: string; passHint: string }[];
  locale: Locale;
  /** The model that graded first (APL-08). */
  except?: string;
};
type Question = { question: string; options: string[]; answer: number };

export type WorkDeps = ChangeDeps & {
  /** For the task that replaces a failed one (VER-12). */
  engine: OfferDeps["store"];
  log: OfferDeps["log"];
  /** In [0, 1). */
  random: () => number;
  recentAccepted: (username: string) => Promise<AcceptedSubmission[]>;
  commits: (query: Omit<CommitQuery, "token">) => Promise<Commit[]>;
  gradeText: (input: GradeInput & { text: string }) => Promise<StructuredResult<Graded>>;
  gradeImage: (
    input: GradeInput & { image: { data: Uint8Array; mediaType: string } },
  ) => Promise<StructuredResult<Graded & { codeSeen: string | null }>>;
  writeTaskQuiz: (input: TaskQuizInput) => Promise<StructuredResult<Question[]>>;
};
