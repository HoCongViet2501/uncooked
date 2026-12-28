# Triển khai

Hướng dẫn đưa app lên mạng bằng các gói miễn phí. Chưa ai chạy thử toàn bộ các bước này trên tài khoản thật: gặp chỗ nào sai thì sửa lại file này.

**Quy định:** không bật billing, không nhập thẻ ở bất kỳ dịch vụ nào. Dịch vụ nào đòi thẻ thì dừng lại.

## Cần có

| Dịch vụ | Gói | Để làm gì | Giới hạn đáng nhớ |
|---|---|---|---|
| Supabase | Free | Database, đăng nhập, file | 500 MB database, 1 GB file, tạm dừng sau một tuần không ai dùng |
| Cloudflare Workers | Free | API, cron và web | 100.000 yêu cầu/ngày, 10 ms CPU mỗi lần chạy, 5 cron mỗi tài khoản. File tĩnh không tính vào hạn mức |
| Google AI Studio | Free, project không có billing | Soạn task, chấm bài | Hạn mức theo ngày của từng model |
| OpenRouter | Model miễn phí | Dự phòng | |
| GitHub OAuth app | Miễn phí | Đăng nhập, liên kết GitHub | |
| Resend | Free, không bắt buộc | Thư cảnh báo cuối | Cần một tên miền đã xác minh |

## 0. Địa chỉ

Không cần mua tên miền. Mở tài khoản Cloudflare, vào Workers & Pages và chọn tên miền con `<ten>.workers.dev` trước, vì các bước sau đều cần nó:

- `APP` là `https://uncooked-web.<ten>.workers.dev`
- `API` là `https://uncooked-api.<ten>.workers.dev`

Sai một trong hai thì đăng nhập và gọi API đều hỏng.

## 1. Supabase

1. Tạo project mới, chọn gói Free.
2. Áp schema:

   ```
   supabase login
   supabase link --project-ref <ref>
   supabase db push --remote --dry-run
   supabase db push --remote
   ```

   Thiếu `--remote` thì lệnh chạy vào database ở máy dev.

   Không thêm `--include-seed`: seed tạo user dev có mật khẩu nằm công khai trong repo. Không chạy `supabase config push`: file config là của máy dev.
3. Trong Dashboard > Authentication:
   - **URL Configuration:** Site URL là `APP`. Redirect URLs chỉ gồm hai địa chỉ chính xác, không dùng dấu `*`: `APP/app` và `APP/onboarding/sources`.
   - **Sign In / Providers:** bật GitHub với client id và secret của OAuth app. Callback của OAuth app là `https://<ref>.supabase.co/auth/v1/callback`. Tạo một OAuth app riêng, đừng dùng app của máy dev.
   - Bật **Manual linking** (bước liên kết GitHub cần nó), giữ **Confirm email** bật, tắt **Anonymous sign-ins**.
   - **Audit Logs:** tắt "Write audit logs to the database". Bật thì nhật ký giữ lại địa chỉ email của cả tài khoản đã xóa.
4. Đăng nhập bằng email: máy chủ thư có sẵn của Supabase chỉ gửi cho thành viên của tổ chức, 2 thư mỗi giờ. Người khác đăng nhập bằng GitHub, hoặc cấu hình SMTP riêng (Resend dùng được).

## 2. API

```
cd apps/api
pnpm exec wrangler login
pnpm exec wrangler secret put SUPABASE_URL
pnpm exec wrangler secret put SUPABASE_SERVICE_ROLE_KEY
pnpm exec wrangler secret put GEMINI_API_KEY
pnpm exec wrangler secret put OPENROUTER_API_KEY
pnpm exec wrangler secret put APP_ORIGIN        # là APP
pnpm exec wrangler secret put GITHUB_TOKEN      # không bắt buộc; token không có quyền gì
pnpm exec wrangler deploy
```

- `EMAIL_API_KEY` và `EMAIL_FROM` đi cùng nhau. Thiếu một trong hai thì không gửi thư nào.
- Mở `API/health`: phải trả `{"ok":true,...}`. Trang này không đụng tới database, nên chưa chứng tỏ các khóa Supabase đúng.
- Luôn deploy API **trước** web và extension: bản mới của chúng có thể gọi route mà API cũ chưa có.

## 3. Web

Tạo `apps/web/.env.release` (git bỏ qua file này):

