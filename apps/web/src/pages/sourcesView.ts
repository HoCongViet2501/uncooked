import type { SourcesView } from "../lib/api";

type Week = SourcesView["roadmap"][number];
export type WeekGroup = { title: string; items: string[]; from: number; to: number };

/** Neighbouring weeks of one phase shown as a range, numbered from 1. */
export function groupWeeks(weeks: Week[]): WeekGroup[] {
  const groups: WeekGroup[] = [];
  for (const week of weeks) {
    const last = groups.at(-1);
    const number = week.weekIndex + 1;
    if (last?.title === week.title && last.items.join("\n") === week.items.join("\n"))
      last.to = number;
    else groups.push({ title: week.title, items: week.items, from: number, to: number });
  }
  return groups;
}

/** Domains typed as a comma-separated list; pasted addresses are cut down to the host. */
export function splitDomains(text: string): string[] {
  const hosts = text
    .split(/[\s,]+/)
    .map((s) =>
      s
        .toLowerCase()
        .replace(/^https?:\/\//, "")
        .replace(/[:/?#].*$/, "")
        .replace(/\.$/, ""),
    )
    .filter((s) => s !== "");
  return [...new Set(hosts)];
}

/** Where a draft continues (ONB-04). Placement gets its own page in M6c. */
export function stepPath(step: string): "/onboarding/goal" | "/onboarding/sources" {
  return step === "goal" ? "/onboarding/goal" : "/onboarding/sources";
}
