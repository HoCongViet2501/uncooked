import { RULES } from "@repo/config";
import type { ReactNode } from "react";
import { Card } from "../components/ui/card";
import { useI18n } from "../i18n/I18nProvider";
import type { BoardView } from "../lib/api";
import { formatDate } from "../lib/dates";
import { blockedText } from "./codes";

type Item = BoardView["tasks"][number];
type Props = {
  board: BoardView;
  /** A link to the page of a task; the router stays out of this file. */
  taskLink: (taskId: string, className: string, children: ReactNode) => ReactNode;
};

const PRIMARY =
  "inline-flex h-8 shrink-0 items-center rounded-md bg-neutral-900 px-3 font-medium text-sm text-white";
const SECONDARY =
  "inline-flex h-8 shrink-0 items-center rounded-md border border-neutral-300 px-3 font-medium text-sm";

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
    <li className="flex items-start justify-between gap-4 py-3">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="break-words font-medium">{item.title}</p>
        <p className="text-neutral-600 text-sm">{facts.join(" · ")}</p>
        {block !== null && (
          <p className="text-neutral-600 text-sm">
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
    <Card className="flex flex-col gap-1 py-4">
      <h2 className="font-semibold">{title}</h2>
      {note !== undefined && <p className="text-neutral-600 text-sm">{note}</p>}
      <ul className="divide-y divide-neutral-200">
        {items.map((item) => (
          <Row key={item.id} item={item} {...props} />
        ))}
      </ul>
    </Card>
  );
}
type SectionProps = { title: string; note?: string | undefined; items: Item[] };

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
    <main className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 className="font-semibold text-xl">
          {t("board.title", { date: formatDate(locale, board.date) })}
        </h1>
        <p className="text-neutral-700 text-sm">
          {board.quota === 0
            ? t("board.noQuota")
            : t("board.done", { done: board.done, quota: board.quota })}
          {" · "}
          {t("board.debts", { count: board.debts, threshold: board.threshold })}
          {" · "}
          {t("board.streak", board.streak)}
        </p>
        {board.windows.length > 0 && (
          <p className="text-neutral-700 text-sm">
            {t("board.windows", {
              windows: board.windows.map((w) => `${w.start}–${w.end}`).join(", "),
            })}
          </p>
        )}
      </header>
      {notice !== null && <Card className="text-sm">{notice}</Card>}
      <Section title={t("board.section.debts")} items={open.filter((i) => i.isDebt)} {...props} />
      <Section
        title={t("board.section.today")}
        note={
          waiting.some((i) => i.blocked === "DEBT_FIRST") ? t("task.blocked.DEBT_FIRST") : undefined
        }
        items={waiting}
        {...props}
      />
      <Section
        title={t("board.section.closed")}
        items={board.tasks.filter((i) => i.closed)}
        {...props}
      />
    </main>
  );
}
