# M3 — Playbooks — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `packages/playbooks` có schema Zod (`VerifyMethod`, `TaskType`, `Rubric`, `Playbook`) theo plan §10 và 3 playbook MVP (`dev-leetcode`, `dev-ai-oss`, `student-exam`), kèm test bảo đảm mọi playbook parse được, mọi `taskType` có verifier tự động và mọi `rubricId` đều tồn tại.

**Architecture:** Playbook là dữ liệu viết bằng code, có version, DB chỉ lưu `slug` + `version` (plan §10). Mỗi playbook được viết dưới dạng *input* của schema rồi parse một lần khi nạp module. Nhờ vậy giá trị mặc định (`secondsPerQuestion`, `minChangedLines`, …) được điền đúng một chỗ, và playbook sai thì lỗi ngay lúc import (test bắt được). Registry tra theo `(slug, version)`. Package thuần dữ liệu và schema, không I/O.

**Tech Stack:** TypeScript, Zod 4 (thư viện đã chọn; spike S3 dùng 4.6.7), Vitest.

**Spec:** `docs/plan.md` §10 (schema, ví dụ), §11 (`GeneratedTask.timeboxMin` 5–90), §12 (verifier), §14 (giọng Chef không áp vào playbook); `docs/milestones.md` M3; `docs/rules-spec.md` §10 (`ATT-04`), §14 (`APL-03`: verifier nào khiếu nại được).

## Global Constraints

- Named export, TypeScript strict, không `any`.
- Hằng số luật chỉ ở `packages/config` (CLAUDE.md luật 3): giá trị mặc định của verifier chuyển sang config.
- Chuỗi hiển thị cho user đi qua i18n vi/en (xem Q1).
- Tên trung tính, không ẩn dụ bếp.
- Xong khi `pnpm typecheck && pnpm lint && pnpm test` xanh.
- Nhánh `m3-playbooks`, Conventional Commits, mở PR.

## Câu hỏi cần chốt (đề xuất trong ngoặc)

| # | Chỗ mơ hồ | Đề xuất |
|---|---|---|
| Q1 | `name`, `goalTemplates.label/metric/example` hiện ra ở onboarding (chuỗi cho user) nhưng plan §10 để kiểu `z.string()`. CLAUDE.md bắt mọi chuỗi cho user qua i18n vi/en | Các field hiện cho user có kiểu `{ vi: string; en: string }` ngay trong playbook, để playbook tự chứa đủ và thêm role mới không phải sửa file i18n của web. Các field chỉ dành cho AI (`description` của task type, `effortModel`, `passHint` của rubric) viết **tiếng Anh**, vì đó là đầu vào prompt có version ở M8; output cho user vẫn theo ngôn ngữ của user |
| Q2 | Milestone ghi "mọi `taskType` có ít nhất 1 verifier **tự động**" nhưng không định nghĩa | "Tự động" = **không cần AI chấm**: `leetcode_ac`, `github_commit`, `codeforces_ac`, `quiz`. `ai_text`, `ai_image`, `ai_audio` là verifier do AI chấm (cũng chính là tập khiếu nại được ở `APL-03`). Mục đích: không task nào chỉ dựa vào phán đoán của AI |
| Q3 | Nội dung cụ thể của 3 playbook (plan chỉ có ví dụ rút gọn) | Như bảng "Nội dung playbook" bên dưới. Bạn sửa thoải mái: đây là dữ liệu sản phẩm, không phải luật |

## Quyết định mình tự đưa ra

