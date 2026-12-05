# Uncooked — Kết quả spikes (M0)

> Mỗi spike gồm: câu hỏi, cách làm, kết quả (số liệu), quyết định, ảnh hưởng tới milestone. Code nằm ở `spikes/`. Ô ghi `PENDING (user)` đang chờ bước cần user ở Phase B.

## Tóm tắt

| Spike | Kết quả | Quyết định |
|---|---|---|
| S1 | Worker gọi LeetCode GraphQL được (70/70 OK, colo SIN), không bị chặn | Verifier chạy ở server, dùng query `raw` |
| S2 | | |
| S3 | | |
| S4 | | |
| S5 | | |

---

## S1. LeetCode từ Cloudflare Workers

**Câu hỏi:** Worker gọi được `recentAcSubmissionList` và `matchedUser { profile { aboutMe } }` không? Nếu không, background của extension có gọi được không?

**Cách làm:** Worker `uncooked-spike-probe` (`spikes/s1-leetcode/`) gọi POST `https://leetcode.com/graphql` theo 2 cách: `raw` (fetch thẳng, chỉ gửi `Content-Type` và `Referer`, không giả User-Agent) và `lib` (`leetcode-query` 2.0.1). Đo bằng `probe.ts`: chạy ở local (`wrangler dev`) trước, rồi trên Worker đã deploy (06/12/2026).

**Kết quả:**

| Nơi gọi | Route | `raw` | `lib` |
|---|---|---|---|
| Local (`wrangler dev`) | recent AC | 5/5, ~250 ms | 5/5, ~500 ms |
| Local | profile | 5/5, ~250 ms | 5/5, ~600 ms |
| Worker deploy (colo SIN) | recent AC | 10/10, ~200 ms | 10/10, ~390 ms |
| Worker deploy (colo SIN) | profile | 10/10, ~190 ms | 10/10, ~480 ms |
| Worker deploy, 30 request đồng thời | recent AC | 30/30 HTTP 200 | — |

- Không gặp trang challenge của Cloudflare hay HTTP 403/429 lần nào.
- `leetcode-query` bundle và chạy được trên Workers với `nodejs_compat`.
- Khác biệt: `raw` dùng `recentAcSubmissionList` nên **chỉ trả bài AC**, có `id` và `timestamp` (giây Unix). `lib.recent_submissions` trả **mọi lần nộp** (kể cả Runtime Error, kèm `statusDisplay`), không có `id`, `timestamp` dạng chuỗi.
- `aboutMe` đọc được (hiện đang rỗng).
- Chỉ đo được từ colo SIN. Colo khác chưa kiểm chứng.
- Độ trễ About Me sau khi sửa: `PENDING (user)`.
- Độ trễ từ lúc AC đến lúc xuất hiện trong `recentAcSubmissionList`: `PENDING (user)`.

**Quyết định:** Verifier `leetcode_ac` chạy **ở server (Worker)**, không cần đường dự phòng qua extension. Dùng query `raw` (`recentAcSubmissionList`) cho verifier, vì nó trả đúng tập AC và có `id` ổn định. Vẫn giữ `leetcode-query` cho các truy vấn khác (danh sách bài cho `refresh-pools`), theo danh sách thư viện đã chọn.

**Ảnh hưởng tới milestone:** M6 (xác minh qua `aboutMe` ở server), M9 (`leetcode_ac` ở server). Thời gian poll và timeout của verifier chờ số đo độ trễ ở Phase B.

---

## S2. DNR

**Câu hỏi:** Rule động có chuyển hướng domain về trang của extension được không? Chế độ danh sách trắng (chặn mọi `main_frame` trừ domain cho phép) có chạy không? Cập nhật rule khi đang chạy có ổn không?

**Cách làm:**

**Kết quả:**

**Quyết định:**

**Ảnh hưởng tới milestone:**

---

## S3. Gemini qua AI SDK

**Câu hỏi:** Structured output theo schema `DayPlan` hợp lệ bao nhiêu phần trăm trong 20 lần? Fallback sang OpenRouter `:free` có dùng được không?

**Cách làm:**

**Kết quả:**

**Quyết định:**

**Ảnh hưởng tới milestone:**

---

## S4. Gemini Nano trong extension (không bắt buộc)

**Câu hỏi:** Phân loại "tiêu đề + domain có liên quan đến task không" chạy trên máy có đủ chính xác và nhanh không?

**Cách làm:**

**Kết quả:**

**Quyết định:**

**Ảnh hưởng tới milestone:**

---

## S5. Cron trên Workers free

**Câu hỏi:** Gọi Supabase bằng service role từ cron hết bao nhiêu CPU time và subrequest cho 50 user? Rollover dạng state machine chạy qua nhiều lần cron 5 phút với kích thước lô tối đa là bao nhiêu?

**Cách làm:**

**Kết quả:**

**Quyết định:**

**Ảnh hưởng tới milestone:**
