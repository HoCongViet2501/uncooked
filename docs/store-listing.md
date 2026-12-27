# Hồ sơ Chrome Web Store

Nội dung để dán vào Developer Dashboard. Phần trong khung là chữ nộp cho Google, viết bằng tiếng Anh vì người duyệt đọc nó; mô tả có thêm bản tiếng Việt.

**Chưa nộp.** Mở tài khoản nhà phát triển phải trả một khoản phí một lần, nên cần chủ dự án quyết định. Không nộp thì vẫn cài được từ thư mục (`docs/deploy.md` mục 4).

## Trang giới thiệu

| Mục | Giá trị |
|---|---|
| Tên | Uncooked |
| Tóm tắt | Lấy từ `apps/extension/public/_locales` (tối đa 132 ký tự) |
| Category | Productivity / Workflow & Planning |
| Ngôn ngữ | English, Tiếng Việt |
| Trang chủ | địa chỉ của web app |
| Privacy policy | địa chỉ web app + `/privacy` |
| Adult content | Không. App dành cho người từ 18 tuổi vì là hợp đồng tự ràng buộc, không vì nội dung |

**Description (en)**

```
Uncooked keeps an agreement you made with yourself.

You sign a contract in the web app: a goal, the hours you will work, and the sites to lock. During those hours the sites on your list are locked. Work that is not finished becomes debt, and the sites stay locked until the debt is paid. A task counts only when there is proof.

What the extension does
- Locks the sites on your list during your hours and while there is debt
- Shows why a site is locked, for how long, and what is left to do
- Counts the minutes spent on the sites of your list, against the daily budget you signed
- Tells you when your hours begin, when a task was graded and when a day was closed

What it needs
- An account in the Uncooked web app and a signed contract. Without them it locks nothing.
- Permission to run in incognito windows, or the lock has a hole.

What it does not do
- It does not send your browsing history. Full addresses and page contents stay on your computer.
- No ads, no tracking, nothing is sold.

Removing the extension is always possible. If no other browser runs it, the agreement ends, and that is written down.
```

**Description (vi)**

```
Uncooked giữ giúp bạn một bản hợp đồng bạn ký với chính mình.

Bạn ký hợp đồng trên web: mục tiêu, khung giờ làm và những site cần khóa. Trong khung giờ, các site trong danh sách bị khóa. Việc không xong thành nợ, và site còn khóa tới khi trả hết nợ. Task chỉ được tính khi có bằng chứng.

Extension làm gì
- Khóa các site trong danh sách trong khung giờ và khi còn nợ
- Cho biết vì sao bị khóa, tới khi nào và còn việc gì
- Đếm số phút trên các site trong danh sách, trừ vào ngân sách mỗi ngày bạn đã ký
- Báo khi tới giờ làm, khi task được chấm và khi kết thúc ngày

Cần gì
- Tài khoản trên web Uncooked và một hợp đồng đã ký. Không có thì extension không khóa gì.
- Quyền chạy trong cửa sổ ẩn danh, nếu không thì khóa bị hở.

Không làm gì
- Không gửi lịch sử duyệt web. Địa chỉ đầy đủ và nội dung trang ở lại trên máy bạn.
- Không quảng cáo, không theo dõi, không bán dữ liệu.

Lúc nào cũng gỡ được extension. Không còn trình duyệt nào khác chạy nó thì hợp đồng kết thúc, và việc đó được ghi lại.
```

**Ảnh cần chụp:** icon 128×128 (đã có), ít nhất một ảnh màn hình 1280×800 hoặc 640×400, tốt nhất đủ năm: trang chặn, popup, bảng việc hôm nay, bước chọn danh sách chặn, trang ký hợp đồng. Dùng tài khoản thử, không để lộ email. Ảnh quảng bá 440×280 không bắt buộc.

## Privacy practices

**Single purpose**

```
Lock the websites that the user chose, during the hours the user agreed to in the Uncooked web app and until the work of the day is done.
```

**Permission justification**

| Quyền | Chữ để dán |
|---|---|
| `declarativeNetRequest` | `Locks the sites on the user's list by redirecting them to a page of the extension that says why they are locked. The rules are made on the computer from the user's own list and hours.` |
| `tabs` | `When a lock starts, tabs that already show a locked site are moved to the lock page. The addresses of the active tab and of tabs that play sound are compared with the user's list on the computer, to count the minutes of the daily budget and to notice a listed site opened during a task.` |
| `alarms` | `Starts and ends a lock at the agreed time, and syncs with the user's account every few minutes.` |
| `storage` | `Keeps the user's list, hours and lock state on the computer, so that a lock also holds without a network.` |
| `notifications` | `Tells the user that the agreed hours began or work has not started, that a site of the list was opened during a task, that a task was graded, or that a day was closed.` |
| Host permission `<all_urls>` | `The user can put any website on the list, and can choose a mode in which only allowed sites open. Redirecting a site needs permission for that site, and which sites those are is not known in advance. The extension injects no scripts and does not read page contents.` |

**Remote code:** No.

**Data usage** (đánh dấu trong form)

| Loại | Đánh dấu | Vì sao |
|---|---|---|
| Authentication information | Có | Mã kết nối của trình duyệt với tài khoản |
| Web history | Có | Tên miền trong danh sách chặn được mở lúc đang làm task, và thời điểm mở. Không có địa chỉ đầy đủ |
| User activity | Có | Tổng số phút mỗi ngày trên các site trong danh sách |
| Personally identifiable, health, financial, personal communications, location, website content | Không | Extension không đọc và không gửi |

Đánh dấu cả ba cam kết: không bán dữ liệu, không dùng ngoài mục đích chính, không dùng để xét tín dụng. Cả ba đúng với code hiện tại.

**Ghi chú cho người duyệt**

```
The extension does nothing until it is connected to an account with a signed contract.
1. Sign in at <app> with the test account: <email> / <how to sign in>.
2. Open <app>/app. The page connects the extension within a few seconds.
3. Allow the extension in incognito windows, on its details page.
4. The account has an open debt, so the sites of its list are locked at any time of the day. Open youtube.com: the lock page appears.
```

Việc phải làm với tài khoản thử trước khi nộp, và kiểm tra lại từng bước ở trên:

- Hợp đồng đã ký, có `youtube.com` trong danh sách chặn và đang có ít nhất một nợ (để qua một ngày không làm task). Khung giờ tối đa 8 giờ mỗi ngày nên không dựa vào khung giờ được.
- Giữ một trình duyệt của bạn luôn kết nối với tài khoản này trong lúc chờ duyệt. Im lặng 72 giờ và lỡ hai ca thì hợp đồng bị tính là bỏ, và extension không khóa gì nữa.
- Nợ tăng mỗi ngày không làm task. Tới ngưỡng phá sản thì nợ bị xóa và có phiên khóa riêng, nên vài ngày phải trả bớt nợ một lần.
- Người duyệt không vào được bằng GitHub của bạn, nên cần một cách đăng nhập riêng cho họ.

## Trước khi nộp

- [ ] Web và API đã chạy, `/privacy` mở được từ mạng ngoài
- [ ] Tăng `version` trong `apps/extension/package.json`
- [ ] `pnpm --filter extension zip:store` với `.env.store`
- [ ] Cài thử thư mục `.output/chrome-mv3-store` trong một profile Chrome sạch
- [ ] So lại bảng dữ liệu ở trên với trang `/privacy`
