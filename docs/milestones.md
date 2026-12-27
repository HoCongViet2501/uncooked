# Uncooked — Milestones Phase 1 (MVP: web + Chrome extension)

> Mỗi milestone có kích thước khoảng một PR, làm trong một phiên Claude Code. Làm **theo thứ tự**, trừ khi phần "Phụ thuộc" cho phép làm song song.
>
> Đánh dấu `[x]` khi hoàn thành. Việc phát sinh ngoài phạm vi thì ghi vào mục "Ghi chú" của milestone đó, không tự làm.

## Cách giao việc cho Claude Code

```
Đọc CLAUDE.md, docs/plan.md (các mục liên quan), docs/rules-spec.md và milestone M<x> trong docs/milestones.md.
Lập kế hoạch thực hiện M<x>: các file sẽ tạo hoặc sửa, thứ tự làm, các test sẽ viết. Chờ tôi duyệt rồi mới code.
Chỉ làm trong phạm vi M<x>. Chỗ nào spec mơ hồ hoặc mâu thuẫn thì hỏi, không tự đoán.
Xong thì chạy typecheck, lint, test, đánh dấu checklist của M<x> và tóm tắt những gì còn lại.
```

## Việc bạn cần chuẩn bị trước

- [ ] Supabase project (và cài Supabase CLI + Docker để chạy local)
- [ ] Tài khoản Cloudflare, cài `wrangler`
- [ ] Gemini API key (AI Studio), OpenRouter API key
- [ ] GitHub OAuth app, Google OAuth client (cấu hình trong Supabase Auth)
- [ ] Tài khoản dịch vụ email (ví dụ Resend)
- [ ] Origin cố định cho web app (lúc đầu dùng subdomain `workers.dev` hoặc `pages.dev` cũng được)
- [ ] Một tài khoản LeetCode và một repo GitHub để test

---

## M0 — Spikes (giảm rủi ro)

**Mục tiêu:** kiểm chứng các giả định kỹ thuật rủi ro nhất trước khi xây thật. Code nằm trong `spikes/`, được phép bỏ đi sau đó.

- [x] **S1. LeetCode từ Cloudflare Workers:** gọi `recentAcSubmissionList` và `matchedUser { profile { aboutMe } }`. Nếu bị chặn, thử gọi từ background của extension (có host permission) và ghi lại phương án.
- [x] **S2. DNR:** dùng rule động để chuyển hướng domain về trang của extension; làm chế độ danh sách trắng (chặn mọi `main_frame` trừ các domain cho phép); cập nhật rule khi đang chạy.
- [x] **S3. Gemini qua AI SDK:** structured output theo schema `DayPlan` (Zod), chạy 20 lần và đo tỷ lệ hợp lệ; thử fallback sang OpenRouter `:free`.
- [ ] ~~**S4 (không bắt buộc). Gemini Nano trong extension:** phân loại "tiêu đề + domain có liên quan đến task không".~~ Không làm ở M0 (xem ghi chú).
- [x] **S5. Cron trên Workers free:** gọi Supabase bằng service role; đo CPU time và số subrequest cho một batch giả lập 50 user; thử rollover dạng state machine chạy qua nhiều lần cron 5 phút (mỗi lần một lô) và tìm kích thước lô tối đa.

**Hoàn thành khi:** có `docs/spikes.md` ghi kết quả và quyết định cho từng spike. Nếu S1 thất bại cả hai cách, dừng lại bàn lại phương án nghiệm thu cho LeetCode.

**Ghi chú (đóng M0, 22/12/2026):** Phase A đã trả lời mọi câu hỏi có thể chặn dự án (S1, S2, S3 chạy được; S5 đúng logic). Các số đo còn treo được chuyển sang milestone cần đến chúng: độ trễ LeetCode → M9; incognito, khởi động lại Chrome, `chrome://` → M11/M12; giới hạn RPD của Gemini, CPU và subrequest trên Workers thật → M8. S4 (Gemini Nano) là tùy chọn của M12. S5 bỏ phương án `rpc` (decisions 22/12/2026). Worker spike đã xóa.

---

## M1 — Khung monorepo

**Phụ thuộc:** M0

- [x] pnpm workspaces + Turborepo, TypeScript strict (`tsconfig` dùng chung), Biome (lint + format), Vitest
- [x] `apps/web`: Vite + React + TanStack Router, trang hello
- [x] `apps/api`: Hono trên Workers, `GET /health`, `wrangler.toml`
- [x] `apps/extension`: WXT, popup hello
- [x] `packages/{core,playbooks,ai,verifiers,voice,config,db}` rỗng nhưng build và test được
- [x] `packages/config`: `APP_NAME = "Uncooked"`, `PERSONA_NAME = "Chef"`, toàn bộ hằng số ở mục 1 của rules-spec
- [x] `.env.example`, GitHub Actions chạy typecheck, lint, test
- [x] Các script trong `package.json` gốc: `dev`, `build`, `test`, `typecheck`, `lint`

