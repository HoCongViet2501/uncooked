import type { LoadedWork, SubmissionItem, WorkPatch } from "./state";
import { parseWork } from "./state";
import type { NewQuiz, WorkStore } from "./work-store";

type Row = Record<string, unknown> & { id: string };
type Submission = SubmissionItem & { gradeAfter: string | null };
type Listed = { verdict: string | null; verdictAt: string | null }[];
const DAY_MS = 24 * 60 * 60_000;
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
    violations: [] as WorkPatch["violations"],
    quizzes: [] as Quiz[],
    appealRetry: new Map<string, string>(),
    workAfter: new Map<string, string>(),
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
    for (const { taskId, work, grade, ...s } of patch.submissions) {
      const task = db.tasks.find((t) => t.id === taskId);
      const listed = (task?.submissions ?? []) as { attemptNo: number }[];
      const row = listed.find((x) => x.attemptNo === s.attemptNo);
      if (row) Object.assign(row, s);
      else listed.push({ ...s });
      const stored = find(taskId, s.attemptNo);
      if (stored)
        Object.assign(stored, {
          verdict: s.verdict,
          gradeAfter: null,
          grade: {
            score: grade?.score ?? stored.grade.score,
            feedback: grade?.feedback ?? stored.grade.feedback,
          },
        });
      else if (work)
        db.submissions.push({
          ...work,
          id: newId(),
          taskId,
          attemptNo: s.attemptNo,
          submittedAt: s.submittedAt,
          verdict: null,
          quiz: null,
          grade: { score: null, feedback: null },
          tries: 0,
          gradeAfter: s.submittedAt,
        });
    }
    db.ledger.push(...patch.ledger);
    db.violations.push(...patch.violations);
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

  /** Like load_work: closed tasks of earlier days are gone, unless they were decided lately. */
  function isLoaded(task: Row): boolean {
    const [day] = (json.contract.days ?? []) as { date: string; startsAt: string }[];
    if (day === undefined || String(task.date) >= day.date) return true;
    if (!["passed", "failed", "cancelled"].includes(String(task.status))) return true;
    const since = Date.parse(day.startsAt) - DAY_MS;
    return (task.submissions as Listed).some(
      (s) => s.verdict === null || Date.parse(s.verdictAt ?? "") >= since,
    );
  }

  const store: WorkStore = {
    async loadWork(userId): Promise<LoadedWork | null> {
      const { revision, sessions, appeals } = db;
      const tasks = db.tasks.filter(isLoaded);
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
    async offTaskOf(_userId, sessionId) {
      return structuredClone(db.violations.filter((v) => v.sessionId === sessionId));
    },
    async loadSubmission(_userId, taskId, attemptNo) {
      const s = find(taskId, attemptNo);
      if (s === undefined) return null;
      const quiz = db.quizzes.find((q) => q.taskId === taskId && q.version === attemptNo) ?? null;
      return structuredClone({ ...s, quiz });
    },
    async claimTask(_userId, taskId, now, until) {
      if ((db.workAfter.get(taskId) ?? "") > now) return false;
      db.workAfter.set(taskId, until);
      return true;
    },
    async claimSubmission(id, now, until, tries) {
      const s = db.submissions.find((x) => x.id === id);
      if (!s || s.verdict !== null || s.gradeAfter === null || s.gradeAfter > now) return false;
      Object.assign(s, { gradeAfter: until, tries });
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
    async usedCommits(_userId, taskId) {
      return db.submissions
        .filter((s) => s.taskId !== taskId)
        .flatMap((s) => s.payload.commits ?? []);
    },
    async countImages(folder) {
      return [...db.images.keys()].filter((path) => path.startsWith(folder)).length;
    },
    async createUpload(path) {
      return { token: `token-${path.length}` };
    },
    async readImage(path) {
      return db.images.get(path) ?? null;
    },
    async dueGrading(now, _fresh, overdue) {
      const submissions = db.submissions
        .filter((s) => s.gradeAfter !== null && s.gradeAfter <= now)
        .map((s) => ({ ...s, kind: "submission" as const }));
      const closing = (s: Submission) => s.tries > 0 && s.submittedAt <= overdue;
      const appeals = db.submissions
        .filter((s) => (db.appealRetry.get(s.id) ?? "9") <= now)
        .filter((s) => db.appeals.some((a) => a.taskId === s.taskId && a.result === null))
        .map((s) => ({ ...s, kind: "appeal" as const }));
      return [...submissions, ...appeals]
        .map((s) => ({
          userId: json.contract.userId,
          taskId: s.taskId,
          attemptNo: s.attemptNo,
          kind: s.kind,
          closing: s.kind === "submission" && closing(s),
        }))
        .sort((a, b) => Number(b.closing) - Number(a.closing));
    },
  };
  return { db, store };
}
