import type { Playbook } from "./schema";

/** What onboarding step 3 must collect for a playbook (ONB-04; matches core SourceNeeds). */
export function sourceNeeds(playbook: Playbook): {
  connections: Playbook["connections"];
  repo: boolean;
  materials: boolean;
} {
  return {
    connections: [...playbook.connections],
    repo: playbook.taskTypes.some((t) => t.verify.some((v) => v.type === "github_commit")),
    materials: playbook.taskTypes.some((t) => t.source === "user_materials"),
  };
}