| # | Quyết định | Giá nếu sai |
|---|---|---|
| R1 | Giá trị mặc định của verifier (`QUIZ_SECONDS_PER_QUESTION = 45`, `AI_TEXT_MAX_PASTE_CHARS = 40`, `GITHUB_MIN_CHANGED_LINES = 10`) và hai tập phân loại (`APPEALABLE_VERIFIERS` đã có, thêm `AUTOMATIC_VERIFIERS`) nằm trong `packages/config/src/verifiers.ts` | Không có |
| R2 | `source` là enum đóng: `leetcode_pool`, `review_queue`, `hf_models`, `github_repos`, `user_materials`. M8 phải cài đủ từng nguồn | Thêm nguồn mới phải sửa enum (chủ ý) |
| R3 | Kiểm tra thêm ngoài plan: `timeboxMin` là `[a, b]` với `5 ≤ a ≤ b ≤ 90` (khớp `GeneratedTask`); `passRatio ∈ (0, 1]`; trọng số tiêu chí của rubric cộng đúng 100; `passScore ∈ [0, 100]`; id của task type, id rubric và tên tiêu chí không trùng; `allowedDomains` là hostname chữ thường (không scheme, không path); `tasksPerHour > 0`; verifier `leetcode_ac` cần `connections` có `leetcode`, `github_commit` cần `github` | Một playbook hợp lý bị từ chối thì nới kiểm tra |
| R4 | Playbook MVP không được dùng verifier Phase 2 (`codeforces_ac`, `ai_audio`) hay connection `codeforces`. Schema vẫn giữ chúng như plan | Không có |
| R5 | `allowedDomains` của `student-exam` để rỗng: domain do user khai báo khi upload tài liệu được ghép thêm lúc chạy (M6, M8) | Không có |
| R6 | Registry: `PLAYBOOKS` (mọi phiên bản đã parse), `getPlaybook(slug, version)` trả `undefined` nếu không có, `latestPlaybook(slug)`. Phiên bản cũ giữ nguyên trong code để hợp đồng cũ vẫn đọc được | Không có |
| R7 | Kiểu dùng khi viết playbook là `z.input<typeof Playbook>`; kiểu export là `z.output` (đã điền mặc định) | Không có |

## Nội dung playbook (Q3)

Mô tả task type viết tiếng Anh (cho planner); tên và mẫu mục tiêu có cả vi và en.

**`dev-leetcode` v1** (role `developer`, connections `leetcode`, không nhận tài liệu, placement `api_stats` 10 phút, `tasksPerHour` 2)
- Mẫu mục tiêu:
  - "Chuẩn bị phỏng vấn": tỷ lệ giải bài medium trong 35 phút, ví dụ "70% medium trước 15/03".
  - "Phủ chủ đề": số tag đạt mức thành thạo, ví dụ "12/15 tag trước 30/04".
- `lc_solve`: giải 1 bài theo tag còn yếu. Nguồn `leetcode_pool`. Verifier `leetcode_ac` rồi `quiz` (3 câu, đạt 0,67). Timebox 20–45 phút. Domain `leetcode.com`.
- `lc_review`: giải lại bài cũ đến hạn ôn. Nguồn `review_queue`. Verifier `leetcode_ac`. Timebox 15–30 phút. Domain `leetcode.com`.

**`dev-ai-oss` v1** (role `developer`, connections `github`, không nhận tài liệu, placement `quiz` 10 phút, `tasksPerHour` 1)
- Mẫu mục tiêu:
  - "Theo kịp AI mã nguồn mở": số model hoặc repo đã thử và ghi chú, ví dụ "40 ghi chú trước 31/03".
- `oss_model_try`: chạy thử một model mới trên Hugging Face, ghi chú kết quả vào repo learning-log. Nguồn `hf_models`. Verifier `github_commit` (`pathGlob` `notes/**`, ít nhất 10 dòng) rồi `quiz` (3 câu, đạt 0,67). Timebox 30–60 phút. Domain `huggingface.co`, `github.com`, `colab.research.google.com`.
- `oss_repo_read`: đọc một repo AI đang nổi, ghi chú kiến trúc và cách dùng. Nguồn `github_repos`. Verifier giống `oss_model_try`. Timebox 30–60 phút. Domain `github.com`.

**`student-exam` v1** (role `student`, không connection, nhận tài liệu, placement `quiz` 15 phút, `tasksPerHour` 1)
- Mẫu mục tiêu:
  - "Ôn thi": số chương đã ôn xong, ví dụ "8/10 chương trước kỳ thi 20/01".
