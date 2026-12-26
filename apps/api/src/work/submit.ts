import { GRADING } from "@repo/config";
import {
  acceptedSince,
  addMillis,
  checkCommits,
  checkText,
  expireAppeals,
  type Instant,
  openSession,
  type Result,
  sessionCode,
  startTask,
  submitTask,
} from "@repo/core";
import { SOLUTION_EXPLANATION, type VerifyMethod } from "@repo/playbooks";
import { ExternalApiError, matchesGlob } from "@repo/verifiers";
import { type Change, change } from "./change";
import { appealContext } from "./context";
import type { WorkDeps } from "./deps";
import { imageType } from "./image";
import { writeQuiz } from "./quiz-writer";
import { findTask, type HandedIn, type LoadedWork, type WorkTask } from "./state";

const ok = <T>(value: T) => ({ ok: true as const, value });
const err = <C extends string>(code: C) => ({ ok: false as const, code });

/** Starts or resumes a task (SESS-01, DEBT-01, DEBT-02, APL-07, VER-11). */
export async function startWork(deps: WorkDeps, userId: string, taskId: string) {
  const begin = (work: LoadedWork, now: Instant) => {
    // An appeal that ran out must not block the task until the cron comes by (APL-07).
    const expired = expireAppeals(work.state, appealContext(work, now), now);
    const started = startTask(expired.state, taskId, now);
    if (!started.ok) return started;
    const { state, events } = started.value;
    const before = findTask(expired.state, taskId)?.status;
    const isNew = state.sessions.some((s) => s.id === undefined);
    const tasks = state.tasks.map((t) => {
      const task = t as WorkTask;
      if (t.id !== taskId || !isNew) return t;
      const photo = task.verify.some((m) => m.type === "ai_image");
      return {
        ...task,
        // A voided session puts the task back to scheduled: what was done before does not count.
        startedAt: (before === "active" ? task.startedAt : null) ?? now,
        sessionCode: photo ? sessionCode(deps.random) : null,
      };
    });
    const next: Change = {
      state: isNew ? { ...state, tasks } : state,
      events: [...expired.events, ...events],
    };
    return ok(next);
  };

  const work = await deps.work.loadWork(userId);
  if (work === null) return err("NO_CONTRACT");
  const allowed = begin(work, deps.now());
  if (!allowed.ok) return allowed;
  const task = findTask(work.state, taskId);
  if (task?.verify.every((m) => m.type === "quiz")) {
    const version = task.attempts + 1;
    const now = deps.now();
    const claimUntil = addMillis(now, GRADING.QUIZ_CLAIM_S * 1000);
    const ready =
      (await deps.work.hasQuiz(userId, taskId, version)) ||
      ((await deps.work.claimTask(userId, taskId, now, claimUntil)) &&
        (await writeQuiz(deps, work, task, version, null)));
    if (!ready) return err("QUIZ_NOT_READY");
  }
  return change(deps, userId, begin);
}

const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const FILE = /^[0-9a-f-]{36}\.(?:jpg|png|webp)$/;
const folder = (userId: string, taskId: string) => `${userId}/${taskId}/`;

/** The task if its session is running; evidence is only taken from inside a session. */
function inSession(work: LoadedWork, taskId: string, now: Instant) {
  const task = findTask(work.state, taskId);
  if (task === null) return err("NOT_FOUND");
  return openSession(work.state, now)?.taskId === taskId ? ok(task) : err("NOT_IN_SESSION");
}

/** A one-time address for the photo of a running session (VER-04). */
export async function prepareUpload(
  deps: WorkDeps,
  userId: string,
  taskId: string,
  type: (typeof GRADING.IMAGE_TYPES)[number],
) {
  const work = await deps.work.loadWork(userId);
  if (work === null) return err("NO_CONTRACT");
  const task = inSession(work, taskId, deps.now());
  if (!task.ok) return task;
  if (!task.value.verify.some((m) => m.type === "ai_image")) return err("NO_IMAGE_NEEDED");
  if ((await deps.work.countImages(folder(userId, taskId))) >= GRADING.UPLOADS_MAX)
    return err("UPLOAD_LIMIT");
  const path = `${folder(userId, taskId)}${crypto.randomUUID()}.${EXTENSIONS[type]}`;
  return ok({ path, ...(await deps.work.createUpload(path)) });
}

export type SubmitInput = { text?: string; pastedChars?: number; imagePath?: string };
type EvidenceError =
  | "NOT_ACCEPTED_YET"
  | "LEETCODE_DOWN"
  | "COMMIT_NOT_FOUND"
  | "GITHUB_DOWN"
  | "TEXT_TOO_SHORT"
  | "TEXT_PASTED"
  | "IMAGE_REQUIRED";
type Found = Partial<Pick<HandedIn, "payload" | "storagePath">> & { method?: VerifyMethod };

const isDown = (error: unknown) => error instanceof ExternalApiError;

