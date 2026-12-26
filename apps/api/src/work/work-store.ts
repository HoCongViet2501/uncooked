import { GRADING } from "@repo/config";
import type { ConnectionProvider, Instant } from "@repo/core";
import { VerifyMethod } from "@repo/playbooks";
import { z } from "zod";
import { instant } from "../jobs/contract-state";
import type { ServiceClient } from "../store";
import {
  type LoadedWork,
  parseWork,
  type Results,
  type StoredQuiz,
  type SubmissionItem,
  type WorkPatch,
} from "./state";

export type NewQuiz = {
  items: StoredQuiz["items"];
  answers: number[];
  model: string;
  promptVersion: string;
};
export type DueGrading = {
  userId: string;
  taskId: string;
  attemptNo: number;
  kind: "submission" | "appeal";
};

/** Data of starting, handing in and grading. Every query names the user (service role skips RLS). */
export type WorkStore = {
  /** Null without an active contract or an open day. */
  loadWork(userId: string): Promise<LoadedWork | null>;
  /** False if the contract changed since it was loaded. */
  saveWork(contractId: string, revision: number, patch: WorkPatch): Promise<boolean>;
  loadSubmission(userId: string, taskId: string, attemptNo: number): Promise<SubmissionItem | null>;
  /** False if it is decided, not due, or another run has it. */
  claimSubmission(id: string, now: Instant, until: Instant): Promise<boolean>;
  releaseSubmission(id: string, results: Results, next: Instant): Promise<void>;
  /** False if the appeal is resolved, not due, or another run has it. */
  claimAppeal(submissionId: string, now: Instant, until: Instant): Promise<boolean>;
  retryAppeal(submissionId: string, at: Instant): Promise<void>;
  hasQuiz(userId: string, taskId: string, version: number): Promise<boolean>;
  /** Questions of every earlier set of a task. */
  askedQuestions(userId: string, taskId: string): Promise<string[]>;
  /** Keeps the set that is there if another run was faster. */
  addQuiz(userId: string, taskId: string, version: number, quiz: NewQuiz): Promise<void>;
  /** False if another tab wrote first. */
  saveQuiz(
    id: string,
    revision: number,
    run: Pick<StoredQuiz, "responses" | "questionStartedAt" | "score" | "passed">,
  ): Promise<boolean>;
  /** A verified connection. */
  connection(
    userId: string,
    provider: ConnectionProvider,
  ): Promise<{ username: string; repo: string | null } | null>;
  createUpload(path: string): Promise<{ token: string }>;
  /** Null if nothing was uploaded there. */
  readImage(path: string): Promise<Uint8Array | null>;
  dueGrading(now: Instant, fresh: Instant): Promise<DueGrading[]>;
};

const BUCKET = "submissions";
const ResultsSchema: z.ZodType<Results> = z.record(
  z.string(),
  z.object({
    result: z.enum(["pass", "fail", "skipped"]),
    score: z.number().optional(),
    feedback: z.string().optional(),
    model: z.string().optional(),
    promptVersion: z.string().optional(),
    reason: z.enum(["SESSION_CODE"]).optional(),
  }),
);
const Submission = z.object({
  id: z.string(),
  submitted_at: instant,
  verdict: z.enum(["pass", "fail"]).nullable(),
  payload: z
    .object({
      text: z.string().optional(),
      pastedChars: z.number().optional(),
      sessionCode: z.string().optional(),
      commits: z.array(z.string()).optional(),
      addedLines: z.number().optional(),
      diff: z.string().optional(),
    })
    .nullable(),
  storage_path: z.string().nullable(),
  verify: z.array(VerifyMethod),
  results: ResultsSchema,
});
const Quiz = z.object({
  id: z.string(),
  revision: z.number(),
  items: z.array(z.object({ question: z.string(), options: z.array(z.string()) })),
  answers: z.array(z.number()),
  responses: z.array(z.number().nullable()),
  question_started_at: instant.nullable(),
  score: z.number().nullable(),
  passed: z.boolean().nullable(),
  created_at: instant,
});