**Hoàn thành khi:** `pnpm i && pnpm typecheck && pnpm lint && pnpm test` chạy xanh trên CI; ba app chạy được ở chế độ dev.

---

## M2a — Core: quota, quyết toán, nợ, phá sản, streak, trạng thái chặn

**Phụ thuộc:** M1

- [x] Kiểu dữ liệu domain (Contract, Window, Task, DebtState, …) trong `packages/core`
- [x] Tiện ích thời gian với Luxon: mốc quyết toán, khung giờ theo `tz`
- [x] `QUOTA-*`, `PLAN-*`, `SETTLE-*`, `DEBT-*`, `BANK-*`, `STREAK-*`, `ENF-*` (gồm cả `blockPolicy`)
- [x] Mỗi ID có test; test chạy với ít nhất 2 múi giờ

**Ghi chú:** `validateSchedule` đã trả `DAILY_CAP` và `OVERLAPS_PROTECTED` (test `FEAS-04/05/08` nằm ở M2a); `applyVerdict` đã cài, M2b thêm test `ATT-*`. `buildDaySnapshot` đã nhận `startsAt` cho các luật `TZ-05..07`; `rolloverStep` thì chưa (xem ghi chú M2b).

**Hoàn thành khi:** mọi ID trong các nhóm trên có test xanh; độ phủ dòng của `packages/core` ≥ 90%; không có I/O trong core.

---

## M2b — Core: mở khẩn cấp, phiên làm, sửa hợp đồng, ngày nghỉ, phiên nhốt, khiếu nại, khả thi, múi giờ, thoát

**Phụ thuộc:** M2a

- [x] `EMG-*`, `SESS-*`, `ATT-*`, `CHG-*`, `REST-*`, `LOCK-*`, `APL-*`, `FEAS-*`, `TZ-*`, `HB-*`, `EXIT-*`
- [x] Sửa các lỗi nhỏ còn lại từ review M2a; `ENF-20` (còn nợ trong khung giờ vẫn áp danh sách trắng), `QUOTA-17`

**Ghi chú (từ review M2a):**
- `TZ-05..07`: `rolloverStep` cần nhận múi giờ mới và **core** tính `startsAt = max(T, 00:00 của D+1 theo múi mới)`, không để API tự tính.
- `SESS`: một task nợ trượt lượt 1 sau nửa đêm (`SETTLE-07`) chuyển sang `active` khi user không ở trong phiên. Không suy ra "đang trong phiên" từ `status = active`; dùng bản ghi `sessions` riêng và để core suy ra `sessionAllowed`. Bước nộp bài (`ATT`) phải tự tăng `attempts`.
- `EMG-05/07`: đếm giới hạn theo `granted_at`, vì `Unlock.status = expired` đang dùng cho cả "yêu cầu hết hạn" lẫn "đã cấp rồi hết giờ".

**Kết quả M2b:** rules-spec v3.2 (decisions 2026-12-06). Mọi ID trong `rules-spec.md` có test. `rolloverStep` và `startContract` tự tính múi giờ, hợp đồng có hiệu lực và ngày nghỉ từ dữ liệu gốc. Hợp đồng API ↔ core ghi ở `packages/core/README.md`.

**Việc phát sinh cho milestone sau:**
- M8/M13: API phải ghi các tín hiệu đến hạn (`REMIND_START`, `IDLE_REMIND`, `PLAN_MISSING`, vi phạm) idempotent theo `key`.
- M7: câu cam kết dùng cho mở khẩn cấp cần một cột lưu trên `contracts`.
- M9: verifier trả kết quả từng phần; dùng `combineVerifierResults` để ra `verdict` và `verifier` của lần nộp.
- M11: `computeEnforcement` cần `contractStatus` và `budgetMin` lấy từ `effectiveTerms`; `blockPolicy` nhận `sessionAllowedDomains`.
- M8/M13: cron gọi `sessionTick`, `expireUnlocks` và `expireAppeals` để đóng phiên hết hạn, mở khẩn cấp và khiếu nại quá hạn.
- M10: nộp bài sau khi phiên hết hạn (`SESS-12`) cần bắt đầu phiên mới trước; UI nên làm việc này tự động.

**Hoàn thành khi:** toàn bộ ID trong rules-spec có test xanh.

---

## M3 — Playbooks

**Phụ thuộc:** M1 (có thể làm song song với M2)

- [x] Schema Zod (`VerifyMethod`, `TaskType`, `Rubric`, `Playbook`) theo mục 10 của plan
- [x] 3 playbook: `dev-leetcode`, `dev-ai-oss`, `student-exam` (có rubric cho `ai_image` và `ai_text`)
- [x] Test: mọi playbook parse được; mọi `taskType` có ít nhất 1 verifier tự động; mọi `rubricId` được tham chiếu đều tồn tại

