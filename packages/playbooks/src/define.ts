import { Playbook, type PlaybookInput } from "./schema";

/** Parse a playbook once at import: defaults are filled and a broken playbook fails loudly. */
export function definePlaybook(input: PlaybookInput): Playbook {
  const result = Playbook.safeParse(input);
  if (!result.success) {
    throw new Error(`Invalid playbook ${String(input.slug)}: ${result.error.message}`);
  }
  return result.data;
}