export function supabaseWorkStore(db: ServiceClient): WorkStore {
  return {
    async loadWork(userId) {
      const { data, error } = await db.rpc("load_work", { p_user_id: userId });
      if (error) throw error;
      return data === null ? null : parseWork(data);
    },
    async saveWork(contractId, revision, patch) {
      const { data, error } = await db.rpc("save_work", {
        p_contract_id: contractId,
        p_revision: revision,
        p_patch: patch,
      });
      if (error) throw error;
      return data;
    },
    async loadSubmission(userId, taskId, attemptNo) {
      const [submission, quiz] = await Promise.all([
        db
          .from("submissions")
          .select("id, submitted_at, verdict, payload, storage_path, verify, results")
          .eq("user_id", userId)
          .eq("task_id", taskId)
          .eq("attempt_no", attemptNo)
          .maybeSingle(),
        db
          .from("quizzes")
          .select(
            "id, revision, items, answers, responses, question_started_at, score, passed, created_at",
          )
          .eq("user_id", userId)
          .eq("task_id", taskId)
          .eq("version", attemptNo)
          .maybeSingle(),
      ]);
      if (submission.error) throw submission.error;
      if (quiz.error) throw quiz.error;
      if (submission.data === null) return null;
      const s = Submission.parse(submission.data);
      const q = quiz.data === null ? null : Quiz.parse(quiz.data);
      return {
        id: s.id,
        taskId,
        attemptNo,
        submittedAt: s.submitted_at,
        verdict: s.verdict,
        payload: s.payload ?? {},
        storagePath: s.storage_path,
        verify: s.verify,
        results: s.results,
        quiz:
          q === null
            ? null
            : {
                id: q.id,
                revision: q.revision,
                items: q.items,
                answers: q.answers,
                responses: q.responses,
                questionStartedAt: q.question_started_at,
                score: q.score,
                passed: q.passed,
                createdAt: q.created_at,
              },
      };
    },
    async claimSubmission(id, now, until) {
      const { data, error } = await db
        .from("submissions")
        .update({ grade_after: until })
        .eq("id", id)
        .is("verdict", null)
        .lte("grade_after", now)
        .select("id");
      if (error) throw error;
      return data.length > 0;
    },
    async releaseSubmission(id, results, next) {
      const { error } = await db
        .from("submissions")
        .update({ results, grade_after: next })
        .eq("id", id)
        .is("verdict", null);
      if (error) throw error;
    },
    async claimAppeal(submissionId, now, until) {
      const { data, error } = await db
        .from("appeals")
        .update({ retry_after: until })
        .eq("submission_id", submissionId)
        .is("result", null)
        .lte("retry_after", now)
        .select("id");
      if (error) throw error;
      return data.length > 0;
    },
    async retryAppeal(submissionId, at) {
      const { error } = await db
        .from("appeals")
        .update({ retry_after: at })
        .eq("submission_id", submissionId)
        .is("result", null);
      if (error) throw error;
    },
    async hasQuiz(userId, taskId, version) {
      const { count, error } = await db
        .from("quizzes")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("task_id", taskId)
        .eq("version", version);
      if (error) throw error;
      return (count ?? 0) > 0;
    },
    async askedQuestions(userId, taskId) {
      const { data, error } = await db
        .from("quizzes")
        .select("items")
        .eq("user_id", userId)
        .eq("task_id", taskId);
      if (error) throw error;
      return data.flatMap((q) => Quiz.shape.items.parse(q.items).map((i) => i.question));
    },
    async addQuiz(userId, taskId, version, { items, answers, model, promptVersion }) {
      const { error } = await db.from("quizzes").upsert(
        {
          user_id: userId,
          task_id: taskId,
          version,
          items,
          answers,
          model,
          prompt_version: promptVersion,
        },
        { onConflict: "task_id,version", ignoreDuplicates: true },
      );
      if (error) throw error;
    },
    async saveQuiz(id, revision, { responses, questionStartedAt, score, passed }) {
      const { data, error } = await db
        .from("quizzes")
        .update({
          responses,
          question_started_at: questionStartedAt,
          score,
          passed,
          revision: revision + 1,
        })
        .eq("id", id)
        .eq("revision", revision)
        .select("id");
      if (error) throw error;
      return data.length > 0;
    },
    async connection(userId, provider) {
      const { data, error } = await db
        .from("connections")
        .select("external_username, repo")
        .eq("user_id", userId)
        .eq("provider", provider)
        .not("verified_at", "is", null)
        .maybeSingle();
      if (error) throw error;
      return data === null ? null : { username: data.external_username, repo: data.repo };
    },
    async createUpload(path) {
      const { data, error } = await db.storage.from(BUCKET).createSignedUploadUrl(path);
      if (error) throw error;
      return { token: data.token };
    },
    async readImage(path) {
      const { data, error } = await db.storage.from(BUCKET).download(path);
      if (error) {
        // Storage answers 400 or 404 for a missing object; anything else is a real failure.
        const status = "status" in error ? Number(error.status) : 0;
        if (status === 400 || status === 404) return null;
        throw error;
      }
      return new Uint8Array(await data.arrayBuffer());
    },
    async dueGrading(now, fresh) {
      const { data, error } = await db.rpc("due_grading", {
        p_now: now,
        p_fresh: fresh,
        p_limit: GRADING.SWEEP_BATCH,
      });
      if (error) throw error;
      return data.flatMap(({ user_id, task_id, attempt_no, kind }) =>
        kind === "submission" || kind === "appeal"
          ? [{ userId: user_id, taskId: task_id, attemptNo: attempt_no, kind }]
          : [],
      );
    },
  };
}