**Ghi chú (kết quả M3):** "Verifier tự động" là verifier không cần AI chấm (decisions 22/12/2026). Việc phát sinh:
- M6: ghép domain user khai báo khi upload tài liệu vào `allowedDomains` của `student-exam`; hiện tên và mẫu mục tiêu theo ngôn ngữ của user (`{ vi, en }`).
- M8: cài đủ 5 nguồn trong `SourceId`; prompt dùng `description` và `effortModel` (tiếng Anh) nhưng output theo ngôn ngữ của user.
- M9: giá trị mặc định của verifier lấy từ `VERIFIER_DEFAULTS`; grader dùng `passHint` của rubric; quiz đạt khi số câu đúng ≥ `minCorrect`; mã phiên của `ai_image` kiểm tra trước khi chấm rubric.
- M9: khi API LeetCode hỏng, plan §12 chuyển sang `quiz` + `ai_text`, nhưng `dev-leetcode` chưa có rubric cho đường này. Cần thêm rubric (hoặc `fallbackVerify` trong `TaskType`) bằng một version playbook mới.
- M9: nếu `github_commit` cho AI đọc diff thì tách thành một bước AI riêng, để `github_commit` vẫn là verifier không dùng AI (Q2) và phần AI chấm được khiếu nại (`APL-03`).
- M8: `GeneratedTask.timeboxMin` và số câu quiz dùng `TASK_LIMITS` trong `packages/config`.

---

## M4 — Database

**Phụ thuộc:** M2a (để khớp kiểu dữ liệu)

- [x] Migrations cho toàn bộ bảng ở mục 17 của plan (v0.5, gồm `day_plans`, `protected_blocks`, `timezone_changes`, `notifications`; mọi bảng dữ liệu user có `user_id`)
- [x] Ràng buộc DB: unique `(contract_id, date)` trên `day_plans`; unique `(contract_id, kind)` cho `last_warning` trên `notifications`; tối đa 1 hợp đồng `active` mỗi user; trên `violations`, unique cho `late_start` theo khung giờ và cho `heartbeat_gap` theo khoảng mất
- [x] RLS cho mọi bảng có dữ liệu user; bảng `quizzes` không có policy đọc cho client
- [x] Seed dữ liệu dev; sinh type vào `packages/db`
- [x] Test RLS trên Supabase local: user A không đọc hoặc ghi được dữ liệu của user B

**Ghi chú (từ M2b):** thêm `sessions.overtime_at`; `notifications.dedupe_key` với unique `(user_id, kind, dedupe_key)`; `debt_ledger.reason` có thêm `appeal`; `submissions.verifier` là verifier trượt đầu tiên; core định danh lần nộp bằng `(task_id, attempt_no)` nên `appeals` cần map sang `submission_id`.

**Ghi chú (kết quả M4):** client chỉ đọc dòng của mình; mọi thao tác ghi đi qua API (decisions 22/12/2026). pgTAP chạy trên CI (job `db`). Việc phát sinh:
- M5: trigger tạo `profiles` khi đăng ký; RLS hiện chặn mọi thao tác ghi, nên sửa hồ sơ (tên, múi giờ qua `TZ-*`) phải đi qua API. Hàm mới trong `public` không còn quyền `EXECUTE` mặc định: hàm nào client cần gọi phải `grant` rõ ràng, và test pgTAP cấm `security definer` trong `public` (đặt trigger trong schema riêng).
- M5/M15: xóa tài khoản phải xóa cả file trong storage (cascade của `auth.users` chỉ xóa dòng).
- M12: `recordOffTask` không idempotent; extension gửi kèm id sự kiện để API lọc trùng trước khi ghi `violations`.
- M6/M9: upload tài liệu và ảnh bài nộp bằng signed upload URL vào bucket `materials`/`submissions`, đường dẫn `<user_id>/…`.
- M8/M10: mapper dòng DB sang kiểu core (`change_group` tương ứng `group`; `appeals.submission_id` tương ứng `(taskId, attemptNo)`; danh sách đen = preset mở rộng + `custom_domains`).
- Bảng mới về sau phải tự `grant select` và tạo policy (default privileges đã bị thu hồi); test RLS sẽ báo nếu quên bật RLS.

---

## M5 — Auth, khung ứng dụng, i18n

**Phụ thuộc:** M4

- [x] Supabase Auth: magic link email (GitHub, Google: code và cấu hình sẵn, chờ OAuth app, xem ghi chú)
- [x] Layout web, routing, trạng thái đăng nhập
- [x] i18n vi/en (key dùng chung với `packages/voice`); mặc định vi
- [x] Xác nhận đủ 18 tuổi; hồ sơ tự nhận múi giờ (cho sửa)

**Ghi chú (kết quả M5):** luật `PROF-01/02` (rules-spec v3.3); hồ sơ tạo bằng trigger trong schema `private`; API `GET /me`, `PUT /me/profile`; web có `/`, `/login`, `/setup`, `/app`. Đã chạy thử trọn luồng magic link với Supabase local (email trong Mailpit `http://127.0.0.1:54524`).

