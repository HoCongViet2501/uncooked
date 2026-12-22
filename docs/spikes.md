# Uncooked — Kết quả spikes (M0)

> Mỗi spike gồm: câu hỏi, cách làm, kết quả (số liệu), quyết định, ảnh hưởng tới milestone. Code nằm ở `spikes/`. M0 đã đóng ngày 22/12/2026 (xem mục cuối). Số đo còn treo được chuyển sang milestone cần đến chúng, ghi là `→ Mx`.

## Tóm tắt

| Spike | Kết quả | Quyết định |
|---|---|---|
| S1 | Worker gọi LeetCode GraphQL được (70/70 OK, colo SIN), không bị chặn | Verifier chạy ở server, dùng query `raw` |
| S2 | Chặn đen/trắng, `ENF-16`, cập nhật rule khi đang chạy đều chạy được; tab đang mở phải điều hướng lại | Dynamic rules + quét tab + redirect bằng regex |
| S3 | 39/39 response hợp lệ; Flash hay 503, Flash-Lite nhanh nhưng 7/20 lần mất dấu tiếng Việt | Giữ chuỗi dự phòng, thêm retry 503 và kiểm tra ngôn ngữ |
| S4 | Không chạy tự động được | Không làm ở M0; tùy chọn của M12, luôn có phân loại phía server |
| S5 | Logic state machine và idempotency đúng (local); `rpc` tốn 3 subrequest/lô so với `rest` ~3/user | Bỏ `rpc`; nạp và ghi theo lô bằng SQL, luật chạy trong core; đo trên Workers thật ở M8 |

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
- Độ trễ About Me sau khi sửa: → M9.
- Độ trễ từ lúc AC đến lúc xuất hiện trong `recentAcSubmissionList`: → M9.

**Quyết định:** Verifier `leetcode_ac` chạy **ở server (Worker)**, không cần đường dự phòng qua extension. Dùng query `raw` (`recentAcSubmissionList`) cho verifier, vì nó trả đúng tập AC và có `id` ổn định. Vẫn giữ `leetcode-query` cho các truy vấn khác (danh sách bài cho `refresh-pools`), theo danh sách thư viện đã chọn.

**Ảnh hưởng tới milestone:** M6 (xác minh qua `aboutMe` ở server), M9 (`leetcode_ac` ở server). Thời gian poll và timeout của verifier chờ số đo độ trễ ở Phase B.

---

## S2. DNR

**Câu hỏi:** Rule động có chuyển hướng domain về trang của extension được không? Chế độ danh sách trắng (chặn mọi `main_frame` trừ domain cho phép) có chạy không? Cập nhật rule khi đang chạy có ổn không?

**Cách làm:** Extension MV3 viết JS thuần (`spikes/s2-extension/`). `rules.js` là hàm thuần `buildRules(policy)`: priority 1 cho redirect (danh sách đen, hoặc catch-all ở chế độ trắng), priority 2 cho allow (`ALWAYS_ALLOW`, `allowedDomains` của phiên làm, và danh sách trắng). Có 10 unit test và 9 test Playwright, chạy Chromium thật với extension đã load (06/12/2026).

**Kết quả:**

| Case | Kết quả |
|---|---|
| Danh sách đen chuyển hướng `example.com` và cả subdomain `www.example.com` về `blocked.html` | ✅ |
| Danh sách đen để `example.org` mở bình thường | ✅ |
| Danh sách trắng chặn `example.net`, cho `example.org` và `localhost` | ✅ |
| `ENF-16`: `sessionAllow` (priority 2) thắng redirect của danh sách đen | ✅ |
| Tab đang mở trên domain vừa bị chặn, **không** reload | ❌ Vẫn ở nguyên trang. DNR chỉ chặn điều hướng mới |
| Tab đang mở, extension tự `tabs.update(url)` cho các tab bị chặn | ✅ Chuyển sang trang chặn trong < 2 s |
| Redirect bằng `regexSubstitution` để trang chặn biết domain gốc | ✅ Regex phải khớp **cả URL** (`^https?://([^/]+).*$`); nếu chỉ khớp phần host thì path và query bị nối vào sau |
| Thời gian `updateDynamicRules` (xóa hết rồi thêm lại) | p50 3 ms, max 5 ms trong 20 lần |
| Incognito: bật hoặc tắt "Allow in Incognito" | → M11/M12 |
| Rule động còn hiệu lực sau khi khởi động lại Chrome | → M11/M12 |
| Chế độ trắng không chặn `chrome://` và Chrome Web Store | → M11/M12 |

