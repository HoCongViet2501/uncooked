# CLAUDE.md

## Dự án

App AI quản lý giờ rảnh cho người 18+. User ký hợp đồng (mục tiêu, khung giờ, danh sách site chặn). Trong khung giờ, site giải trí bị khóa sẵn. AI giao task theo playbook và chỉ tính là xong khi có bằng chứng được nghiệm thu. Task không xong thành nợ việc.

Tên app là **Uncooked** (*Your brain isn't cooked. Yet.*). Persona của AI là **Chef**, một bếp trưởng khó tính: giọng lạnh, không khen, không mặc cả. Code vẫn **không** hard-code các tên này mà luôn dùng `APP_NAME` và `PERSONA_NAME` từ `@repo/config`.

Ẩn dụ bếp (order, lên bếp, chín, còn sống, hết ca…) **chỉ xuất hiện trong lời thoại** ở `packages/voice` và các chuỗi UI. Tên biến, bảng, cột, API và event dùng thuật ngữ trung tính theo `docs/rules-spec.md` (task, debt, quota, settle…).

## Đọc trước khi làm

| File | Vai trò |
|---|---|
| `docs/plan.md` | Sản phẩm, kiến trúc, data model, API |
| `docs/rules-spec.md` | **Nguồn sự thật cho mọi luật nghiệp vụ.** Test phải bám theo ID |
| `docs/milestones.md` | Thứ tự làm việc và checklist |
| `docs/deploy.md`, `docs/store-listing.md` | Đưa lên mạng bằng gói miễn phí; nội dung nộp Chrome Web Store |
| `docs/decisions.md` | Log quyết định ngắn (tạo nếu chưa có): ngày, quyết định, lý do |

## Cấu trúc repo

```
apps/web          React + Vite PWA
apps/extension    WXT (Manifest V3)
apps/api          Hono trên Cloudflare Workers (REST + cron)
packages/core     rules engine thuần
packages/playbooks
packages/ai       prompts, schemas, chuỗi provider dự phòng
packages/verifiers
packages/voice    template thông điệp persona (vi, en)
packages/config   APP_NAME, persona, hằng số luật
packages/db       type sinh từ schema, query helpers
supabase/         migrations, seed
e2e/              một lượt chạy trọn sản phẩm (Playwright)
docs/
```

## Lệnh

Các lệnh dưới đây được tạo ở M1. Đổi lệnh nào thì cập nhật lại mục này.

```
nvm use                           # Node 22 (.nvmrc); pnpm install refuses older Node
pnpm install
pnpm dev                          # chạy tất cả app (api :8787, web :5173, extension wxt)
pnpm test | pnpm typecheck | pnpm lint
pnpm build
pnpm format                       # Biome format --write
pnpm --filter @repo/core test
pnpm --filter api dev             # wrangler dev
pnpm --filter web dev             # vite
pnpm --filter extension dev       # wxt; Chrome 137+ không tự load extension: load .output/chrome-mv3-dev bằng tay
pnpm --filter extension e2e        # extension đã build, chạy trong Chromium thật (lần đầu: pnpm --filter extension exec playwright install chromium)
pnpm e2e                          # cả sản phẩm trên Supabase local (cần pnpm db:start; tắt pnpm dev trước vì dùng cùng cổng); dịch vụ ngoài được giả lập; cron chạy trên cả DB nên có hợp đồng active khác thì từ chối, trừ khi đặt E2E_SHARED_DB=1
pnpm --filter e2e release         # bản web phát hành, chạy trong Chromium với header bảo mật thật
pnpm --filter web build:release   # đọc apps/web/.env.release; dừng nếu thiếu địa chỉ https. Xem docs/deploy.md
pnpm --filter extension build:unpacked | zip:store   # .env.unpacked | .env.store; bản store không có key trong manifest
pnpm db:start | pnpm db:stop       # Supabase local (project uncooked, cổng 545xx; cần Docker)
pnpm db:reset                     # áp lại migrations + seed (user dev: a@uncooked.local / b@uncooked.local, mật khẩu uncooked-dev)
pnpm db:test                      # pgTAP: ràng buộc, RLS, seed
pnpm db:types                     # sinh type vào packages/db/src/database.types.ts (commit file này)
```

Ghi chú: file config của tool (ví dụ `vite.config.ts`) không import `@repo/*` qua tên package, vì Node không nạp được source TS của package; dùng đường dẫn tương đối như trong `apps/web/vite.config.ts`. Spike cài riêng: `pnpm -C spikes install --ignore-workspace`.

## Quy ước code

- TypeScript strict, ESM. Không dùng `any`; dùng `unknown` rồi parse bằng Zod.
- Zod validate ở **mọi ranh giới**: request API, output LLM, dữ liệu từ API bên ngoài, message giữa web và extension.
- Code, comment và commit message viết bằng tiếng Anh. Mọi chuỗi hiển thị cho user đi qua i18n (vi, en).
- Màu trong web chỉ lấy từ token ở `apps/web/src/styles.css` (bảng màu mặc định của Tailwind đã tắt). Đỏ chỉ cho nợ, vi phạm và lỗi; xanh lá chỉ cho việc đã đạt.
- Dùng named export; chỉ dùng default export khi framework bắt buộc.
- Commit theo Conventional Commits.
- Không thêm dependency nếu không thật sự cần. Có thêm thì ghi lý do vào `docs/decisions.md`.
- Thư viện đã chọn (không tự thay): pnpm, Turborepo, React, Vite, TanStack Router/Query, Tailwind, shadcn/ui, WXT, Hono, Supabase, Vercel AI SDK, Zod, Luxon, leetcode-query, Vitest, Playwright, Biome.

## Luật kiến trúc (không được vi phạm)

1. **`packages/core` chỉ chứa hàm thuần.** Không I/O, không đọc đồng hồ hệ thống, không `Math.random`, không dùng `Date` trực tiếp. `now` và `tz` truyền vào qua tham số. Output là `{ state, events }`; lỗi nghiệp vụ trả `{ ok: false, code }`.
2. **Mọi luật nghiệp vụ nằm trong core.** Web, extension và API chỉ gọi vào core, không tự cài lại logic. Route handler chỉ làm: parse, gọi core, ghi DB, phát events.
3. **Hằng số luật chỉ nằm trong `packages/config`**, không hard-code ở nơi khác.
4. **LLM không bao giờ tự sinh URL hay ID.** LLM chỉ được chọn `candidateId` có trong pool. Output luôn qua Zod, và ID phải được đối chiếu với pool.
5. **Mọi lời gọi LLM đi qua `packages/ai`** (chuỗi dự phòng, cuối cùng là task mẫu không cần LLM). Prompt có version; lưu `model` và `prompt_version` kèm task.
6. **Đáp án quiz không bao giờ rời server.**
7. **Bảo mật dữ liệu:** RLS bật cho mọi bảng có dữ liệu user. Service role key chỉ dùng trong `apps/api`. Web và extension không giữ secret.
8. **Thông điệp của persona chỉ lấy từ `packages/voice`**, theo mục 14 của plan. Không khen, không động viên, không emoji. Chê món, không chê người: chỉ nói về bài làm, con số và hậu quả. Chef là nhân vật gốc, không bắt chước đầu bếp nổi tiếng có thật nào. LLM chỉ được điền `why` và `feedback`, có giới hạn độ dài.
9. **Không lưu URL đầy đủ của lịch sử duyệt web.** Chỉ lưu domain, và tiêu đề trang khi cần để phân loại.
10. **Hợp đồng không còn `active` thì không gửi bất kỳ thông báo, email hay báo cáo nào**, trừ đúng một `LAST_WARNING` phát ra cùng lúc với lần chuyển trạng thái (`EXIT-04`). Last warning tối đa 1 lần cho mỗi hợp đồng.
11. **Không gửi dữ liệu sử dụng thiết bị lên LLM free tier.** Chỉ gửi nội dung task và bài nộp.

## Test

- Dùng Vitest cho mọi package.
- Mỗi ID trong `docs/rules-spec.md` có ít nhất 1 test, tên test bắt đầu bằng ID. Ví dụ: `it("SETTLE-02: unfinished task becomes debt", …)`.
- Test thời gian dùng mốc cố định, chạy với `Asia/Ho_Chi_Minh` và ít nhất một múi giờ có giờ mùa hè (ví dụ `America/New_York`).
- Unit test không gọi mạng thật. LLM và API bên ngoài được giả lập bằng fixture.
- **Một thay đổi chỉ được coi là xong khi `pnpm typecheck && pnpm lint && pnpm test` chạy xanh.**

## Cách làm việc

- Mỗi phiên làm một milestone trong `docs/milestones.md`. Bắt đầu bằng việc đọc milestone, lập kế hoạch, rồi chờ duyệt.
- Chỉ làm trong phạm vi milestone. Thấy việc ngoài phạm vi thì ghi vào phần "Ghi chú" của milestone.
- Spec mơ hồ hoặc mâu thuẫn: dừng lại và hỏi. Khi đã chốt, cập nhật `rules-spec.md` hoặc `plan.md` và ghi vào `decisions.md` **trước khi** code.
- Cuối milestone: đánh dấu checklist, tóm tắt thay đổi, liệt kê việc còn lại.

## Biến môi trường (`.env.example`)

```
# apps/api (secret, không bao giờ đưa vào web hay extension)
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
GEMINI_API_KEY=
OPENROUTER_API_KEY=
EMAIL_API_KEY=           # tùy chọn; thiếu nó hoặc EMAIL_FROM thì không gửi email
EMAIL_FROM=
GITHUB_TOKEN=            # tùy chọn, token không có quyền gì, chỉ để đọc commit public

# apps/web, apps/extension (public)
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_API_ORIGIN=
VITE_APP_ORIGIN=         # extension: origin của web app mà nó nghe
VITE_EXTENSION_ID=       # web: chỉ cần khi id khác EXTENSION_ID trong packages/config
VITE_EXTENSION_URL=      # web: trang của extension trên cửa hàng; trống thì hướng dẫn cài từ thư mục
VITE_CONTACT_EMAIL=      # web: địa chỉ công khai trên trang quyền riêng tư
APP_ORIGIN=
EXTENSION_ID=
```