**Việc user cần làm để bật GitHub và Google** (code và cấu hình đã có sẵn):
1. GitHub → Settings → Developer settings → OAuth Apps → New: callback `http://127.0.0.1:54521/auth/v1/callback` (local) và `https://<project>.supabase.co/auth/v1/callback` (cloud).
2. Google Cloud Console → Credentials → OAuth client ID (Web application): cùng callback như trên.
3. Local: đặt `SUPABASE_AUTH_EXTERNAL_GITHUB_CLIENT_ID`, `SUPABASE_AUTH_EXTERNAL_GITHUB_SECRET`, `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID`, `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET` trong `supabase/.env` (gitignore), đổi `enabled` thành `true` trong `supabase/config.jsonc`, `pnpm db:stop && pnpm db:start`. Cloud: nhập trong Dashboard → Authentication → Providers.
4. Web: `VITE_AUTH_PROVIDERS=github,google`.

**Việc phát sinh:**
- M6: dùng `/setup` làm bước 1 của onboarding; thêm middleware `requireReady` ở API cho mọi route sau cổng vào (PROF-01 phía server).
- M13: endpoint đổi múi giờ khi có hợp đồng (`TZ-01`).
- M15: giới hạn số lần gọi AI theo user (bộ đếm theo ngày; `round` của bước mục tiêu chỉ là gợi ý, không phải giới hạn chi phí); thay bản nháp hợp đồng trong một transaction (hàm SQL gọi từ API);
- M15: test E2E Playwright cho luồng đăng nhập; xóa file storage khi xóa tài khoản; khi triển khai cloud: bật "Confirm email", whitelist redirect đúng URL `https://<app>/app` (không wildcard), cân nhắc tắt đăng ký bằng mật khẩu (app chỉ dùng magic link/OAuth), SMTP riêng (mặc định chỉ khoảng 2 email/giờ).

---

## M6 — Onboarding phần 1 (bước 1–4)

**Phụ thuộc:** M3, M5

Chia làm **M6a** (`packages/ai`, hợp đồng nháp, chọn playbook, bước 2), **M6b** (xác nhận mục tiêu, bước 3) và **M6c** (bước 4), mỗi phần một PR (decisions 25 và 26/12/2026).

- [x] Bước 1: cổng vào, nói rõ app căng (làm ở M5: `/` và `/setup`)
- [x] Bước 2: chuẩn hóa mục tiêu qua `packages/ai` (Zod), hỏi lại khi mơ hồ (M6a)
- [x] Bước 3: kết nối LeetCode (xác minh qua `aboutMe` theo kết quả S1), GitHub; upload PDF → trích dàn ý; dựng lộ trình theo tuần (M6b)
- [x] Bước 4: bài kiểm tra đầu vào theo `placement` của playbook, lưu thành `assessment` (M6c)

**Ghi chú (kết quả M6a):** `packages/ai` có chuỗi dự phòng với timeout và chế độ `interactive`; hợp đồng nháp; `/onboarding` (chọn playbook) và `/onboarding/goal`; `ONB-01/02` trong core. Chạy tay với Gemini thật: Flash đang quá tải (121 giây hoặc 503), chế độ `interactive` chuyển sang Flash-Lite sau 20 giây. Flash-Lite đôi khi hiểu sai ý (ví dụ "8/10 điểm" thành "8/10 chương"); cân nhắc đưa Flash-Lite lên đầu cho bước tương tác hoặc thêm bước user xác nhận/sửa mục tiêu ở M6b.

**Ghi chú (kết quả M6b):** user xem và sửa mục tiêu trước khi chốt (`ONB-03`); trang `/onboarding/sources` với LeetCode (mã trong `aboutMe`), GitHub, PDF và lộ trình theo tuần (`ONB-04` đến `ONB-06`). Đã chạy tay với Gemini, LeetCode và Supabase local: PDF hỏng, PDF 60 trang (26 giây), lộ trình 4 tuần (26 giây), đổi hướng thì file cũ bị xóa, username LeetCode không tồn tại, mã chưa có trong hồ sơ. **Chưa chạy tay:** liên kết GitHub (chưa có OAuth app) và xác minh LeetCode thành công (cần dán mã vào một tài khoản thật).

**Ghi chú (kết quả M6c):** trang `/onboarding/placement` có hai dạng: quiz do AI soạn (`ONB-08`, `ONB-09`) và thống kê LeetCode kèm một bài easy có giờ (`ONB-10`). Chạy tay với AI và LeetCode thật: ra đề trong 2–6 giây, tải lại trang giữ câu trả lời, hết giờ tự nộp, bài quá hạn phải làm đề mới, chốt lại mục tiêu thì xóa kết quả. Kết nối LeetCode và GitHub được giả lập trong DB local. **Chưa chạy tay:** AC đúng hạn bằng tài khoản thật. Trong buổi chạy, Gemini 3.8 Flash hỏng 6/6 lần gọi thử; Flash-Lite đôi lúc trả 503 nên được thử lại 2 lần. Đã đổi thứ tự model cho các bước tương tác ở đầu M7 (decisions 26/12/2026).