- `exam_practice`: giải bài tập trên giấy theo chương và trang của tài liệu. Nguồn `user_materials`. Verifier `ai_image` (rubric `handwritten_solution`, cần mã phiên) rồi `quiz` (3 câu, đạt 0,67). Timebox 25–60 phút.
- `exam_explain`: tự giải thích một khái niệm bằng lời của mình. Nguồn `user_materials`. Verifier `ai_text` (rubric `concept_explanation`, ít nhất 150 từ) rồi `quiz` (3 câu, đạt 0,67). Timebox 20–45 phút.
- `exam_recall`: quiz ôn nhanh. Nguồn `user_materials`. Verifier `quiz` (5 câu, đạt 0,8). Timebox 10–20 phút.
- Rubric:
  - `handwritten_solution`, đạt từ 70 điểm: đáp số đúng 40; các bước lập luận hợp lệ và đầy đủ 40; đọc được và có mã phiên đúng 20.
  - `concept_explanation`, đạt từ 70 điểm: đúng về kiến thức 50; dùng lời của mình và có ví dụ 30; mạch lạc 20.

## Review Focus

1. **Giá trị mặc định đi qua parse:** playbook viết thiếu `secondsPerQuestion` thì bản export có 45. Test ở Task 2.
2. **Playbook sai phải lỗi ngay lúc import**, không lỗi ngầm lúc chạy. Test ở Task 2.
3. **`rubricId` trỏ tới rubric không tồn tại** (gõ sai id). Test ở Task 1 (schema) và Task 2 (3 playbook).
4. **Verifier cần connection mà playbook không khai báo.** Test ở Task 1.
5. **Đổi playbook làm hỏng hợp đồng cũ:** `getPlaybook(slug, version)` vẫn trả đúng phiên bản cũ. Test ở Task 2.

---

## File Structure

```
packages/config/src/verifiers.ts          # + VERIFIER_DEFAULTS, AUTOMATIC_VERIFIERS (R1)
packages/playbooks/
  package.json                            # + zod, @repo/config
  src/
    schema.ts                             # LocalizedText, SourceId, VerifyMethod, TaskType, Rubric, Playbook (+ R3)
    schema.test.ts
    playbooks/dev-leetcode.ts
    playbooks/dev-ai-oss.ts
    playbooks/student-exam.ts
    define.ts                             # definePlaybook
    registry.ts                           # PLAYBOOKS, getPlaybook, latestPlaybook
    playbooks.test.ts
    index.ts                              # public API (xóa placeholder PACKAGE)
```

---

### Task 1: Chốt spec, config, schema

**Files:** Modify `docs/plan.md` §10 (Q1, Q2, R2–R4), `docs/decisions.md`, `packages/config/src/verifiers.ts`, `packages/config/src/index.ts`, `packages/playbooks/package.json`. Create `packages/playbooks/src/schema.ts`, `schema.test.ts`.

**Interfaces (produces):**
- `LocalizedText = z.object({ vi: z.string().min(1), en: z.string().min(1) })`
- `SourceId = z.enum(["leetcode_pool", "review_queue", "hf_models", "github_repos", "user_materials"])`
- `VerifyMethod`, `TaskType`, `Rubric`, `Playbook` theo plan §10 với các thay đổi: `name` và field của `goalTemplates` dùng `LocalizedText`; `source: SourceId`; giá trị mặc định lấy từ `VERIFIER_DEFAULTS`; các kiểm tra R3 viết bằng `.superRefine` ở `Rubric` và `Playbook`.
- `type PlaybookInput = z.input<typeof Playbook>`; `type Playbook = z.output<typeof Playbook>`.
- `isAutomaticVerifier(m: VerifyMethod): boolean` (Q2, dùng `AUTOMATIC_VERIFIERS`).

