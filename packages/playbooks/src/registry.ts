import { devAiOss } from "./playbooks/dev-ai-oss";
import { devLeetcode } from "./playbooks/dev-leetcode";
import { studentExam } from "./playbooks/student-exam";
import type { Playbook } from "./schema";

export { definePlaybook } from "./define";

/** Every playbook version still readable by a contract. Old versions are never removed. */
export const PLAYBOOKS: readonly Playbook[] = [devLeetcode, devAiOss, studentExam];

export function getPlaybook(slug: string, version: number): Playbook | undefined {
  return PLAYBOOKS.find((p) => p.slug === slug && p.version === version);
}

export function latestPlaybook(slug: string): Playbook | undefined {
  return PLAYBOOKS.filter((p) => p.slug === slug).reduce<Playbook | undefined>(
    (best, p) => (best === undefined || p.version > best.version ? p : best),
    undefined,
  );
}