**Chuyển sang sau:**

- M7: khi ký, chép `level` từ `assessments.result` sang `contracts.level`; bước `schedule` hiện dừng ở trang kết quả bài đầu vào.
- ~~M7: quyết định user có được khai báo site đang bị chặn làm domain tài liệu hay không.~~ Đã chốt 26/12/2026: không; danh sách chặn thắng domain tài liệu.
- M8: Gemini Helium và 3.8 Flash chỉ có 20 lượt/ngày cho cả project ở gói free (đo 26/12/2026). Soạn kế hoạch ban đêm phải tính theo Flash-Lite: 3.1 và 3.5 Flash-Lite mỗi model 500 lượt/ngày và 15 lượt/phút (AI Studio, 27/12/2026), dùng chung cho onboarding, soạn task và chấm bài. Đo thêm Gemma 4 31B (14.400 lượt/ngày, 30 lượt/phút, 16K token/phút) làm dự phòng.
- M9: API công khai của GitHub giới hạn 60 lượt/giờ theo IP, mà IP của Workers dùng chung; cân nhắc token phía server.
- M15: đọc PDF có thể vượt giới hạn CPU của Workers gói free. Không dùng gói trả phí (decision 27/12/2026), nên phải đo trên Workers thật và đổi cách đọc nếu vượt (ví dụ trích chữ ngay trong trình duyệt); dọn file mồ côi khi upload xong sau lúc bản nháp đã đổi.

---

## M7 — Onboarding phần 2 (bước 5–8)

**Phụ thuộc:** M6, M2b

Chia làm **M7a** (bước 5 và 6) và **M7b** (bước 7 và 8), mỗi phần một PR (decisions 26/12/2026).

- [x] Bước 5: UI khung giờ theo tuần và các giờ không được đụng tới; validate theo `QUOTA-03`, `QUOTA-10` đến `QUOTA-13`, `FEAS-04`, `FEAS-05`, `FEAS-08`
- [x] Bước 6: kiểm tra khả thi (AI ước tính + `FEAS-*`)
- [x] Bước 7: preset chặn, chế độ danh sách đen/trắng; kiểm tra đã cài extension và bật incognito (tạm dùng cờ giả lập cho đến M11)
- [x] Bước 8: tóm tắt, gõ câu cam kết, ký hợp đồng

**Ghi chú (kết quả M7a):** trang `/onboarding/schedule` lưu lịch, ước tính giờ cần và cho lùi hạn (`ONB-11` đến `ONB-13`). Migration chạy qua pgTAP trên CI; trang được thử trong jsdom. Đã chạy tay ngày 27/12/2026 với DB local và Gemini thật (playbook Ôn thi): lịch thiếu giờ, lùi hạn, lịch đè giờ ngủ, dòng chưa chọn ngày, tải lại trang.


**Ghi chú (kết quả M7b):** trang `/onboarding/blocking` và `/onboarding/sign` (`ONB-14` đến `ONB-17`). Ký xong có hợp đồng `active` và dòng `day_plans` của ngày mai. Test trong jsdom chạy router và trang thật. Đã chạy tay ngày 27/12/2026 với DB local: site học bị danh sách chặn đóng, domain sai, câu cam kết sai, hợp đồng đổi sau khi mở trang, ký, quay lại onboarding sau khi ký, thiếu extension. Cờ `DEV_FAKE_EXTENSION=true` trong `apps/api/.dev.vars` giả lập extension.

- M8: domain của tài liệu phải qua `studyDomains` trước khi ghép vào `allowedDomains` (`ONB-15`). Trang `/app` chưa có nội dung cho hợp đồng đang chạy.
- M11: extension ghi `devices` (gồm quyền chạy ẩn danh), rồi bỏ cờ giả lập. `ALWAYS_ALLOW` phải gồm domain đăng nhập, vì user có thể chặn `google.com` hoặc `github.com`. Preset lớn thêm có thể trùng danh sách trắng của hợp đồng đang chạy: cần quy tắc ưu tiên.

---

## M8 — Task engine

**Phụ thuộc:** M3, M4, M0-S3

- [x] Candidate pools: LeetCode, Hugging Face, GitHub, tài liệu user; job `refresh-pools` (cache dùng chung)
- [x] Prompt planner (có version), schema `DayPlan`, kiểm tra `candidateId`
- [x] Chuỗi dự phòng: Gemini Flash → Flash-Lite → OpenRouter `:free` → task mẫu
- [x] Job `rollover-day` (cron 5 phút, state machine trên `day_plans`: quyết toán rồi lập kế hoạch, theo `PLAN-*`), rải lời gọi LLM trong `PLAN_SPREAD_MIN` phút; ghi snapshot vào `day_plans`; xếp task vào khung giờ theo `QUOTA-*`
- [x] Job `plan-guard` sinh task mẫu khi khung giờ sắp bắt đầu mà chưa có kế hoạch (`PLAN-04`)
- [x] Test với LLM giả lập: output sai schema, ID lạ, mọi provider lỗi đều vẫn ra đủ task