- [ ] **Step 1:** Ghi Q1–Q3 và R1–R5 vào plan §10 và `decisions.md` (kèm lý do thêm `zod` vào playbooks). Commit `docs: settle M3 playbook questions`.
- [ ] **Step 2: Test RED** (`schema.test.ts`, mỗi kiểm tra một `it`, dùng một playbook mẫu hợp lệ rồi làm hỏng từng chỗ):
  - Defaults được điền: quiz → `secondsPerQuestion` 45; `ai_text` → `maxPasteChars` 40; `github_commit` → `minChangedLines` 10; `ai_image` → `requireSessionCode` true.
  - Bị từ chối:
    - `timeboxMin` là `[45, 20]`, `[3, 20]` hoặc `[20, 95]`;
    - `passRatio` 0 hoặc 1.2;
    - `questions` 1 hoặc 6;
    - tổng trọng số rubric khác 100;
    - `passScore` 101;
    - trùng id task type, trùng id rubric, trùng tên tiêu chí;
    - `rubricId` không tồn tại;
    - `allowedDomains` có `https://` hoặc `/path` hoặc chữ hoa;
    - `tasksPerHour` 0;
    - `leetcode_ac` khi không có connection `leetcode`; `github_commit` khi không có `github`;
    - `source` lạ;
    - `name` thiếu bản `en`.
  - `isAutomaticVerifier`: `quiz`, `leetcode_ac`, `github_commit` → true; `ai_text`, `ai_image` → false.
- [ ] **Step 3:** Cài đặt `schema.ts` và hằng số ở config. Chạy `pnpm --filter @repo/playbooks test` → PASS. Commit `feat(playbooks): playbook schema`.

### Task 2: Ba playbook MVP và registry

**Files:** Create `src/playbooks/*.ts`, `src/registry.ts`, `src/playbooks.test.ts`. Modify `src/index.ts` (xóa `PACKAGE` và test cũ của nó).

**Interfaces:**
- `definePlaybook(input: PlaybookInput): Playbook` — `Playbook.parse`, ném lỗi kèm `slug` nếu sai.
- `PLAYBOOKS: readonly Playbook[]`; `getPlaybook(slug: string, version: number): Playbook | undefined`; `latestPlaybook(slug: string): Playbook | undefined`.
- Export: `devLeetcode`, `devAiOss`, `studentExam`.

- [ ] **Step 1: Test RED** (`playbooks.test.ts`):
  - Có đúng 3 slug `dev-leetcode`, `dev-ai-oss`, `student-exam`, mỗi slug một version (1).
  - Mỗi playbook parse lại được bằng `Playbook.parse` (idempotent).
  - Mọi `taskType` có ít nhất 1 verifier tự động (Q2).
  - Mọi `rubricId` được tham chiếu đều tồn tại trong `rubrics` của playbook đó; không có rubric thừa không dùng.
  - Không playbook nào dùng `codeforces_ac`, `ai_audio` hay connection `codeforces` (R4).
  - `student-exam` có rubric cho cả `ai_image` và `ai_text`.
  - `getPlaybook("dev-leetcode", 1)` đúng; `getPlaybook("dev-leetcode", 2)` và slug lạ → `undefined`; `latestPlaybook` trả version lớn nhất.
  - `definePlaybook` với input sai ném lỗi có `slug` trong message.
  - Giá trị mặc định có trong bản export (ví dụ quiz của `lc_solve` có `secondsPerQuestion` 45).
- [ ] **Step 2:** Viết 3 playbook theo mục "Nội dung playbook" và registry. PASS.
- [ ] **Step 3:** `pnpm typecheck && pnpm lint && pnpm test` ở gốc → xanh. Đánh dấu M3 trong `milestones.md`, ghi việc phát sinh (M8 cài 5 nguồn `SourceId`; M6 ghép domain của tài liệu; M9 dùng `VERIFIER_DEFAULTS`). Commit `feat(playbooks): MVP playbooks and registry`.
- [ ] **Step 4:** Reviewer độc lập; sửa Critical/Important bằng TDD; push; mở PR; chờ CI xanh.