**Quyết định:**
- Dùng **dynamic rules**, mỗi lần đổi trạng thái thì thay toàn bộ (rất nhanh, không cần diff).
- Sau mỗi lần đổi chính sách, extension **phải quét các tab đang mở** và điều hướng lại tab nào bị chặn (dùng cùng hàm quyết định như rule).
- Redirect bằng `regexSubstitution` để trang chặn hiện domain. Chỉ truyền host, không truyền URL đầy đủ (luật 9).

**Ảnh hưởng tới milestone:** M11 (rule DNR, trang chặn, quét tab khi đổi trạng thái). Hàm quyết định "domain có bị chặn không" nên nằm trong `packages/core` cạnh `blockPolicy`, để rule DNR và việc quét tab dùng chung một logic.

---

## S3. Gemini qua AI SDK

**Câu hỏi:** Structured output theo schema `DayPlan` hợp lệ bao nhiêu phần trăm trong 20 lần? Fallback sang OpenRouter `:free` có dùng được không?

**Cách làm:** `spikes/s3-gemini/`. Schema `DayPlan` chép nguyên từ plan §11. Pool giả lập có 30 bài LeetCode thật, context có điểm yếu two-pointers và dp, nợ 1, cần 2 task. `generateText` + `Output.object` (AI SDK 7.1, `@ai-sdk/google` 4, `@openrouter/ai-sdk-provider` 3), `maxRetries: 0`. Mọi output qua `validateDayPlan`: Zod, đối chiếu `candidateId` với pool, đúng số task, không trùng candidate. Model chọn qua `models.ts` (06/12/2026): Flash mới nhất `gemini-3.8-flash`, Flash-Lite mới nhất `gemini-3.5-flash-lite`, và OpenRouter `:free` có `structured_outputs`. Kiểm tra thêm: gọi Gemini từ Worker đã deploy.

**Kết quả:**

| Model | Lần gọi | Hợp lệ | Lỗi | p50 / p95 | Token vào / ra |
|---|---|---|---|---|---|
| `gemini-3.8-flash` (`thinkingLevel: low`) | 20 | 12 | 7 × HTTP 503 "high demand", 1 × 429 quota | 16 s / 54 s | 1.800 / 930 |
| `gemini-3.5-flash-lite` | 21 | **21** | — | 3,5 s / 4,5 s | 1.800 / 830 |
| `nvidia/nemotron-3.5-super-vl:free` | 5 | 5 | — | 39 s / 80 s | 1.900 / 4.700 (3.900 là reasoning) |
| `baidu/ernie-5.5-flash-preview:free` | 3 | 1 | 2 × 429 upstream (dừng sớm) | 19 s | 2.100 / 4.900 |

