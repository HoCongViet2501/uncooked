import type { Engine } from "./engine";
import { InsideMessage, OutsideMessage } from "./schemas";

/** EXT-10: undefined means no answer at all. The manifest already limits who can send. */
export function fromOutside(
  engine: Engine,
  appOrigin: string,
  message: unknown,
  sender: { origin?: string | undefined },
): Promise<unknown> | undefined {
  if (sender.origin !== appOrigin) return undefined;
  const parsed = OutsideMessage.safeParse(message);
  return parsed.success ? engine.outside(parsed.data) : undefined;
}

export function fromInside(
  engine: Engine,
  extensionId: string,
  message: unknown,
  sender: { id?: string | undefined },
): Promise<unknown> | undefined {
  if (sender.id !== extensionId) return undefined;
  const parsed = InsideMessage.safeParse(message);
  return parsed.success ? engine.inside(parsed.data) : undefined;
}