```
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<khóa publishable hoặc anon>
VITE_API_ORIGIN=<API>
VITE_AUTH_PROVIDERS=github
VITE_CONTACT_EMAIL=<địa chỉ công khai, hiện trên trang quyền riêng tư>
VITE_EXTENSION_ID=        # id mà cửa hàng cấp; để trống nếu cài từ thư mục
VITE_EXTENSION_URL=       # trang của extension trên cửa hàng; để trống nếu chưa có
```

```
pnpm --filter web deploy:release
```

Lệnh này build rồi deploy ngay bản vừa build. Build dừng lại nếu thiếu địa chỉ, địa chỉ không phải https, trỏ về máy dev, hoặc khóa Supabase là khóa bí mật. Bản build nằm ở `dist-release`, kèm các header bảo mật; đây là thư mục duy nhất được deploy.

Đọc lại trang `APP/privacy` trước khi cho người khác dùng. Đó là lời hứa với user.

## 4. Extension

Tạo `apps/extension/.env.store`:

```
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_API_ORIGIN=<API>
VITE_APP_ORIGIN=<APP>
```

- **Cài từ thư mục, miễn phí:** chép file trên thành `apps/extension/.env.unpacked`, chạy `pnpm --filter extension build:unpacked`, rồi đưa thư mục `.output/chrome-mv3-unpacked` cho người dùng. Bản này có id cố định nên web tự nhận ra.
- **Qua Chrome Web Store:** phải trả phí đăng ký một lần, nên cần chủ dự án quyết định. Tăng `version` trong `apps/extension/package.json`, chạy `pnpm --filter extension zip:store`, nộp file `.output/extension-<version>-chrome-store.zip`. Nội dung điền form nằm ở [store-listing.md](store-listing.md). Có id và link của cửa hàng thì điền vào `.env.release` rồi build lại web.

## 5. Kiểm tra sau khi deploy

Ngay sau khi deploy:

- [ ] `APP/privacy` và `APP/exit` mở được khi gõ thẳng địa chỉ
- [ ] Đăng nhập được. Lỗi `request failed` với chữ `permission denied` trong Logs nghĩa là migration chưa chạy đủ
- [ ] Làm hết onboarding, có đọc một file PDF dài, rồi ký một hợp đồng thử
- [ ] Extension báo đã kết nối. Ngày ký chưa có việc nên chưa khóa gì; muốn thử ngay thì bật tự khóa 1 giờ trên web (không hủy được, mọi site ngoài app đều khóa), rồi mở một site bất kỳ, cả trong cửa sổ ẩn danh
- [ ] Cloudflare Dashboard > `uncooked-api` > Settings: đủ 4 cron, và cron đã chạy ít nhất một lần
- [ ] Mục Metrics của `uncooked-api`: xem thời gian CPU và số lần bị dừng vì quá CPU. Gói Free cho 10 ms mỗi lần chạy; đọc PDF nhiều khả năng vượt. Ghi lại số trang và số đo

Ngày hôm sau:

- [ ] Có task của ngày mới. Logs có dòng `job` và không có `job failed`
- [ ] Trong khung giờ, site trong danh sách bị khóa

Xong thì xóa tài khoản thử ở `APP/account`.

## 6. Theo dõi

- **Logs của Worker** (`uncooked-api`) giữ vài ngày. Chỉ có dòng do code ghi: id, loại sự kiện và lỗi. Từng yêu cầu, với địa chỉ IP, thì không được ghi. Các dòng cần để ý: `request failed`, `job failed`, `grading failed`, `plan without AI`, `email not sent`, `cleanup failed`.
- **Số yêu cầu mỗi ngày:** mỗi trình duyệt có extension gọi `/ext/sync` khoảng 5 phút một lần, tức gần 300 lần mỗi ngày nếu mở cả ngày. Với 100.000 yêu cầu/ngày, vài trăm trình duyệt là tới trần. Quá trần thì API trả lỗi tới 0 giờ UTC; extension vẫn khóa theo lịch đã lưu trong 48 giờ.
- **Supabase tạm dừng** sau một tuần không hoạt động. Cron gọi database vài phút một lần nên bình thường không xảy ra.

Vài câu SQL chạy trong Dashboard > SQL Editor:

```sql
-- Hợp đồng theo trạng thái
select status, count(*) from contracts group by status;
-- Task 7 ngày gần nhất theo kết quả
select status, count(*) from tasks where date > current_date - 7 group by status;
-- Thư theo trạng thái
select status, count(*) from notifications where channel = 'email' group by status;
```

## 7. Quay lại bản cũ

- API và web: `wrangler rollback` (với web thêm `--config ../web/wrangler.toml`).
- Migration không có đường lùi. Muốn sửa thì viết migration mới.
