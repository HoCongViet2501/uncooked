import { createServer, type IncomingMessage, type Server } from "node:http";
import { z } from "zod";

const Mail = z.looseObject({ to: z.array(z.string()), subject: z.string(), text: z.string() });

/** The outside world of one run: LeetCode, the AI, the mail service and the sites that get blocked. */
export const outside = {
  aboutMe: "",
  /** Slugs that LeetCode shows as accepted, with the time in seconds. */
  accepted: [] as { titleSlug: string; timestamp: string }[],
  goal: { statement: "", metric: "", target: "", deadline: "" },
  /** What the app gave the mail service to send. */
  mails: [] as z.output<typeof Mail>[],
  /** Hosts that were asked for something this file does not know. */
  unknown: [] as string[],
};
export const RIGHT = "the right answer";

const PROBLEMS = Array.from({ length: 30 }, (_, i) => ({
  titleSlug: `problem-${i}`,
  title: `Problem ${i}`,
  difficulty: ["Easy", "Medium", "Hard"][i % 3],
  isPaidOnly: false,
  topicTags: [{ slug: "array" }],
}));

const Graphql = z.object({ query: z.string(), variables: z.record(z.string(), z.unknown()) });
function leetcode(body: unknown): object {
  const { query, variables } = Graphql.parse(body);
  const { username } = variables;
  const counts = [
    { difficulty: "Easy", count: 40 },
    { difficulty: "Medium", count: 25 },
    { difficulty: "Hard", count: 2 },
  ];
  const known = [{ tagSlug: "array", problemsSolved: 30 }];
  if (query.startsWith("query profile"))
    return { matchedUser: { username, profile: { aboutMe: outside.aboutMe } } };
  if (query.startsWith("query stats"))
    return {
      matchedUser: {
        submitStatsGlobal: { acSubmissionNum: counts },
        tagProblemCounts: { advanced: [], intermediate: [], fundamental: known },
      },
    };
  if (query.startsWith("query recentAc")) return { recentAcSubmissionList: outside.accepted };
  return { list: { questions: PROBLEMS } };
}

/** An answer for each prompt, told apart by the fields it asks for. Null: this model is down. */
function answer(prompt: string): object | null {
  if (prompt.includes('"assumptions"') && prompt.includes('"questions"'))
    return { ...outside.goal, assumptions: [], questions: [] };
  if (prompt.includes('"phases"'))
    return {
      phases: [{ title: "Arrays", weeks: 4, objectives: ["Solve 10 problems"], chapterIds: [] }],
    };
  if (prompt.includes('"minHours"')) return { minHours: 20, maxHours: 30, why: "40 problems" };
  // The plan of a day: without an AI the user still gets work (CLAUDE.md rule 5).
  if (prompt.includes('"candidateId"')) return null;
  if (prompt.includes('"questions"')) {
    const count = Number(/exactly (\d+) multiple-choice/.exec(prompt)?.[1] ?? 3);
    return {
      questions: Array.from({ length: count }, (_, i) => ({
        question: `Question number ${i + 1} about the task?`,
        options: [RIGHT, "wrong one", "wrong two", "wrong three"],
        answer: 0,
      })),
    };
  }
  return null;
}

async function bodyOf(request: IncomingMessage): Promise<string> {
  const parts: Buffer[] = [];
  for await (const part of request) parts.push(part as Buffer);
  return Buffer.concat(parts).toString("utf8");
}

export async function openOutside(port: number): Promise<Server> {
  const server = createServer(async (request, response) => {
    const body = await bodyOf(request);
    const reply = (status: number, value: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(value));
    };
    // A site in the browser, such as http://listed.test/.
    if (request.headers.host?.endsWith(".test")) {
      response.writeHead(200, { "content-type": "text/html" });
      response.end(`<title>${request.headers.host}</title><p>an open page</p>`);
      return;
    }
    const host = request.url?.split("/")[1] ?? "";
    if (host === "leetcode.com") return reply(200, { data: leetcode(JSON.parse(body)) });
    if (host === "generativelanguage.googleapis.com") {
      const value = answer(body.replaceAll('\\"', '"'));
      if (value === null) return reply(400, { error: { message: "no answer for this prompt" } });
      const parts = [{ text: JSON.stringify(value) }];
      return reply(200, {
        candidates: [{ content: { role: "model", parts }, finishReason: "STOP" }],
        usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 },
      });
    }
    if (host === "api.resend.com") {
      outside.mails.push(Mail.parse(JSON.parse(body)));
      return reply(200, { id: "mail" });
    }
    outside.unknown.push(host);
    reply(404, {});
  });
  await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
  return server;
}