**Ghi chú (từ M0):**
- Chuỗi dự phòng theo S3: retry có backoff khi Flash trả 503; Gemini 3.x dùng `thinkingLevel: "low"`; validator kiểm tra đúng ngôn ngữ (tiếng Việt phải có dấu); prompt cấm lộ lời giải.
- `rollover-day`: không đặt luật quyết toán trong SQL. Dùng hàm SQL chỉ nạp và ghi dữ liệu theo lô (không có logic nghiệp vụ), gọi core cho từng user. Đo CPU time và số subrequest trên Workers thật, chạy cron thật 30 phút, rồi chốt kích thước lô.
- Đo giới hạn RPD của Gemini free tier (AI Studio) để ước tính số user gánh được.

**Ghi chú (sau khi làm M8):**
- Mọi chỗ ghi trạng thái hợp đồng (bắt đầu, nộp, khiếu nại, đổi luật…) phải tăng `contracts.revision`, nếu không cron có thể ghi đè. M9 làm phần này cho các route của task.
- Chưa đo được CPU và số subrequest trên Workers thật, chưa chạy cron thật 30 phút: cần deploy, chuyển sang M15. Kích thước lô hiện tại (`BATCH`) tính theo giới hạn 50 subrequest của gói free.
- Chưa thử hai transaction chồng nhau thật sự; mới kiểm tra `revision` bằng pgTAP tuần tự.

---

## M9 — Verifiers

**Phụ thuộc:** M8

- [x] `leetcode_ac` (theo phương án của S1), `github_commit`
- [x] `quiz`: sinh, lưu đáp án ở server, giới hạn thời gian mỗi câu, bộ mới cho lần thử lại
- [x] `ai_text`: prompt grader + rubric, giới hạn ký tự dán (editor ghi nhận thao tác dán làm ở M10)
- [x] `ai_image`: mã phiên viết tay, grader đọc mã mà không được biết mã đúng (chụp bằng camera làm ở M10)
- [x] Test bằng fixture cho từng verifier

**Kết quả (27/12/2026):** luật `VER-01` đến `VER-14`, `APL-08` (rules-spec v3.10); API `/tasks/:id/*`; cron `grade-sweep`. Đã chạy thật với DB local và Gemini gói free: bài viết gian lận trượt, bài tốt đạt, ảnh sai mã trượt, ảnh rỗng ruột trượt `UNREADABLE`, phúc khảo bằng model khác, bài bỏ dở được cron chấm nốt. Đọc commit thật từ một repo công khai. Chưa thử với tài khoản LeetCode thật.

**Ghi chú cho milestone sau:** M10: thu nhỏ ảnh dưới 300 KB và bỏ dữ liệu vị trí trước khi tải lên. M12: hủy phiên thì task về `scheduled`, code đã tính lại mốc bằng chứng từ lần bắt đầu mới. M15: xóa ảnh không được nộp, đo CPU trên Workers thật, đặt `GITHUB_TOKEN` khi deploy.

**Ghi chú (từ M0):** `leetcode_ac` chạy ở server với query `recentAcSubmissionList` (S1). Đo độ trễ từ lúc AC đến lúc xuất hiện trong danh sách, và độ trễ của `aboutMe` sau khi sửa, để đặt thời gian poll và timeout.

---

## M10 — Luồng làm task trên web

**Phụ thuộc:** M9, M2b

- [x] Danh sách hôm nay (nợ xếp đầu), bắt đầu, nộp, quiz, khiếu nại
- [x] Trang nợ và hồ sơ kỷ luật
- [x] API gọi core cho mọi luật; không có logic nghiệp vụ trong route handler

**Kết quả (27/12/2026):** luật `BOARD-01` đến `BOARD-07` (rules-spec v3.11); API `GET /me/state`, `GET /me/record`; trang `/app`, `/app/tasks/:id`, `/app/record`. Đã chạy thật trên trình duyệt với Gemini gói free: bài viết đạt, quiz tiếp tục sau khi tải lại trang và tự gửi câu đã chọn khi hết giờ, ảnh 5,5 MB thu còn 194 KB, trượt hai lượt thành nợ và có order thay thế, khiếu nại thua, phiên quá giờ. Chưa thử chụp bằng điện thoại thật và chưa thử với tài khoản LeetCode thật.

**Ghi chú cho milestone sau:** M11: `/me/state` là dữ liệu cho trang web, extension cần bản chụp riêng để tính offline. M13: mở khẩn cấp, ngày nghỉ và đổi hợp đồng chưa có trên web. M14: user không còn hợp đồng `active` chưa mở được trang hồ sơ, dù API vẫn trả về. Câu `why` do AI viết đôi khi lộ chữ kỹ thuật ("matching candidate …"), cần sửa prompt lập kế hoạch.

