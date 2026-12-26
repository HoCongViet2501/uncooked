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

const MAX_TITLE = 120;
const fileTitle = (name: string) => name.replace(/\.pdf$/i, "").slice(0, MAX_TITLE);

/** Title after choosing a file: follows the file name unless the user typed their own. */
export function titleForFile(title: string, previous: string | null, next: string): string {
  const untouched = title === "" || (previous !== null && title === fileTitle(previous));
  return untouched ? fileTitle(next) : title;
}

/** The page of each step in order (ONB-04). Blocking gets its own page in M7b. */
const PAGES = [
  ["goal", "/onboarding/goal"],
  ["sources", "/onboarding/sources"],
  ["placement", "/onboarding/placement"],
  ["schedule", "/onboarding/schedule"],
  ["blocking", "/onboarding/schedule"],
] as const;
type StepPage = (typeof PAGES)[number][1];

/** Where a draft continues. */
export function stepPath(step: string): StepPage {
  return PAGES.find(([name]) => name === step)?.[1] ?? "/onboarding/sources";
}

/** Pages of finished steps stay open, to look at a result or to change it. */
export function pageOpen(step: string, page: string): boolean {
  const paths: string[] = PAGES.map(([, path]) => path);
  return paths.includes(page) && paths.indexOf(page) <= paths.indexOf(stepPath(step));
}
