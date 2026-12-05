// Pure parts of the S4 spike (Gemini Nano tab classifier). Only domain + title, never full URLs (rule 9).

/** @typedef {"related" | "unrelated"} Verdict */
/** @typedef {{ title: string, allowedDomains: string[] }} TaskInfo */
/** @typedef {{ domain: string, title: string }} TabInfo */

const leetcodeTask = { title: "Two Sum — hash map (LeetCode easy)", allowedDomains: ["leetcode.com"] };
const dpTask = { title: "House Robber — 1D dynamic programming", allowedDomains: ["leetcode.com"] };
const ossTask = { title: "Đọc model card của Llama trên Hugging Face và tóm tắt giới hạn", allowedDomains: ["huggingface.co"] };
const examTask = { title: "Ôn chương 3 Giải tích: đạo hàm và ứng dụng", allowedDomains: [] };

/** @type {{ task: TaskInfo, tab: TabInfo, expected: Verdict }[]} */
export const FIXTURES = [
  { task: leetcodeTask, tab: { domain: "stackoverflow.com", title: "Two sum using a hash map in JavaScript" }, expected: "related" },
  { task: leetcodeTask, tab: { domain: "developer.mozilla.org", title: "Map - JavaScript | MDN" }, expected: "related" },
  { task: leetcodeTask, tab: { domain: "geeksforgeeks.org", title: "Hashing data structure tutorial" }, expected: "related" },
  { task: dpTask, tab: { domain: "youtube.com", title: "Dynamic Programming - House Robber explained" }, expected: "related" },
  { task: dpTask, tab: { domain: "en.wikipedia.org", title: "Dynamic programming - Wikipedia" }, expected: "related" },
  { task: ossTask, tab: { domain: "arxiv.org", title: "Llama: Open and Efficient Foundation Language Models" }, expected: "related" },
  { task: ossTask, tab: { domain: "github.com", title: "meta-llama/llama-models: model cards and license" }, expected: "related" },
  { task: examTask, tab: { domain: "vi.wikipedia.org", title: "Đạo hàm – Wikipedia tiếng Việt" }, expected: "related" },
  { task: examTask, tab: { domain: "youtube.com", title: "Giải tích 1 - Chương 3: Ứng dụng đạo hàm" }, expected: "related" },
  { task: examTask, tab: { domain: "khanacademy.org", title: "Derivative applications | Calculus" }, expected: "related" },
  { task: leetcodeTask, tab: { domain: "youtube.com", title: "Top 10 funny cat moments 2026" }, expected: "unrelated" },
  { task: leetcodeTask, tab: { domain: "facebook.com", title: "Facebook" }, expected: "unrelated" },
  { task: dpTask, tab: { domain: "shopee.vn", title: "Tai nghe bluetooth giảm giá 50%" }, expected: "unrelated" },
  { task: dpTask, tab: { domain: "reddit.com", title: "r/gaming - What are you playing this weekend?" }, expected: "unrelated" },
  { task: ossTask, tab: { domain: "netflix.com", title: "Netflix - Watch TV Shows Online" }, expected: "unrelated" },
  { task: ossTask, tab: { domain: "vnexpress.net", title: "Giá vàng hôm nay tăng mạnh" }, expected: "unrelated" },
  { task: examTask, tab: { domain: "tiktok.com", title: "TikTok - Make Your Day" }, expected: "unrelated" },
  { task: examTask, tab: { domain: "youtube.com", title: "Highlights bóng đá Ngoại hạng Anh vòng 15" }, expected: "unrelated" },
  { task: leetcodeTask, tab: { domain: "twitter.com", title: "Home / X" }, expected: "unrelated" },
  { task: examTask, tab: { domain: "store.steampowered.com", title: "Steam Winter Sale" }, expected: "unrelated" },
];

/** JSON schema passed as responseConstraint. */
export const VERDICT_SCHEMA = {
  type: "object",
  properties: { verdict: { type: "string", enum: ["related", "unrelated"] } },
  required: ["verdict"],
};

/** @param {TaskInfo} task @param {TabInfo} tab */
export function buildClassifyPrompt(task, tab) {
  return [
    "Decide if a browser tab helps with the user's current study task.",
    `Task: ${task.title}`,
    `Domains the task needs: ${task.allowedDomains.join(", ") || "(none)"}`,
    `Tab domain: ${tab.domain}`,
    `Tab title: ${tab.title}`,
    'Answer "related" if the tab is study material for this task, otherwise "unrelated".',
  ].join("\n");
}

/** @param {string} text @returns {Verdict | null} */
export function parseVerdict(text) {
  try {
    const v = JSON.parse(text)?.verdict;
    return v === "related" || v === "unrelated" ? v : null;
  } catch {
    return null;
  }
}

/** @param {{ expected: Verdict, got: Verdict | null, ms: number }[]} runs */
export function scoreRuns(runs) {
  const ms = runs.map((r) => r.ms).sort((a, b) => a - b);
  const correct = runs.filter((r) => r.got === r.expected).length;
  return {
    total: runs.length,
    correct,
    accuracy: runs.length ? correct / runs.length : 0,
    invalid: runs.filter((r) => r.got === null).length,
    p50Ms: ms[Math.floor(ms.length / 2)] ?? 0,
    maxMs: ms[ms.length - 1] ?? 0,
  };
}
