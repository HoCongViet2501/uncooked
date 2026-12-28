// Only for the end-to-end run (e2e/): the real Worker, but every outside service is the stand-in of
// the tests. Nothing here is part of what gets deployed.
import { z } from "zod";
import worker from "../src/index";

const Bindings = z.looseObject({ SUPABASE_URL: z.url(), OUTSIDE_ORIGIN: z.url() });
const real = globalThis.fetch;

/** https://leetcode.com/graphql becomes <outside>/leetcode.com/graphql. */
function redirect(bindings: unknown): void {
  const { SUPABASE_URL, OUTSIDE_ORIGIN } = Bindings.parse(bindings);
  const own = new URL(SUPABASE_URL).origin;
  globalThis.fetch = (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin === own) return real(request);
    return real(
      new Request(`${OUTSIDE_ORIGIN}/${url.hostname}${url.pathname}${url.search}`, request),
    );
  };
}

export default {
  scheduled(controller: ScheduledController, bindings: unknown): Promise<void> {
    redirect(bindings);
    return worker.scheduled(controller, bindings);
  },
  fetch(request: Request, bindings: unknown, ctx: ExecutionContext) {
    redirect(bindings);
    return worker.fetch(request, bindings, ctx);
  },
};
