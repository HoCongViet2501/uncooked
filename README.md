# Uncooked

> *Your brain isn't cooked. Yet.*

[![CI](https://github.com/HoCongViet2501/uncooked/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/HoCongViet2501/uncooked/actions/workflows/ci.yml)

Uncooked là app AI quản lý giờ rảnh cho người từ 18 tuổi. Bạn ký một hợp đồng với chính mình: mục tiêu, khung giờ làm và những site cần khóa. Trong khung giờ, các site đó bị khóa. AI giao việc theo mục tiêu và chỉ tính là xong khi có bằng chứng. Việc không xong thành nợ, và còn nợ thì site giải trí còn khóa.

Người giao việc là **Chef**, một bếp trưởng khó tính. Chef không khen và không mặc cả:

> 20:00. Order 1/3: Giải bài Container With Most Water. 35 phút. Lên bếp.
>
> 15 phút. Bếp vẫn nguội. 15 phút nữa tính vi phạm.
>
> youtube.com không có trong công thức. Rời bếp 1/3.
>
> Còn sống. Còn 1 lượt.
>
> Hết ca. 1 order chưa ra. Nợ: 1. Giải trí khóa đến khi trả hết.

**Trạng thái:** đã code xong MVP gồm web, API và extension cho Chrome. Chưa đưa lên mạng, hiện chỉ chạy ở máy dev. Việc còn lại nằm ở M15 trong [docs/milestones.md](docs/milestones.md).

**Mục lục:** [Cách hoạt động](#cách-hoạt-động) · [Kiến trúc](#kiến-trúc) · [Chạy ở máy](#chạy-ở-máy) · [Test](#test) · [Quyền riêng tư và giới hạn](#quyền-riêng-tư-và-giới-hạn) · [Tài liệu](#tài-liệu)

## Cách hoạt động

```mermaid
flowchart TD
  sign["Ký hợp đồng<br/>mục tiêu, khung giờ, site bị chặn"] --> plan["Sau 00:00: lập kế hoạch<br/>AI chọn việc từ danh sách có thật"]
  plan --> work["Trong khung giờ: site bị khóa<br/>làm từng task"]
  work --> check{"Bằng chứng<br/>đạt không?"}
  check -->|"Trượt, còn lượt"| work
  check -->|"Đạt"| paid["Đủ quota và hết nợ<br/>mở phút giải trí trong khung giờ"]
  check -->|"Trượt hết lượt"| debt["Thành nợ<br/>khóa cả ngoài khung giờ"]
  work -->|"00:00 mà chưa xong"| debt
  debt -->|"Làm task nợ trước"| work
  debt -->|"Nợ vượt ngưỡng lúc 00:00"| bankrupt["Phá sản<br/>xóa nợ, khóa 48 giờ, ghi hồ sơ"]
```

### Luật chính

| Tình huống | Hậu quả |
|---|---|
| Hết ngày mà task chưa đạt | Thành nợ. Phải trả nợ trước khi làm task mới, và nợ không thay cho quota của ngày |
| Còn nợ | Khóa danh sách chặn 24/7, kể cả ngày nghỉ |
| Nợ từ 3 lần quota trung bình mỗi ngày | Phá sản: xóa nợ, khóa danh sách chặn 48 giờ không có mở khẩn cấp, mất streak |
| Mở site bị chặn trong phiên làm | Một vi phạm. Đủ 3 lần thì hủy phiên, làm lại từ đầu |
| Mở khẩn cấp | Chờ 30 phút, mở 15 phút, mất streak. Tối đa 2 lần trong 7 ngày |
| Siết hợp đồng | Danh sách chặn có hiệu lực ngay, lịch từ ngày hôm sau |
| Nới hợp đồng | Phải chờ 72 giờ |
| Bỏ cuộc | Luôn được. Chef cảnh báo đúng một lần rồi im lặng |

Đây là bản tóm tắt. Luật đầy đủ nằm ở [docs/rules-spec.md](docs/rules-spec.md), các con số nằm ở [packages/config/src/rules.ts](packages/config/src/rules.ts).

### Playbook

Playbook quy định loại task, nguồn nguyên liệu và cách nghiệm thu cho một nhóm mục tiêu. Mọi loại task đều có ít nhất một cách kiểm tra không cần AI chấm.

| Playbook | Dành cho | Bằng chứng |
|---|---|---|
| `dev-leetcode` | Luyện thuật toán | Bài được LeetCode chấp nhận, rồi quiz |
| `dev-ai-oss` | Tìm hiểu model và repo AI mã nguồn mở | Commit ghi chú vào repo của bạn trên GitHub, rồi quiz |
| `student-exam` | Ôn thi theo tài liệu PDF tự tải lên | Ảnh bài giải có mã viết tay hoặc bài viết, AI chấm, rồi quiz. Task ôn nhanh chỉ có quiz |

## Kiến trúc

```mermaid
flowchart LR
  subgraph browser["Chrome trên máy tính"]
    web["Web<br/>React + Vite"]
    ext["Extension<br/>WXT, Manifest V3"]
  end
  subgraph cf["Cloudflare Workers"]
    api["API<br/>Hono"]
    cron["Cron<br/>4 lịch chạy"]
  end
  subgraph sb["Supabase"]
    auth["Auth"]
    db[("Postgres + RLS")]
    files["Storage"]
  end
  ai["Gemini, dự phòng OpenRouter<br/>gói miễn phí"]
  sources["LeetCode, GitHub, Hugging Face"]
  mail["Resend<br/>không bắt buộc"]

  web -->|"đăng nhập"| auth
  web -->|"REST"| api
  web -.->|"mã thiết bị"| ext
  ext -->|"đồng bộ mỗi 5 phút"| api
  api --> db
  api --> files
  api --> ai
  api --> sources
  cron --> db
  cron --> ai
  cron --> sources
  cron --> mail
```

API và cron nằm chung một Worker. Extension nhận từ server một bản chụp trạng thái cho 48 giờ tới rồi tự tính lúc nào khóa, nên mất mạng vẫn khóa đúng.

### Các phần trong repo

| Thư mục | Vai trò |
|---|---|
| [apps/web](apps/web) | Onboarding, bảng việc, nộp bài, hợp đồng, báo cáo tuần |
| [apps/extension](apps/extension) | Khóa site, trang chặn, theo dõi phiên làm, thông báo |
| [apps/api](apps/api) | REST API và các job nền |
| [packages/core](packages/core) | Mọi luật nghiệp vụ, viết bằng hàm thuần |
| [packages/ai](packages/ai) | Prompt, schema và chuỗi model dự phòng |
| [packages/verifiers](packages/verifiers) | Đọc dữ liệu từ LeetCode, GitHub và Hugging Face |
| [packages/playbooks](packages/playbooks) | Định nghĩa playbook |
| [packages/voice](packages/voice) | Lời thoại của Chef và chuỗi giao diện (vi, en) |
| [packages/config](packages/config) | Tên app, hằng số luật, danh sách model |
| [packages/db](packages/db) | Type sinh từ schema database |
| [supabase](supabase) | Migration, dữ liệu mẫu, test database |
| [e2e](e2e) | Chạy thử trọn sản phẩm bằng Playwright |
| [spikes](spikes) | Thử nghiệm kỹ thuật ban đầu, cài riêng |

### Các quyết định định hình code

- **Luật chỉ nằm ở `packages/core`.** Core không đọc đồng hồ, không gọi mạng, không dùng số ngẫu nhiên. API và extension gọi cùng một hàm nên áp luật giống nhau.
- **Client chỉ đọc database.** Mọi thao tác ghi đi qua API để core áp luật. RLS bật cho mọi bảng, và đáp án quiz không cấp cho client.
- **AI không tự sinh link hay ID.** AI chọn từ danh sách do code dựng, rồi kết quả được kiểm tra lại bằng Zod.
- **AI hỏng thì vẫn có việc.** Mỗi model lỗi thì chuyển sang model kế tiếp, cuối cùng là task mẫu không cần AI.

### Job nền

| Lịch (UTC) | Việc |
|---|---|
| Mỗi 5 phút | Quyết toán ngày cũ, lập kế hoạch ngày mới theo giờ địa phương của từng user |
| Mỗi 5 phút, lệch 2 phút | Ghi vi phạm vào ca trễ, chấm nốt bài còn chờ |
| Mỗi giờ, phút 7 | Áp thay đổi hợp đồng đến hạn, phát hiện trình duyệt mất tín hiệu, lập báo cáo tuần, gửi email |
| 19:15 hằng ngày | Làm mới danh sách bài và repo, dọn file không còn dùng |

## Chạy ở máy

Cần có Node 22 (từ 22.12), pnpm 10, Docker, [Supabase CLI](https://supabase.com/docs/guides/local-development) 3.5 và Chrome.

**1. Cài đặt và bật database**

```bash
nvm use
corepack enable
pnpm install
pnpm db:start
supabase status --output json   # lấy ANON_KEY và SERVICE_ROLE_KEY
```

**2. Tạo hai file cấu hình** (git bỏ qua cả hai)

`apps/api/.dev.vars`:

```ini
SUPABASE_URL=http://127.0.0.1:54521
SUPABASE_SERVICE_ROLE_KEY=<SERVICE_ROLE_KEY>
APP_ORIGIN=http://localhost:5173
GEMINI_API_KEY=
OPENROUTER_API_KEY=
```

`apps/web/.env.local`:

```ini
VITE_SUPABASE_URL=http://127.0.0.1:54521
VITE_SUPABASE_ANON_KEY=<ANON_KEY>
VITE_API_ORIGIN=http://localhost:8787
```

Các bước onboarding có dùng AI cần ít nhất một khóa AI. Muốn xem app mà chưa có khóa thì dùng user mẫu ở bước 4. Các biến còn lại được giải thích trong [.env.example](.env.example).

**3. Chạy**

```bash
pnpm dev
```

| Địa chỉ | Là gì |
|---|---|
| http://localhost:5173 | Web |
| http://localhost:8787/health | API |
| http://127.0.0.1:54523 | Supabase Studio |
| http://127.0.0.1:54524 | Hộp thư giả, nhận mọi email đăng nhập |

**4. Đăng nhập**

Nhập `a@uncooked.local` hoặc `b@uncooked.local`, rồi mở link trong hộp thư giả. Hai user này có sẵn hợp đồng đang chạy và một task nợ.

Đăng nhập bằng GitHub là tùy chọn, nhưng playbook `dev-ai-oss` cần liên kết GitHub. Muốn dùng thì tạo OAuth app, đặt `SUPABASE_AUTH_EXTERNAL_GITHUB_CLIENT_ID` và `SUPABASE_AUTH_EXTERNAL_GITHUB_SECRET` trong `supabase/.env`, thêm `VITE_AUTH_PROVIDERS=github` vào `apps/web/.env.local`, rồi khởi động lại Supabase và `pnpm dev`.

**5. Cài extension**

Chrome không tự nạp extension. Mở `chrome://extensions`, bật Developer mode, chọn **Load unpacked** và trỏ tới `apps/extension/.output/chrome-mv3-dev`. Sau đó bật **Allow in Incognito**: thiếu bước này thì không ký được hợp đồng.

> [!WARNING]
> Extension khóa site thật trong Chrome của bạn, và user mẫu đang có nợ. Nên dùng một Chrome profile riêng để thử.

**6. Chạy cron bằng tay**

Ở máy dev, cron không tự chạy. Ví dụ, gọi lịch 5 phút:

```bash
curl "http://localhost:8787/cdn-cgi/handler/scheduled?cron=*%2F5%20*%20*%20*%20*"
```

### Lệnh hay dùng

| Lệnh | Việc |
|---|---|
| `pnpm typecheck && pnpm lint && pnpm test` | Phải xanh thì một thay đổi mới tính là xong |
| `pnpm format` | Định dạng code bằng Biome |
| `pnpm build` | Build mọi app |
| `pnpm db:reset` | Xóa database ở máy, áp lại migration và dữ liệu mẫu |
| `pnpm db:types` | Sinh lại type sau khi đổi schema, nhớ commit file kết quả |
| `pnpm db:stop` | Tắt Supabase |

Danh sách đầy đủ, gồm các lệnh phát hành, nằm ở [CLAUDE.md](CLAUDE.md).

## Test

| Lớp | Lệnh | Kiểm tra gì |
|---|---|---|
| Unit | `pnpm test` | Mọi package. Không gọi mạng thật. Core phải phủ ít nhất 90% số dòng |
| Database | `pnpm db:test` | Ràng buộc, RLS và dữ liệu mẫu, bằng pgTAP |
| Extension | `pnpm --filter extension e2e` | Bản đã build, chạy trong Chromium thật |
| Bản web phát hành | `pnpm --filter e2e release` | Chạy với header bảo mật thật |
| Trọn sản phẩm | `pnpm e2e` | Từ onboarding tới kết thúc hợp đồng. AI, LeetCode và email được giả lập |

- Mỗi luật trong [docs/rules-spec.md](docs/rules-spec.md) có một ID như `SETTLE-02`, và có ít nhất một test mang tên ID đó.
- Các test Playwright cần Chromium: `pnpm --filter e2e exec playwright install chromium`.
- `pnpm e2e` cần Supabase đang chạy và dùng chung cổng với `pnpm dev`, nên tắt `pnpm dev` trước. Lệnh sẽ dừng nếu database còn hợp đồng khác đang chạy, kể cả của user mẫu. Đặt `E2E_SHARED_DB=1` để vẫn chạy, nhưng dữ liệu của các hợp đồng đó có thể bị thay đổi.

CI chạy cả năm lớp trên mỗi pull request.

## Quyền riêng tư và giới hạn

**Dữ liệu**

- Extension không gửi lịch sử duyệt web. Server chỉ nhận tổng số phút trên các site trong danh sách chặn, tên những site đó khi bạn mở giữa phiên làm, và extension có đang chạy hay được phép chạy ẩn danh không.
- Nội dung task và bài nộp được gửi tới AI gói miễn phí. Nhà cung cấp có thể dùng nội dung đó để cải thiện sản phẩm. Dữ liệu sử dụng thiết bị thì không bao giờ được gửi tới AI.
- Xóa tài khoản sẽ xóa toàn bộ dữ liệu và file.

**Những gì app chưa chặn được**

- Điện thoại, trình duyệt khác và các app trên máy tính.
- Người dùng tự tắt extension. Mất tín hiệu trong khung giờ thì bị ghi vi phạm. Im lặng từ 72 giờ và lỡ ít nhất hai khung giờ thì hợp đồng kết thúc.
- LeetCode không có API chính thức. Khi không đọc được, app chuyển sang bài viết giải thích kèm quiz.

## Tài liệu

| File | Đọc khi cần |
|---|---|
| [docs/plan.md](docs/plan.md) | Hiểu sản phẩm, kiến trúc, data model và API |
| [docs/rules-spec.md](docs/rules-spec.md) | Tra luật. Đây là nguồn sự thật, code phải theo file này |
| [docs/decisions.md](docs/decisions.md) | Biết vì sao một thứ được làm như hiện tại |
| [docs/milestones.md](docs/milestones.md) | Xem tiến độ và việc còn lại |
| [docs/deploy.md](docs/deploy.md) | Đưa app lên mạng bằng các gói miễn phí |
| [docs/store-listing.md](docs/store-listing.md) | Nộp extension lên Chrome Web Store |
| [docs/spikes.md](docs/spikes.md) | Xem kết quả các thử nghiệm kỹ thuật ban đầu |
| [packages/core/README.md](packages/core/README.md) | Gọi core từ API cho đúng |
| [CLAUDE.md](CLAUDE.md) | Quy ước code, luật kiến trúc và toàn bộ lệnh |

Trước khi sửa code, đọc phần luật kiến trúc trong [CLAUDE.md](CLAUDE.md). Muốn đổi luật nghiệp vụ thì sửa `docs/rules-spec.md` trước, ghi lý do vào `docs/decisions.md`, rồi mới sửa code.
