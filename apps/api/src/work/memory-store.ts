import type { LoadedWork, SubmissionItem, WorkPatch } from "./state";
import { parseWork } from "./state";
import type { NewQuiz, WorkStore } from "./work-store";

type Row = Record<string, unknown> & { id: string };
type Submission = SubmissionItem & { gradeAfter: string | null };
type Quiz = NonNullable<SubmissionItem["quiz"]> & { taskId: string; version: number };

/**
 * A WorkStore for tests that behaves like save_work: only the listed rows change, and only if the
 * revision is still the loaded one. The JSON is what load_work returns.
 */
export function memoryWorkStore(
  json: { contract: { userId: string; [key: string]: unknown }; tasks: Row[] },
  clock: () => string,
) {
  const db = {
    revision: 0,
    tasks: json.tasks,
    sessions: [] as Row[],
    appeals: [] as Row[],
    ledger: [] as WorkPatch["ledger"],
    submissions: [] as Submission[],
    quizzes: [] as Quiz[],
    appealRetry: new Map<string, string>(),
    images: new Map<string, Uint8Array>(),
    connections: new Map<string, { username: string; repo: string | null }>(),
    saves: 0,
    /** Runs before a save, to let another writer in between. */
    beforeSave: null as (() => void) | null,
  };
  let ids = 0;
  const newId = () => `90000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`;
  const find = (taskId: string, attemptNo: number) =>
    db.submissions.find((s) => s.taskId === taskId && s.attemptNo === attemptNo);

  function save(patch: WorkPatch) {
    for (const t of patch.tasks) Object.assign(db.tasks.find((x) => x.id === t.id) ?? {}, t);
    for (const t of patch.newTasks)
      db.tasks.push({
        ...t,
        id: newId(),
        status: "scheduled",
        cancelReason: null,
        attempts: 0,
        passedAt: null,
        quizVersion: 0,
        startedAt: null,
        sessionCode: null,
        submissions: [],
      });
    for (const s of patch.sessions) {
      const known = db.sessions.find((x) => x.id === s.id);
      if (known) Object.assign(known, s);
      else db.sessions.push({ ...s, id: newId() });
    }
    for (const { taskId, work, grade: _grade, ...s } of patch.submissions) {
      const task = db.tasks.find((t) => t.id === taskId);
      const listed = (task?.submissions ?? []) as { attemptNo: number }[];
      const row = listed.find((x) => x.attemptNo === s.attemptNo);
      if (row) Object.assign(row, s);
      else listed.push({ ...s });
      const stored = find(taskId, s.attemptNo);
      if (stored) Object.assign(stored, { verdict: s.verdict, gradeAfter: null });
      else if (work)
        db.submissions.push({
          ...work,
          id: newId(),
          taskId,
          attemptNo: s.attemptNo,
          submittedAt: s.submittedAt,
          verdict: null,
          quiz: null,
          gradeAfter: s.submittedAt,
        });
    }
    db.ledger.push(...patch.ledger);
    for (const a of patch.appeals) {
      const known = db.appeals.find((x) => x.id === a.id);
      if (known) Object.assign(known, a);
      else {
        db.appeals.push({ ...a, id: newId() });
        db.appealRetry.set(find(a.taskId, a.attemptNo)?.id ?? "", a.requestedAt);
      }
    }
    db.revision += 1;
    db.saves += 1;
  }

  const store: WorkStore = {
    async loadWork(userId): Promise<LoadedWork | null> {
      const { revision, tasks, sessions, appeals } = db;
      const work = structuredClone({ ...json.contract, revision, tasks, sessions, appeals });
      const parsed = parseWork(work);
      return parsed.userId === userId ? parsed : null;
    },
    async saveWork(_contractId, revision, patch) {
      const other = db.beforeSave;
      db.beforeSave = null;
      other?.();
      if (revision !== db.revision) return false;
      save(structuredClone(patch));
      return true;
    },
    async loadSubmission(_userId, taskId, attemptNo) {
      const s = find(taskId, attemptNo);
      if (s === undefined) return null;
      const quiz = db.quizzes.find((q) => q.taskId === taskId && q.version === attemptNo) ?? null;
      return structuredClone({ ...s, quiz });
    },
    async claimSubmission(id, now, until) {
      const s = db.submissions.find((x) => x.id === id);
      if (!s || s.verdict !== null || s.gradeAfter === null || s.gradeAfter > now) return false;
      s.gradeAfter = until;
      return true;
    },
    async releaseSubmission(id, results, next) {
      const s = db.submissions.find((x) => x.id === id);
      if (s && s.verdict === null) Object.assign(s, { results, gradeAfter: next });
    },
    async claimAppeal(submissionId, now, until) {
      const at = db.appealRetry.get(submissionId);
      if (at === undefined || at > now) return false;
      db.appealRetry.set(submissionId, until);
      return true;
    },
    async retryAppeal(submissionId, at) {
      db.appealRetry.set(submissionId, at);
    },
    async hasQuiz(_userId, taskId, version) {
      return db.quizzes.some((q) => q.taskId === taskId && q.version === version);
    },
    async askedQuestions(_userId, taskId) {
      return db.quizzes
        .filter((q) => q.taskId === taskId)
        .flatMap((q) => q.items.map((i) => i.question));
    },
    async addQuiz(_userId, taskId, version, { items, answers }: NewQuiz) {
      if (db.quizzes.some((q) => q.taskId === taskId && q.version === version)) return;
      db.quizzes.push({
        id: newId(),
        taskId,
        version,
        revision: 0,
        items,
        answers,
        responses: [],
        questionStartedAt: null,
        score: null,
        passed: null,
        createdAt: clock(),
      });
    },
    async saveQuiz(id, revision, run) {
      const q = db.quizzes.find((x) => x.id === id);
      if (!q || q.revision !== revision) return false;
      Object.assign(q, run, { revision: revision + 1 });
      return true;
    },
    async connection(_userId, provider) {
      return db.connections.get(provider) ?? null;
    },
    async createUpload(path) {
      return { token: `token-${path.length}` };
    },
    async readImage(path) {
      return db.images.get(path) ?? null;
    },
    async dueGrading(now) {
      const submissions = db.submissions
        .filter((s) => s.gradeAfter !== null && s.gradeAfter <= now)
        .map((s) => ({ ...s, kind: "submission" as const }));
      const appeals = db.submissions
        .filter((s) => (db.appealRetry.get(s.id) ?? "9") <= now)
        .filter((s) => db.appeals.some((a) => a.taskId === s.taskId && a.result === null))
        .map((s) => ({ ...s, kind: "appeal" as const }));
      return [...submissions, ...appeals].map(({ taskId, attemptNo, kind }) => ({
        userId: json.contract.userId,
        taskId,
        attemptNo,
        kind,
      }));
    },
  };
  return { db, store };
}
