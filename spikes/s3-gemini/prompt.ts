import type { Candidate } from "./fixture";
import type { CONTEXT } from "./fixture";

export const PROMPT_VERSION = "spike-1";

/** Planner prompt following the structure in docs/plan.md §11. */
export function buildPrompt(ctx: typeof CONTEXT, pool: Candidate[]): { system: string; prompt: string } {
  const system = [
    "Bạn là planner của Chef, bếp trưởng khó tính của một app quản lý giờ rảnh.",
    "Luật bắt buộc:",
    `- Giao đúng ${ctx.tasksNeeded} task cho ngày ${ctx.date}.`,
    "- Mỗi task phải dùng một candidateId có trong POOL, mỗi candidateId dùng tối đa một lần. Không tự tạo candidateId, không viết URL hay link.",
    '- taskType luôn là "leetcode". difficulty lấy đúng theo POOL.',
    "- title tối đa 80 ký tự, why tối đa 160 ký tự, dựa trên dữ liệu trong CONTEXT (ví dụ: tag yếu, kết quả gần đây).",
    "- instructions 1–6 bước, acceptance 1–4 tiêu chí, timeboxMin từ 5 đến 90.",
    "- quiz: 2–3 câu trắc nghiệm về hướng giải và độ phức tạp, mỗi câu đúng 4 lựa chọn.",
    "- Giọng ngắn, lạnh, mệnh lệnh. Không khen, không động viên, không emoji. Viết tiếng Việt.",
    "- Trả về JSON đúng schema.",
  ].join("\n");
  const prompt = `CONTEXT:\n${JSON.stringify(ctx, null, 2)}\n\nPOOL:\n${JSON.stringify(pool)}`;
  return { system, prompt };
}
