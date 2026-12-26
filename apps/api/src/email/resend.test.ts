import { EMAIL } from "@repo/config";
import { describe, expect, it } from "vitest";
import { resendMailer } from "./resend";

const MAIL = {
  id: "70000000-0000-4000-8000-000000000001",
  to: "a@b.example",
  subject: "s",
  text: "t",
};
type Call = { url: string; init: RequestInit };

function mailer(answer: () => Response | Promise<Response>) {
  const calls: Call[] = [];
  const send = resendMailer({
    apiKey: "re_secret",
    from: "Chef <chef@x.example>",
    fetch: async (url, init) => {
      calls.push({ url: String(url), init: init ?? {} });
      return answer();
    },
  });
  return { send, calls };
}
const refusal = (status: number, name: string) => () =>
  Response.json({ statusCode: status, name, message: "to a@b.example" }, { status });

describe("Resend", () => {
  it("OUT-10, OUT-11: one request, plain text, with the id of the row as idempotency key", async () => {
    const { send, calls } = mailer(() => Response.json({ id: "x" }));
    expect(await send(MAIL)).toEqual({ outcome: "sent" });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("https://api.resend.com/emails");
    expect(calls[0]?.init).toMatchObject({
      method: "POST",
      headers: {
        Authorization: "Bearer re_secret",
        "Content-Type": "application/json",
        "Idempotency-Key": MAIL.id,
      },
    });
    expect(calls[0]?.init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      from: "Chef <chef@x.example>",
      to: ["a@b.example"],
      subject: "s",
      text: "t",
    });
    expect(EMAIL.TIMEOUT_MS).toBeLessThanOrEqual(10_000);
  });

  it.each([
    [500, "application_error", "later"],
    [503, "service_unavailable", "later"],
    [409, "concurrent_idempotent_requests", "later"],
    [429, "rate_limit_exceeded", "stop"],
    [429, "daily_quota_exceeded", "stop"],
    [429, "monthly_quota_exceeded", "stop"],
    [401, "missing_api_key", "stop"],
    [403, "validation_error", "stop"],
    [422, "invalid_from_address", "stop"],
    [400, "validation_error", "refused"],
    [409, "invalid_idempotent_request", "refused"],
    [422, "missing_required_field", "refused"],
  ])("OUT-08: %i %s: %s", async (status, name, outcome) => {
    const { send } = mailer(refusal(status, name));
    // Never the message: it can hold the address (OUT-11).
    expect(await send(MAIL)).toEqual({ outcome, reason: `${status} ${name}` });
  });

  it("OUT-08: no network, a timeout, or an answer that is no JSON", async () => {
    const lost = mailer(() => {
      throw new TypeError("connect a@b.example");
    });
    expect(await lost.send(MAIL)).toEqual({ outcome: "later", reason: "TypeError" });
    const html = mailer(() => new Response("<html>a@b.example", { status: 502 }));
    expect(await html.send(MAIL)).toEqual({ outcome: "later", reason: "502" });
    const strange = mailer(refusal(400, "to a@b.example"));
    expect(await strange.send(MAIL)).toEqual({ outcome: "refused", reason: "400" });
  });
});
