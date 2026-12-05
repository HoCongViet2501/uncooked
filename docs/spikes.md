# Uncooked — Kết quả spikes (M0)

> Mỗi spike gồm: câu hỏi, cách làm, kết quả (số liệu), quyết định, ảnh hưởng tới milestone. Code nằm ở `spikes/`. Ô ghi `PENDING (user)` đang chờ bước cần user ở Phase B.

## Tóm tắt

| Spike | Kết quả | Quyết định |
|---|---|---|
| S1 | | |
| S2 | | |
| S3 | | |
| S4 | | |
| S5 | | |

---

## S1. LeetCode từ Cloudflare Workers

**Câu hỏi:** Worker gọi được `recentAcSubmissionList` và `matchedUser { profile { aboutMe } }` không? Nếu không, background của extension có gọi được không?

**Cách làm:**

**Kết quả:**

**Quyết định:**

**Ảnh hưởng tới milestone:**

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