- **Mọi response trả về đều hợp lệ** (39/39): không lần nào sai schema, vượt độ dài, sai số task hay bịa `candidateId`. Mọi lỗi đều do model không sẵn sàng (503, 429), không do output.
- `gemini-3.8-flash` với thinking mặc định mất 72 s một lần; `thinkingLevel: "minimal"` không được hỗ trợ (HTTP 400). Mức `low` vẫn ra kết quả tốt.
- **Chất lượng:** Flash-Lite có **7/20 kế hoạch viết tiếng Việt không dấu**, và đôi chỗ lặp chữ ("That baibai bai"). Flash và hai model OpenRouter không bị (0/18). Flash chọn bài hợp lý hơn: Two Sum II để củng cố two-pointers trước khi quay lại 3Sum. Flash-Lite thì giao lại đúng bài 3Sum vừa trượt.
- **Vấn đề prompt:** `instructions` đang lộ luôn lời giải (ví dụ ghi sẵn công thức truy hồi `dp[i] = max(...)`). M8 phải cấm điều này trong prompt.
- Gọi Gemini từ Worker đã deploy (colo SIN): 3/3 HTTP 200, khoảng 350–500 ms với prompt ngắn. Không bị chặn theo region.
- Free tier: gặp 429 "exceeded your current quota" ở lần gọi thứ 22 trong ngày với Flash, nhưng lần ngay sau lại thành công, nên đây giống giới hạn theo phút hơn là theo ngày. Giới hạn RPD chính xác: → M8 (xem trong AI Studio).

**Quyết định:**
- Giữ thứ tự chuỗi dự phòng Flash → Flash-Lite → OpenRouter `:free` → task mẫu. Riêng Flash thêm **retry có backoff khi gặp 503**, vì lỗi 503 đến theo cụm và chỉ tạm thời.
- Validator của M8 thêm kiểm tra **đúng ngôn ngữ** (với `vi`: phải có dấu tiếng Việt). Không đạt thì coi là không hợp lệ và rơi xuống lựa chọn tiếp theo.
- Gemini 3.x dùng `thinkingLevel: "low"`.
- OpenRouter `:free` dùng được nhưng chậm (40–80 s) và hay bị 429. Chỉ dùng làm dự phòng.
- Rollover phải chịu được latency tới khoảng 60 s mỗi lời gọi. Wall time của cron Worker không phải vấn đề, vì thời gian chờ mạng không tính vào CPU.

**Ảnh hưởng tới milestone:** M8 (chuỗi dự phòng, retry 503, kiểm tra ngôn ngữ, prompt cấm lộ lời giải, `thinkingLevel`). Ước tính số user mà free tier gánh được chờ số RPD.

---

## S4. Gemini Nano trong extension (không bắt buộc)

**Câu hỏi:** Phân loại "tiêu đề + domain có liên quan đến task không" chạy trên máy có đủ chính xác và nhanh không?

**Cách làm:** `spikes/s2-extension/nano-core.js` (20 fixture: 10 liên quan, 10 không; chỉ có domain và tiêu đề; prompt; parse verdict; tính điểm; có 5 unit test) và trang `nano.html` (Prompt API `LanguageModel` với `responseConstraint` là JSON schema `{ verdict }`). Máy test: MacBook M1 Pro 16 GB RAM, còn 55 GB trống, Chrome 154.

**Kết quả:**
- Chạy tự động **không được**: Chromium của Playwright báo `availability() = "unavailable"`; Chrome bản chính thức bỏ qua `--load-extension`; Prompt API trên trang web thường trong Chrome do Playwright mở cũng báo `unavailable` (có thể do Playwright tắt component updater, kênh tải model Nano).
- Độ chính xác, latency, thời gian tải model trong Chrome thật: → M12 (tùy chọn).

**Quyết định:** Không làm ở M0. M12 luôn có phân loại phía server; Nano chỉ là lớp tăng tốc tùy chọn.

**Ảnh hưởng tới milestone:** M12 (thứ tự phân loại tab). Không thể test Nano tự động trên CI, nên M12 phải có fallback phân loại phía server và test bằng fixture.

---

## S5. Cron trên Workers free

**Câu hỏi:** Gọi Supabase bằng service role từ cron hết bao nhiêu CPU time và subrequest cho 50 user? Rollover dạng state machine chạy qua nhiều lần cron 5 phút với kích thước lô tối đa là bao nhiêu?

