import { RULES } from "@repo/config";
import type { ReactNode } from "react";
import { buttonVariants } from "../components/ui/button";
import { Meter } from "../components/ui/meter";
import { Notice } from "../components/ui/notice";
import { useI18n } from "../i18n/I18nProvider";
import type { BoardView } from "../lib/api";
import { formatDate } from "../lib/dates";
import { cn } from "../lib/utils";
import { blockedText } from "./codes";

type Item = BoardView["tasks"][number];
type Props = {
  board: BoardView;
  /** A link to the page of a task; the router stays out of this file. */
  taskLink: (taskId: string, className: string, children: ReactNode) => ReactNode;
};

const PRIMARY = buttonVariants({ size: "lg", className: "w-full sm:w-auto" });
const SECONDARY = buttonVariants({ variant: "outline", size: "sm", className: "shrink-0" });

/** What stands in the way of this one task; that debt goes first is said once, above the list. */
function ownBlock({ status, blocked }: Item): string | null {
  const open = status === "scheduled" || status === "active";
  return !open || blocked === "DEBT_FIRST" ? null : blocked;
}

function Row({ item, board, taskLink }: { item: Item } & Props) {
  const { t, locale } = useI18n();
  const block = ownBlock(item);
  const next = item.id === board.next;
  const facts = [
    t("board.minutes", { count: item.timeboxMin }),
    t(item.id === board.inSession ? "task.inSession" : `task.status.${item.status}`),
    ...(item.attempts > 0
      ? [t("board.attempts", { used: item.attempts, max: RULES.ATTEMPTS_PER_TASK })]
      : []),
    ...(item.debtSince !== null && !item.closed
      ? [t("board.debtSince", { date: formatDate(locale, item.debtSince) })]
      : []),
  ];
  return (
    // The task to work on is the large slip.
    <li
      className={cn(
        "slip flex justify-between gap-4 px-5 pt-5 sm:px-6",
        next ? "flex-col items-start gap-5 pb-8 sm:pt-7" : "items-start pb-6",
      )}
    >
      <div className={cn("flex min-w-0 flex-col", next ? "gap-2" : "gap-1")}>
        <p className={cn("break-words", next ? "title-slip" : "font-semibold")}>{item.title}</p>
        <p className="text-muted text-sm">{facts.join(" · ")}</p>
        {block !== null && (
          <p className="text-muted text-sm">
            {t(blockedText(block).key, blockedText(block).params)}
          </p>
        )}
      </div>
      {taskLink(item.id, next ? PRIMARY : SECONDARY, t(next ? "board.next" : "board.view"))}
    </li>
  );
}

function Section({ title, note, items, ...props }: SectionProps & Props) {
  if (items.length === 0) return null;
  return (
    <section>
      <h2 className="title-section">{title}</h2>
      {note !== undefined && <p className="text-muted text-sm">{note}</p>}
      <div className="rail mt-3" />
      <ul className="-mt-1 flex flex-col gap-2 px-2 sm:px-4">
        {items.map((item) => (
          <Row key={item.id} item={item} {...props} />
        ))}
      </ul>
    </section>
  );
}
type SectionProps = { title: string; note?: string | undefined; items: Item[] };

/** Where the day stands: the two counts that decide something are also drawn. */
function Standing({ board }: { board: BoardView }) {
  const { t } = useI18n();
  const { done, quota, debts, threshold, streak, windows } = board;
  return (
    <div className="grid grid-cols-2 gap-x-5 gap-y-4 rounded-lg bg-surface p-5 text-sm lg:grid-cols-1">
      <div className="flex flex-col gap-2">
        {quota > 0 && <Meter value={done} max={quota} tone="ok" />}
        <p className="font-semibold">
          {quota === 0 ? t("board.noQuota") : t("board.done", { done, quota })}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <Meter value={debts} max={threshold} tone="danger" />
        <p className={cn("font-semibold", debts > 0 && "text-danger")}>
          {t("board.debts", { count: debts, threshold })}
        </p>
      </div>
      <div className="col-span-full flex flex-col gap-1 border-line border-t pt-4 text-muted">
        <p>{t("board.streak", streak)}</p>
        {windows.length > 0 && (
          <p>
            {t("board.windows", {
              windows: windows.map((w) => `${w.start}–${w.end}`).join(", "),
            })}
          </p>
        )}
      </div>
    </div>
  );
}

/** Rules-spec §21: the open day. Order, blocks and counts come from core through the API. */
export function BoardPage({ board, taskLink }: Props) {
  const { t, locale } = useI18n();
  const open = board.tasks.filter((i) => !i.closed);
  const props = { board, taskLink };
  const waiting = open.filter((i) => !i.isDebt);
  // BOARD-06: an empty list never stands there without a reason.
  const { phase } = board;
  let notice: string | null = null;
  if (phase === "not_started")
    notice = t("board.notStarted", { date: formatDate(locale, board.date) });
  else if (phase === "ended") notice = t("board.ended");
  else if (phase !== "open") notice = waiting.length === 0 ? t(`board.${phase}`) : null;
  else if (open.length === 0)
    notice = t(board.tasks.length === 0 ? "board.empty" : "board.allDone");
  return (
    <main className="flex flex-col gap-6">
      <h1 className="title-page">{t("board.title", { date: formatDate(locale, board.date) })}</h1>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-8">
        <div className="lg:sticky lg:top-6 lg:order-last">
          <Standing board={board} />
        </div>
        <div className="flex min-w-0 flex-col gap-8">
          {notice !== null && <Notice>{notice}</Notice>}
          <Section
            title={t("board.section.debts")}
            items={open.filter((i) => i.isDebt)}
            {...props}
          />
          <Section
            title={t("board.section.today")}
            note={
              waiting.some((i) => i.blocked === "DEBT_FIRST")
                ? t("task.blocked.DEBT_FIRST")
                : undefined
            }
            items={waiting}
            {...props}
          />
          <Section
            title={t("board.section.closed")}
            items={board.tasks.filter((i) => i.closed)}
            {...props}
          />
        </div>
      </div>
    </main>
  );
}
