import { LOCALES } from "@repo/config";
import { describe, expect, it } from "vitest";
import { noticeText, type Shown } from "./notice";

const board = {
  next: { id: "t", title: "Two Sum", timeboxMin: 35 },
  debts: 0,
  done: 0,
  quota: 2,
};
const at = { now: "2026-12-07T13:00:00.000Z", tz: "Asia/Ho_Chi_Minh" };
const text = (n: Shown, b: typeof board | null = board) => noticeText("vi", n, { board: b, ...at });

describe("words of the notices", () => {
  it("SIG-07: plan §14, with numbers and consequences", () => {
    const key = "k";
    expect(text({ kind: "window_start", key, start: "20:00" })).toBe(
      "20:00. Order 1/2: Two Sum. 35 phút. Lên bếp.",
    );
    expect(text({ kind: "window_start", key, start: "20:00" }, { ...board, debts: 1 })).toBe(
      "20:00. Trả nợ trước: Two Sum. 35 phút. Lên bếp.",
    );
    expect(text({ kind: "window_start", key, start: "20:00" }, null)).toBe(
      "20:00. Vào ca. Lên bếp.",
    );
    expect(text({ kind: "remind_start", key, since: "2026-12-07T12:45:00.000Z" })).toBe(
      "15 phút. Bếp vẫn nguội. 15 phút nữa tính vi phạm.",
    );
    expect(text({ kind: "off_task", key, domain: "youtube.com", count: 1 })).toBe(
      "youtube.com không có trong công thức. Rời bếp 1/3.",
    );
    expect(text({ kind: "verdict", key, verdict: "pass", left: 1 })).toBe("Chín. Còn 1 order.");
    expect(text({ kind: "verdict", key, verdict: "pass", left: 0 })).toBe("Chín. Hết order.");
    expect(text({ kind: "verdict", key, verdict: "fail", left: 1 })).toBe("Còn sống. Còn 1 lượt.");
    expect(text({ kind: "verdict", key, verdict: "fail", left: 0 })).toBe("Còn sống. Hết lượt.");
    expect(text({ kind: "day_settled", key, missed: 1, debts: 2 })).toBe(
      "Hết ca. 1 order chưa ra. Nợ: 2. Giải trí khóa đến khi trả hết.",
    );
    expect(text({ kind: "day_settled", key, missed: 0, debts: 1 })).toBe(
      "Hết ca. Không thêm nợ. Nợ: 1. Giải trí khóa đến khi trả hết.",
    );
    expect(text({ kind: "day_settled", key, missed: 0, debts: 0 })).toBe("Hết ca. Không nợ.");
    expect(text({ kind: "bankrupt", key, endsAt: "2026-12-09T05:00:00.000Z" })).toMatch(
      /^Nợ vượt ngưỡng\. Đóng bếp tới .*12:00.*09.12.*\. Xóa nợ, khóa toàn bộ, không mở khẩn cấp\. Đã ghi vào hồ sơ\.$/,
    );
  });

  it("SIG-08: the minutes are those at the time it is shown", () => {
    const ago = (minutes: number) =>
      new Date(Date.parse(at.now) - minutes * 60_000 - 30_000).toISOString();
    const key = "k";
    expect(text({ kind: "remind_start", key, since: ago(28) })).toBe(
      "28 phút. Bếp vẫn nguội. 2 phút nữa tính vi phạm.",
    );
    expect(text({ kind: "late_start", key, since: ago(110) })).toMatch(/^110 phút/);
    expect(text({ kind: "idle", key, since: ago(33) })).toMatch(/33 phút/);
  });

  it("SIG-07: every notice has words in every language, with nothing left to fill in", () => {
    const all: Shown[] = [
      { kind: "window_start", key: "k", start: "20:00" },
      { kind: "remind_start", key: "k", since: at.now },
      { kind: "late_start", key: "k", since: at.now },
      { kind: "idle", key: "k", since: at.now },
      { kind: "session_voided", key: "k" },
      { kind: "off_task", key: "k", domain: "a.com", count: 2 },
      { kind: "verdict", key: "k", verdict: "pass", left: 1 },
      { kind: "day_settled", key: "k", missed: 1, debts: 1 },
      { kind: "bankrupt", key: "k", endsAt: at.now },
    ];
    for (const locale of LOCALES)
      for (const n of all) {
        const line = noticeText(locale, n, { board, ...at });
        expect(line).not.toMatch(/[{}]|undefined|null/);
        expect(line.length).toBeLessThan(160);
      }
  });
});