async function evidenceFor(
  deps: WorkDeps,
  {
    userId,
    task,
    input,
    now,
  }: { userId: string; task: WorkTask; input: SubmitInput; now: Instant },
  method: VerifyMethod,
): Promise<Result<Found, EvidenceError>> {
  const since = task.startedAt ?? now;
  const written = { text: input.text ?? "", pastedChars: input.pastedChars ?? 0 };
  switch (method.type) {
    case "leetcode_ac": {
      const account = await deps.work.connection(userId, "leetcode");
      try {
        const accepted = account === null ? [] : await deps.recentAccepted(account.username);
        return acceptedSince(accepted, task.candidateId ?? "", since, deps.now())
          ? ok({})
          : err("NOT_ACCEPTED_YET");
      } catch (error) {
        if (!isDown(error)) throw error;
        if (input.text === undefined) return err("LEETCODE_DOWN");
        const text = checkText(written, SOLUTION_EXPLANATION.method);
        return text.ok ? ok({ method: SOLUTION_EXPLANATION.method, payload: written }) : text;
      }
    }
    case "github_commit": {
      const account = await deps.work.connection(userId, "github");
      if (account === null || account.repo === null) return err("COMMIT_NOT_FOUND");
      try {
        const { username: author, repo } = account;
        const { pathGlob } = method;
        const range = { since, until: deps.now(), ...(pathGlob === undefined ? {} : { pathGlob }) };
        const [found, used] = await Promise.all([
          deps.commits({ repo, author, ...range }),
          deps.work.usedCommits(userId, task.id, since),
        ]);
        const commits = found.filter((c) => !used.includes(c.sha));
        const files = commits.flatMap((c) => c.files.filter((f) => matchesGlob(f.path, pathGlob)));
        const lines = checkCommits(
          files.map((f) => f.added),
          method.minChangedLines,
        );
        if (!lines.ok) return lines;
        const diff = files
          .map((f) => `${f.path}\n${f.patch}`)
          .join("\n")
          .slice(0, GRADING.DIFF_CHARS);
        const payload = { commits: commits.map((c) => c.sha), addedLines: lines.value, diff };
        return ok({ payload });
      } catch (error) {
        if (!isDown(error)) throw error;
        return err("GITHUB_DOWN");
      }
    }
    case "ai_text": {
      const text = checkText(written, method);
      return text.ok ? ok({ payload: written }) : text;
    }
    case "ai_image": {
      const path = input.imagePath ?? "";
      const own = folder(userId, task.id);
      if (!path.startsWith(own) || !FILE.test(path.slice(own.length))) return err("IMAGE_REQUIRED");
      const image = await deps.work.readImage(path);
      if (image === null || image.length > GRADING.IMAGE_MAX_BYTES || imageType(image) === null)
        return err("IMAGE_REQUIRED");
      return ok({ storagePath: path, payload: { sessionCode: task.sessionCode ?? "" } });
    }
    default:
      return ok({});
  }
}

/** Missing evidence refuses the submission and costs no attempt (VER-01 to VER-04, VER-10). */
async function collectEvidence(
  deps: WorkDeps,
  userId: string,
  task: WorkTask,
  input: SubmitInput,
  now: Instant,
): Promise<Result<HandedIn, EvidenceError>> {
  const work: HandedIn = {
    kind: task.verify[0]?.type ?? "",
    payload: {},
    storagePath: null,
    verify: [],
    results: {},
  };
  for (const method of task.verify) {
    const found = await evidenceFor(deps, { userId, task, input, now }, method);
    if (!found.ok) return found;
    const used = found.value.method ?? method;
    work.verify.push(used);
    work.payload = { ...work.payload, ...found.value.payload };
    work.storagePath = found.value.storagePath ?? work.storagePath;
    // Checked by looking, so there is nothing left to grade.
    if (used.type === "leetcode_ac" || used.type === "github_commit")
      work.results[used.type] = { result: "pass" };
  }
  return ok(work);
}

/** Hands in from the running session: attempts + 1, grading starts, the session ends. */
export async function submitWork(
  deps: WorkDeps,
  userId: string,
  taskId: string,
  input: SubmitInput,
) {
  const work = await deps.work.loadWork(userId);
  if (work === null) return err("NO_CONTRACT");
  const now = deps.now();
  const task = inSession(work, taskId, now);
  if (!task.ok) return task;
  const outside = task.value.verify.some(
    (m) => m.type === "leetcode_ac" || m.type === "github_commit",
  );
  const wait = addMillis(now, GRADING.EVIDENCE_WAIT_S * 1000);
  if (outside && !(await deps.work.claimTask(userId, taskId, now, wait))) return err("TOO_SOON");
  const evidence = await collectEvidence(deps, userId, task.value, input, now);
  if (!evidence.ok) return evidence;
  return change(deps, userId, (current, at) => {
    // Another session has another code and other evidence.
    const same = findTask(current.state, taskId)?.sessionCode === task.value.sessionCode;
    const submitted = submitTask(current.state, taskId, at);
    if (!submitted.ok) return submitted;
    if (!same) return err("NOT_IN_SESSION");
    return ok({ ...submitted.value, extras: { work: evidence.value } });
  });
}
