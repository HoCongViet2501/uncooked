import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useServices } from "../app/services";
import { useAuth } from "../auth/AuthProvider";
import { useI18n } from "../i18n/I18nProvider";
import { ApiError, type TaskView } from "../lib/api";
import { browserStorage } from "../lib/storage";
import { ErrorScreen } from "../pages/ErrorScreen";
import { clearDraft } from "../pages/task/draft";
import type { HandIn } from "../pages/task/SessionForm";
import { TaskPage } from "../pages/task/TaskPage";

const REFRESH_MS = 60_000;
const WAITING_MS = 5_000;

const waiting = (task: TaskView | undefined) =>
  task?.status === "submitted" || task?.submission?.appeal === "pending";
const closed = ({ status }: TaskView) =>
  status === "passed" || status === "failed" || status === "cancelled";
/** What the server still has to do for this submission; null if nothing, or only the user can. */
function gradingKey(task: TaskView | undefined): string | null {
  const { submission, id } = task ?? {};
  if (!submission) return null;
  const { attemptNo, grading, quiz, appeal } = submission;
  if (appeal === "pending") return `${id} ${attemptNo} appeal`;
  return task?.status === "submitted" && (grading.length > 0 || quiz === "preparing")
    ? `${id} ${attemptNo}`
    : null;
}

function OneTask({ taskId }: { taskId: string }) {
  const { api, supabase, extension } = useServices();
  const { signOut } = useAuth();
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const key = ["task", taskId];
  const query = useQuery({
    queryKey: key,
    queryFn: () => api.getTask(taskId),
    refetchInterval: (q) => (waiting(q.state.data) ? WAITING_MS : REFRESH_MS),
    // The clocks run from when the answer arrived, so never start from an old cached one.
    staleTime: 0,
    gcTime: 0,
    // A refusal (4xx) does not change by asking again.
    retry: (count, error) => !(error instanceof ApiError) && count < 3,
  });
  const task = query.data;

  /** The lock follows the work: a session opens its sites, a passed task may open the rest. */
  const others = () => {
    void extension.sync();
    void queryClient.invalidateQueries({ queryKey: ["board"] });
    void queryClient.invalidateQueries({ queryKey: ["record"] });
  };
  async function update(action: () => Promise<TaskView>): Promise<void> {
    try {
      const next = await action();
      // A refetch still on its way would overwrite this newer answer.
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData(key, next);
    } catch (error) {
      // The server may have moved on: another tab, the end of the session, midnight.
      await queryClient.invalidateQueries({ queryKey: key });
      throw error;
    } finally {
      others();
    }
  }

  // The AI works while this request is open. If the page is closed, the cron of the API does it.
  const toGrade = gradingKey(task);
  useEffect(() => {
    if (toGrade === null) return;
    api
      .gradeTask(taskId)
      .catch(() => undefined)
      .finally(() => {
        void extension.sync();
        for (const queryKey of [["task", taskId], ["board"], ["record"]])
          void queryClient.invalidateQueries({ queryKey });
      });
  }, [toGrade, taskId, api, extension, queryClient]);

  const done = task !== undefined && closed(task);
  useEffect(() => {
    if (done) clearDraft(browserStorage(), taskId);
  }, [done, taskId]);

  /** A photo is sent once, also if handing it in fails and is tried again. */
  const sent = useRef(new WeakMap<Blob, string>());
  async function submit({ photo, ...work }: HandIn): Promise<TaskView> {
    if (photo === undefined) return api.submitTask(taskId, work);
    let imagePath = sent.current.get(photo);
    if (imagePath === undefined) {
      const { path, token } = await api.preparePhoto(taskId, photo.type);
      const { error } = await supabase.storage
        .from("submissions")
        .uploadToSignedUrl(path, token, photo);
      if (error) throw new ApiError(0, "UPLOAD_FAILED");
      sent.current.set(photo, path);
      imagePath = path;
    }
    return api.submitTask(taskId, { ...work, imagePath });
  }

  const boardLink = (className: string, children: React.ReactNode) => (
    <Link to="/app" className={className}>
      {children}
    </Link>
  );
  // Also when it was there a moment ago: the contract may have ended.
  if (query.error instanceof ApiError && query.error.status === 404)
    return (
      <main className="flex flex-col gap-2">
        <p>{t("task.notFound")}</p>
        {boardLink("text-sm underline", t("task.back"))}
      </main>
    );
  if (task === undefined) {
    if (!query.isError) return <p className="text-neutral-500">{t("common.loading")}</p>;
    return (
      <ErrorScreen
        onRetry={async () => {
          await query.refetch();
        }}
        onSignOut={signOut}
      />
    );
  }
  return (
    <TaskPage
      task={task}
      receivedAt={query.dataUpdatedAt}
      onStart={() => update(() => api.startTask(taskId))}
      onSubmit={(work) => update(() => submit(work))}
      onQuiz={(answer) => api.takeQuiz(taskId, answer)}
      onQuizFinished={async () => {
        await queryClient.invalidateQueries({ queryKey: key });
        others();
      }}
      onAppeal={() => update(() => api.appealTask(taskId))}
      boardLink={boardLink}
      taskLink={(id, className, children) => (
        <Link to="/app/tasks/$taskId" params={{ taskId: id }} className={className}>
          {children}
        </Link>
      )}
    />
  );
}

function TaskRoute() {
  const { taskId } = Route.useParams();
  // A new page for a new task: nothing of the old one may stay in its fields.
  return <OneTask key={taskId} taskId={taskId} />;
}

export const Route = createFileRoute("/app/tasks/$taskId")({ component: TaskRoute });