**Cách làm:** Worker `uncooked-spike-cron` (`spikes/s5-cron/`), dùng chung handler `runBatch` cho `scheduled` và `GET /run` (có token).
- **Pha 1, quyết toán:** user đã qua 00:00 giờ địa phương mà ngày cũ còn `pending` → task chưa xong thành ledger `debt` → `settled`, kèm `plan_after = settled_at + offset tất định trong [0, 30) phút` (hash FNV-1a của `user_id`).
- **Pha 2, lập kế hoạch:** user `settled` có `plan_after ≤ now` → gọi mock LLM (route `/mock-llm` của probe Worker, qua service binding, chờ 1,5 s) → `planned`, tạo ngày mới.
- So sánh 2 variant: `rest` (PostgREST cho từng user) và `rpc` (1 hàm Postgres `spike_settle_batch` cho cả lô, `for update skip locked`).
- Seed 50 user ở 7 múi giờ: `Asia/Ho_Chi_Minh`, `America/New_York`, `Europe/London`, `Asia/Kolkata` (+5:30), `Asia/Kathmandu` (+5:45), `Australia/Adelaide` (+10:30), `Pacific/Chatham` (+13:45).

**Kết quả (Phase A, kiểm tra logic với Supabase local, 06/12/2026):**
- Quyết toán idempotent: chạy lại với cùng `now` thì `settled = 0` ở cả 2 variant. Mỗi user có đúng 1 dòng `debt` trong ledger (50/50).
- Số subrequest đo được (môi trường local, không bị giới hạn):

| Variant | Lô | Quyết toán | Lập kế hoạch (cả lô gọi LLM) |
|---|---|---|---|
| `rest` | 5 | 18 | 26 |
| `rest` | 40 | 123 | 76 |
| `rpc` | 5 | 3 | 11 |
| `rpc` | 40 | 3 | 46 |

  Công thức: `rest` ≈ 3 + 3 × số user quyết toán; `rpc` = 3 cho cả lô; lập kế hoạch = 5 + số lần gọi LLM.
- 20 lời gọi LLM chạy song song (`Promise.all`) mất khoảng 1,9 s wall time.
- Giới hạn free hiện hành (CPU, subrequest), CPU time thật trên Workers, kích thước lô tối đa, và lần chạy cron thật 30 phút: → M8. Cần `SUPABASE_SERVICE_ROLE_KEY` và `SUPABASE_DB_URL`.

**Quyết định:** Bỏ `rpc`, vì nó đặt luật quyết toán trong SQL, trái luật kiến trúc số 2; M2a/M2b đã đặt toàn bộ quyết toán trong `packages/core`. `rollover-day` (M8) dùng hàm SQL chỉ để nạp và ghi dữ liệu theo lô, không chứa logic nghiệp vụ, rồi gọi core cho từng user; nhờ vậy số subrequest gần như không phụ thuộc số user. Kích thước lô chốt khi đo trên Workers thật ở M8.

**Ảnh hưởng tới milestone:** M8 và M13 (`rollover-day`), M4 (có thể cần hàm SQL). → M8.

---

## Đóng M0 (22/12/2026)

Phase A đã trả lời mọi câu hỏi có thể chặn dự án: LeetCode gọi được từ Worker (S1), DNR chặn được cả danh sách đen lẫn trắng (S2), Gemini trả structured output hợp lệ và có đường dự phòng (S3), logic rollover idempotent (S5). Phase B chỉ còn các số đo để tinh chỉnh, nên được làm trong milestone cần đến chúng thay vì giữ M0 mở:

| Số đo | Làm ở |
|---|---|
| Độ trễ `aboutMe` và AC của LeetCode | M9 |
| Incognito, khởi động lại Chrome, `chrome://` và Web Store | M11/M12 |
| Gemini Nano (S4) | M12, tùy chọn |
| Giới hạn RPD của Gemini; CPU, subrequest và kích thước lô trên Workers thật | M8 |

Worker `uncooked-spike-probe` đã xóa; worker cron của S5 chưa từng deploy. Code trong `spikes/` giữ lại để tham khảo.
