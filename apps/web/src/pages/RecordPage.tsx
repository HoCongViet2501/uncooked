import { BOARD, RULES } from "@repo/config";
import type { ReactNode } from "react";
import { Card } from "../components/ui/card";
import { useI18n } from "../i18n/I18nProvider";
import type { RecordView } from "../lib/api";
import { formatDate, formatInstant } from "../lib/dates";

function Part({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-2 text-sm">
      <h2 className="font-semibold text-base">{title}</h2>
      {note !== undefined && <p className="text-neutral-600">{note}</p>}
      {children}
    </Card>
  );
}

const Line = ({ left, right }: { left: ReactNode; right: string }) => (
  <li className="flex items-start justify-between gap-4 py-2">
    <span className="min-w-0 break-words">{left}</span>
    <span className="shrink-0 text-neutral-600 tabular-nums">{right}</span>
  </li>
);

/** BOARD-05: debts and the record that nobody can delete. */
export function RecordPage({ record }: { record: RecordView }) {
  const { t, locale } = useI18n();
  const { tz, streak, threshold, debts, ledger, discipline } = record;
  const at = (instant: string) => formatInstant(locale, instant, tz);
  return (
    <main className="flex flex-col gap-4">
      <h1 className="font-semibold text-xl">{t("record.title")}</h1>
      <Part title={t("record.streak")}>
        <p>{t("record.streakValue", streak)}</p>
      </Part>
      <Part
        title={t("record.debts", { count: debts.length })}
        {...(threshold === null
          ? {}
          : { note: t("record.threshold", { threshold, hours: RULES.BANKRUPTCY_LOCKDOWN_H }) })}
      >
        {debts.length === 0 ? (
          <p>{t("record.noDebts")}</p>
        ) : (
          <ul className="divide-y divide-neutral-200">
            {debts.map((d) => (
              <Line
                key={d.id}
                left={d.title}
                right={d.debtSince === null ? "" : formatDate(locale, d.debtSince)}
              />
            ))}
          </ul>
        )}
      </Part>
      <Part
        title={t("record.ledger")}
        {...(ledger.length < BOARD.RECORD_LIMIT
          ? {}
          : { note: t("record.ledgerLimit", { count: BOARD.RECORD_LIMIT }) })}
      >
        {ledger.length === 0 ? (
          <p>{t("record.noLedger")}</p>
        ) : (
          <ul className="divide-y divide-neutral-200">
            {ledger.map((l, i) => (
              <Line
                // The log only grows at the top, and a line has nothing else that is unique.
                // biome-ignore lint/suspicious/noArrayIndexKey: see above
                key={ledger.length - i}
                left={
                  <>
                    <span className="mr-2 font-medium tabular-nums">
                      {l.delta > 0 ? `+${l.delta}` : `−${-l.delta}`}
                    </span>
                    {t(`record.reason.${l.reason}`)}
                    {l.title === null ? "" : `: ${l.title}`}
                  </>
                }
                right={at(l.at)}
              />
            ))}
          </ul>
        )}
      </Part>
      <Part title={t("record.discipline")} note={t("record.disciplineHint")}>
        {discipline.length === 0 ? (
          <p>{t("record.noDiscipline")}</p>
        ) : (
          <ul className="divide-y divide-neutral-200">
            {discipline.map((d) => (
              <Line key={`${d.kind} ${d.at}`} left={t(`record.kind.${d.kind}`)} right={at(d.at)} />
            ))}
          </ul>
        )}
      </Part>
    </main>
  );
}