---

## M11 — Extension: lõi

**Phụ thuộc:** M10, M0-S2

- [x] Kết nối qua `externally_connectable`: mỗi trình duyệt có mã thiết bị riêng, không dùng chung phiên đăng nhập
- [x] Đồng bộ trạng thái (`POST /ext/sync` + `chrome.alarms`), cache để chạy offline
- [x] Gọi `computeEnforcement` từ core; rule DNR cho danh sách đen/trắng
- [x] Trang chặn: task hiện tại, nợ, giờ hết khóa, đường tới trang mở khẩn cấp (`/app/unlock` trên web)
- [x] Đếm ngân sách giải trí (`ENF-12`)

**Ghi chú:** `ALWAYS_ALLOW` (`packages/config/blocking.ts`) chuyển từ M1 sang đây vì phụ thuộc origin theo môi trường (decisions 2026-12-06).

**Kết quả (27/12/2026):** luật `EXT-01` đến `EXT-10`, `EMG-11` (rules-spec v3.12). Bản build được thử trong Chromium thật (`pnpm --filter extension e2e`, 11 test, có job CI) và chạy với web, API, DB local thật: kết nối, chặn, yêu cầu mở khẩn cấp, mở, khóa lại. Đã bỏ `DEV_FAKE_EXTENSION`.

**Ghi chú cho milestone sau:**
- Trong cửa sổ ẩn danh trang vẫn bị khóa, nhưng Chrome hiện trang lỗi của nó thay cho trang chặn (decisions 27/12/2026).
- M13: trang mở khẩn cấp hiện giờ theo múi giờ của hồ sơ; khi có đổi múi giờ thì phải trả `tz` của ngày từ `/unlock/emergency`.
- Mọi bản sau của `/ext/sync` không được thêm giá trị enum mới mà không đổi phiên bản đường dẫn, vì extension cũ sẽ không đọc được.
- M12: `devices.last_sync_at` dùng làm heartbeat. Web chưa nhắc khi trình duyệt không có extension. User khác đăng nhập trên cùng trình duyệt thì extension chuyển sang user đó; với user trước, đó là mất heartbeat.
- Khởi động lại Chrome lúc mất mạng: vẫn khóa đúng (có test e2e).
- M15: bản phát hành phải báo lỗi khi thiếu `VITE_APP_ORIGIN`, `VITE_API_ORIGIN`, `VITE_SUPABASE_URL`; bỏ `key` khỏi manifest khi đưa lên store và đặt `VITE_EXTENSION_ID` cho web; hướng dẫn cài ở bước 7.

---

## M12 — Extension: phiên làm và tín hiệu

**Phụ thuộc:** M11

- [x] Theo dõi tab trong phiên: lạc đề là domain trong danh sách đen, quyết định trên máy (`SIG-01`); bỏ Gemini Nano và phân loại phía server (decisions 27/12/2026)
- [x] Gửi lần lạc đề kèm `/ext/sync`; mỗi lần đồng bộ (5 phút) là một heartbeat, mất quá lâu trong khung giờ thì ghi vi phạm
- [x] Thông báo bằng template của `packages/voice`
- [x] `setUninstallURL` với token; kiểm tra incognito; bước 7 của onboarding (đã nối ở M11), web báo khi trình duyệt thiếu extension

**Ghi chú (từ M0):** Kiểm tra trong Chrome thật: rule động còn sau khi khởi động lại Chrome, hành vi ở incognito, chế độ trắng không chặn `chrome://` và Chrome Web Store. Gemini Nano (S4) là tùy chọn; luôn có phân loại phía server.

**Kết quả (27/12/2026):** luật `SIG-01` đến `SIG-10`, `BOARD-08` (rules-spec v3.13). Thử trong Chromium thật (`pnpm --filter extension e2e`, 15 test, có cả gỡ extension) và chạy với web, API, DB local thật: ba lần lạc đề hủy phiên, ghi `heartbeat_gap`, thông báo, trang gỡ.

**Ghi chú cho milestone sau:**
- M13: cron ghi `late_start` và `heartbeat_gap` (cùng khóa duy nhất với `/ext/sync`: `gap_started_at` là heartbeat cuối). Extension đã hiện thông báo "tính vi phạm" ở phút 30, dòng trong DB do cron ghi.
- M15: phát hành API trước, extension sau: API cũ từ chối thân request mới của `/ext/sync`.
- M14: trang `/exit` đọc token ở phần sau dấu `#` (`devices.uninstall_token_hash`, SHA-256). Kết thúc hợp đồng trên web thì phải gọi `extension.sync()` để gỡ rule và thôi thông báo ngay.

---

## M13 — Jobs và luật end-to-end

**Phụ thuộc:** M12

**Tách làm hai PR:** M13a (job và hàng đợi) và M13b (endpoint và trang web).

