import { type Locale, TASK_LIMITS } from "@repo/config";

/** The words of a task written without AI (PLAN-11). */
export type TemplateTask = {
  title: string;
  why: string;
  instructions: string[];
  acceptance: string[];
};
type Text = { title: string; instructions: string[]; acceptance: string[] };

const NOTES_VI = "Commit vào thư mục notes/ của repo learning-log";
const NOTES_EN = "Commit it to the notes/ folder of the learning-log repo";

const TEMPLATES: Record<string, Record<Locale, Text>> = {
  lc_solve: {
    vi: {
      title: "Giải bài {name}",
      instructions: [
        "Đọc đề và tự viết ràng buộc ra giấy.",
        "Tự viết lời giải, không mở phần Solutions.",
        "Nộp trên LeetCode cho tới khi được chấp nhận.",
      ],
      acceptance: [
        "Bài được chấp nhận trên LeetCode sau khi bắt đầu task.",
        "Qua quiz về hướng giải và độ phức tạp.",
      ],
    },
    en: {
      title: "Solve {name}",
      instructions: [
        "Read the problem and write down the constraints.",
        "Write the solution yourself. Leave the Solutions tab closed.",
        "Submit on LeetCode until it is accepted.",
      ],
      acceptance: [
        "Accepted on LeetCode after the task was started.",
        "Pass the quiz on the approach and its complexity.",
      ],
    },
  },
  lc_review: {
    vi: {
      title: "Giải lại bài {name}",
      instructions: ["Không mở bài nộp cũ.", "Viết lại lời giải từ đầu rồi nộp."],
      acceptance: [
        "Bài được chấp nhận trên LeetCode sau khi bắt đầu task.",
        "Qua quiz về hướng giải.",
      ],
    },
    en: {
      title: "Solve {name} again",
      instructions: [
        "Leave the old submission closed.",
        "Write the solution again from nothing and submit it.",
      ],
      acceptance: [
        "Accepted on LeetCode after the task was started.",
        "Pass the quiz on the approach.",
      ],
    },
  },
  oss_model_try: {
    vi: {
      title: "Chạy thử model {name}",
      instructions: [
        "Đọc model card: model làm gì, giấy phép, giới hạn.",
        "Chạy model trên một ví dụ nhỏ của bạn.",
        `Ghi chú cách cài, kết quả và giới hạn. ${NOTES_VI}.`,
      ],
      acceptance: ["Có commit ghi chú mới trong thư mục notes/.", "Qua quiz về model."],
    },
    en: {
      title: "Run the model {name}",
      instructions: [
        "Read the model card: purpose, licence, limits.",
        "Run the model on one small example of your own.",
        `Write notes on setup, results and limits. ${NOTES_EN}.`,
      ],
      acceptance: ["A new commit with the notes in notes/.", "Pass the quiz on the model."],
    },
  },
  oss_repo_read: {
    vi: {
      title: "Đọc repo {name}",
      instructions: [
        "Đọc README và cấu trúc thư mục. Không cần cài đặt.",
        "Theo một luồng chính từ đầu vào tới đầu ra.",
        `Ghi chú kiến trúc và cách dùng. ${NOTES_VI}.`,
      ],
      acceptance: ["Có commit ghi chú mới trong thư mục notes/.", "Qua quiz về repo."],
    },
    en: {
      title: "Read the repository {name}",
      instructions: [
        "Read the README and the folder layout. No need to install it.",
        "Follow one main path from input to output.",
        `Write notes on the architecture and its use. ${NOTES_EN}.`,
      ],
      acceptance: ["A new commit with the notes in notes/.", "Pass the quiz on the repository."],
    },
  },
  exam_practice: {
    vi: {
      title: "Làm bài tập: {name}",
      instructions: [
        "Chọn bài tập của chương này trong tài liệu.",
        "Giải ra giấy, viết đủ từng bước.",
        "Viết mã phiên lên giấy rồi chụp.",
      ],
      acceptance: [
        "Ảnh bài làm đọc được và có mã phiên.",
        "Đáp số đúng, đủ bước.",
        "Qua quiz về chương này.",
      ],
    },
    en: {
      title: "Exercises: {name}",
      instructions: [
        "Take exercises of this chapter from your material.",
        "Solve them on paper with every step.",
        "Write the session code on the paper and photograph it.",
      ],
      acceptance: [
        "The photo is readable and shows the session code.",
        "Correct answers with all steps.",
        "Pass the quiz on this chapter.",
      ],
    },
  },
  exam_explain: {
    vi: {
      title: "Giải thích: {name}",
      instructions: [
        "Chọn một khái niệm chính của chương.",
        "Giải thích bằng lời của bạn, ít nhất 150 từ, kèm một ví dụ.",
        "Viết trực tiếp trong app. Không dán.",
      ],
      acceptance: [
        "Nội dung đúng và là lời của bạn.",
        "Có ví dụ cụ thể.",
        "Qua quiz về chương này.",
      ],
    },
    en: {
      title: "Explain: {name}",
      instructions: [
        "Pick one main concept of the chapter.",
        "Explain it in your own words, at least 150 of them, with one example.",
        "Write it in the app. No pasting.",
      ],
      acceptance: [
        "Correct, and in your own words.",
        "It has a concrete example.",
        "Pass the quiz on this chapter.",
      ],
    },
  },
  exam_recall: {
    vi: {
      title: "Kiểm tra lại: {name}",
      instructions: ["Đóng tài liệu.", "Trả lời quiz từ trí nhớ."],
      acceptance: ["Đúng số câu quiz yêu cầu."],
    },
    en: {
      title: "Recall: {name}",
      instructions: ["Close the material.", "Answer the quiz from memory."],
      acceptance: ["The required number of correct answers."],
    },
  },
};

const WHY: Record<Locale, string> = {
  vi: "Đến lượt trong danh sách. {minutes} phút.",
  en: "Next on the list. {minutes} minutes.",
};

export const TEMPLATE_TASK_TYPES: readonly string[] = Object.keys(TEMPLATES);

function cut(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

/** A task about `name` without AI; null for a task type this package does not know. */
export function templateTask(
  taskType: string,
  name: string,
  minutes: number,
  locale: Locale,
): TemplateTask | null {
  const text = TEMPLATES[taskType]?.[locale];
  if (text === undefined) return null;
  const room = TASK_LIMITS.TITLE_CHARS - (text.title.length - "{name}".length);
  return {
    title: text.title.replace("{name}", () => cut(name, room)),
    why: WHY[locale].replace("{minutes}", String(minutes)),
    instructions: text.instructions,
    acceptance: text.acceptance,
  };
}