- [x] Nối phần quyết toán của `rollover-day` với core (`SETTLE-*`, `BANK-*`, `STREAK-*`); các job `apply-changes`, `heartbeat-watchdog`; tất cả idempotent
- [x] Outbox `notifications` và bộ lọc thông báo (`EXIT-04`, `EXIT-06`)
- [x] Endpoint mở khẩn cấp, ngày nghỉ, ngày ốm, phiên nhốt, sửa hợp đồng, đổi múi giờ
- [x] UI tương ứng trên web
- [x] Chạy thật các trang này với DB, Worker và extension: bằng E2E của M15a trong CI, không phải trên máy (Docker bị treo đêm 27/12/2026)

**Kết quả M13a (27/12/2026):** luật `JOB-01` đến `JOB-07` (rules-spec v3.14). Giả lập 13 ngày với store và DB thật ở hai múi giờ (có ngày đổi giờ mùa hè), mỗi job chạy hai bản cùng lúc: nợ, hai lần phá sản, streak, thay đổi hợp đồng, mất tín hiệu, bỏ cuộc với đúng một email chờ gửi.

**Kết quả M13b (27/12/2026):** luật `TERM-01` đến `TERM-10`, `CHG-12`, `REST-11`, `TZ-08` (rules-spec v3.15). Trang `/app/contract` và `/app/time-off`, câu hỏi đổi múi giờ.

**Ghi chú cho milestone sau:** M14 gửi các dòng `pending` trong `notifications` và lọc lại lúc gửi. Cron 5 phút đã dùng hết subrequest, việc mới phải vào cron mỗi giờ (`7 * * * *`) hoặc cron chấm bài.

---

## M14 — Báo cáo và thoát

**Phụ thuộc:** M13

Chia hai PR: **M14a** thoát và gửi email, **M14b** báo cáo tuần, dự báo, gương thời gian.

- [x] Báo cáo tuần, dự báo, gương thời gian (M14b)
- [x] Tích hợp dịch vụ email (M14a)
- [x] Ba luồng thoát (`EXIT-*`, `HB-02`), dùng outbox và bộ lọc thông báo đã làm ở M13 (M14a)
- [x] Chạy thật M14a và M14b với DB, Worker và extension: bằng E2E của M15a trong CI, không phải trên máy (Docker bị treo đêm 27/12/2026)
- [ ] Gửi thử một email thật (cần tài khoản Resend miễn phí, `EMAIL_API_KEY` và `EMAIL_FROM`)

**Kết quả M14a (27/12/2026):** luật `OUT-01` đến `OUT-11` (rules-spec v3.16). Trang `/app/end` và `/exit`, email last warning gửi trong cron mỗi giờ. Hồ sơ xem được cả khi không có hợp đồng.

**Kết quả M14b (27/12/2026):** luật `REP-01` đến `REP-08` (rules-spec v3.17). Trang `/app/report`; báo cáo lập trong cron mỗi giờ, sau khi Chủ nhật được quyết toán. Chỉ lưu số, không dùng AI.

---

## M15 — Hoàn thiện và phát hành

**Phụ thuộc:** M14

- [x] Privacy policy, luồng xóa tài khoản (M15b: `/privacy`, `/account`, luật `ACC-01` đến `ACC-06`; job hằng ngày dọn file không còn dòng nào trỏ tới)
- [ ] Sentry, PostHog: chưa làm. Cả hai là bên nhận dữ liệu mới, trái với trang quyền riêng tư hiện tại và cần tài khoản, nên chờ chủ dự án quyết định. Tạm thời dùng log của Workers và SQL (`docs/deploy.md` mục 6)
- [x] Bản phát hành (M15c): build từ chối địa chỉ của máy dev, header bảo mật, cấu hình host web miễn phí, hướng dẫn cài extension ở bước 7, giới hạn lần gọi AI trong onboarding (`ONB-18`), `docs/deploy.md`
- [ ] Deploy thật theo `docs/deploy.md` (cần tài khoản của chủ dự án)
- [x] E2E Playwright: onboarding → làm task → quyết toán → nợ → trả nợ (M15a, job `stack` trong CI; thêm: khóa trong khung giờ, mở khẩn cấp, sửa hợp đồng, ngày nghỉ, ngày ốm, đổi múi giờ, tự khóa, báo cáo tuần, phá sản, ba cách kết thúc hợp đồng)
- [ ] Hồ sơ Chrome Web Store: đã viết mô tả, giải trình quyền và khai báo dữ liệu trong `docs/store-listing.md`; còn ảnh chụp và phí đăng ký (chủ dự án quyết định)
- [ ] Tự dùng 14 ngày với hợp đồng thật; chỉnh prompt, rubric, ngưỡng; ghi kết quả vào `docs/dogfood.md`

**Hoàn thành khi:** đạt toàn bộ tiêu chí hoàn thành MVP ở mục 21 của plan.
