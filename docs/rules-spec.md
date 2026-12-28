# Uncooked — Rules spec

> Nguồn sự thật cho `packages/core`. Phiên bản: **v3.19** · 27/12/2026

**Cách dùng**

- Mỗi luật có một ID (ví dụ `SETTLE-02`). **Mỗi ID phải có ít nhất một test, và tên test bắt đầu bằng ID đó.**
- Khi code và spec lệch nhau: sửa spec trước (và ghi lý do vào `docs/decisions.md`), rồi mới sửa code.
- Ví dụ trong file dùng múi giờ `Asia/Ho_Chi_Minh` (UTC+7, không có giờ mùa hè), trừ khi ghi khác.

### Thay đổi ở v3.19

- `ONB-18`: giới hạn số lần gọi AI trong onboarding.

### Thay đổi ở v3.18

- Thêm §28: xóa tài khoản, dọn file mồ côi và trang quyền riêng tư (`ACC-01` đến `ACC-06`).

### Thay đổi ở v3.17

- §27 mới: báo cáo tuần, dự báo, gương thời gian (`REP-01` đến `REP-08`).

### Thay đổi ở v3.16

- §26 mới: kết thúc hợp đồng và gửi email (`OUT-01` đến `OUT-11`), hằng số `EXIT_FACTS_DAYS`.
- `EXIT-02`: gỡ extension ở một trong nhiều trình duyệt không kết thúc hợp đồng khi trình duyệt khác còn hoạt động.

### Thay đổi ở v3.15

- Mục 25 (`TERM-01` đến `TERM-10`): xem và sửa hợp đồng trên web, ngày nghỉ, ngày ốm, phiên nhốt, múi giờ.
- `TZ-03`: hai múi giờ có cùng giờ thì không hỏi, dù khác tên.
- `EMG-11`: giờ hiển thị theo múi giờ của ngày đang mở.
- `CHG-12`: chuyển sang danh sách trắng thì chờ các site của nó. `REST-11`: xin nghỉ tối đa trước 365 ngày. `REST-08`: ngày đã có kế hoạch thì không hủy nghỉ được. `TZ-08`: chỉ nhận tên múi giờ mà hồ sơ nhận.

### Thay đổi ở v3.14

- Mục 24 (`JOB-01` đến `JOB-07`): các job theo giờ, vi phạm `late_start`, hàng đợi email.

### Thay đổi ở v3.13

- Mục 23 (`SIG-01` đến `SIG-10`): tab lạc đề trong phiên, heartbeat, thông báo trên máy, link khi gỡ extension.

### Thay đổi ở v3.12

- Mục 22 (`EXT-01` đến `EXT-10`): kết nối trình duyệt, bản chụp để chạy offline, đếm ngân sách, trang chặn.
- `EMG-11`: trang mở khẩn cấp nói trước điều server sẽ trả lời.

### Thay đổi ở v3.11

- Mục 21 (`BOARD-01` đến `BOARD-07`): bảng việc hôm nay, lý do chưa bắt đầu được, trang nợ và hồ sơ.

### Thay đổi ở v3.10

- Mục 20 (`VER-01` đến `VER-14`): kiểm tra bằng chứng, chấm theo rubric, quiz tính giờ, khi dịch vụ ngoài hỏng, task tương đương. `APL-08`: khiếu nại chấm lại thế nào.

### Thay đổi ở v3.9

- `PLAN-06` đến `PLAN-12`: chia task vào khung, chọn candidate, bài ôn lại, độ khó, kiểm tra output của AI, task mẫu, ngày chưa từng có kế hoạch.

### Thay đổi ở v3.8

- `ENF-19`: xung đột tính cả subdomain (chặn `youtube.com` mà mở `m.youtube.com` cũng là `DOMAIN_CONFLICT`).
- `ONB-04`: thêm bước cuối `sign`, sau `blocking`.
- `ONB-14` đến `ONB-17`: danh sách chặn, domain tài liệu bị chặn, kiểm tra extension, ký hợp đồng.

### Thay đổi ở v3.7

- `ONB-04`: bước `schedule` xong khi lịch đã lưu và qua kiểm tra khả thi; sau đó là bước `blocking` (bước 7).
- `ONB-11` đến `ONB-13`: lưu lịch và giờ không được đụng tới, ước tính giờ cần, lùi hạn mà không phải làm lại bài đầu vào.

### Thay đổi ở v3.6

- `ONB-07` đến `ONB-10`: bài kiểm tra đầu vào (điều kiện làm, thời hạn, cách tính trình độ và phần còn yếu). `ONB-04` thêm bước `schedule` sau `placement`.

### Thay đổi ở v3.5

- `ONB-03`: mục tiêu do AI chuẩn hóa chỉ là đề xuất; user xem, sửa và xác nhận thì mới được dùng.
- `ONB-04` đến `ONB-06`: thứ tự các bước onboarding, điều kiện xong bước nguồn, số tuần của lộ trình, xác minh chủ tài khoản.

### Thay đổi ở v3.4

- Thêm nhóm `ONB` (§19): deadline của mục tiêu trong khoảng `GOAL_MIN_DAYS`–`GOAL_MAX_DAYS` ngày; mục tiêu chỉ được nhận khi AI không còn câu hỏi.

### Thay đổi ở v3.3

- Thêm nhóm `PROF` (§18): hồ sơ phải xác nhận đủ 18 tuổi; sửa múi giờ trực tiếp chỉ khi chưa có hợp đồng `active`.

### Thay đổi ở v3.2

- Còn nợ mà đang trong khung giờ có quota thì trạng thái là `WINDOW_LOCK` (áp danh sách trắng nếu hợp đồng dùng chế độ trắng); `DEBT_LOCK` chỉ dùng ngoài khung giờ. `BUDGET` chỉ khi nợ 0 (`ENF-20`). Hợp đồng không còn `active` thì luôn `FREE`.
- Giờ sai định dạng bị từ chối `INVALID_TIME` (`QUOTA-17`). Nửa đêm xuất hiện hai lần cũng lấy lần đầu.
- Ngày đầu của hợp đồng là ngày sau ngày ký (§3).
- "Đang có task `active`" ở `SESS-01` nghĩa là đang có **phiên làm mở**. Task `active` không có phiên (sau lượt 1 trượt) không chặn task khác.
- Khiếu nại: mọi phiên bắt đầu sau lần chấm trượt (kể cả làm lại chính task đó) đóng cửa sổ; thắng ở lượt 1 thì `active → passed`; ledger có thêm `reason = appeal`; kết quả đến sau `T(D) + 15 phút` là thua.
- Mở khẩn cấp: so câu cam kết sau khi chuẩn hóa Unicode (NFC) và khoảng trắng, phân biệt hoa thường và dấu; xác nhận kiểm tra lại khóa toàn bộ; giới hạn đếm theo `granted_at`.
- Sửa hợp đồng: phân loại so với hợp đồng đang có hiệu lực; sửa khung giờ chỉ là siết khi cùng thứ và khoảng mới chứa khoảng cũ; yêu cầu mới nhất trên một field thay thế các yêu cầu cũ hơn còn đang chờ; field lạ thuộc nhóm lịch.
- Ngày ốm chỉ cho hôm nay và bỏ cả khung giờ của hôm nay.
- Các tín hiệu "đến hạn" (`REMIND_START`, `IDLE_REMIND`, `late_start`, `heartbeat_gap`, `PLAN_MISSING`) mang `key`; API ghi idempotent theo `key`.
- Hằng số `ROLLING_WINDOW_H = 168` cho "7 ngày trượt".
- Phiên làm tự hết hạn sau `OVERTIME_FACTOR × timebox` (`SESS-12`); quá giờ được gắn cờ đúng lúc đó.
- Đang có khiếu nại chờ kết quả thì không được bắt đầu task bị khiếu nại hay task tương đương của nó (`APL-07`); khiếu nại quá hạn được đóng là thua.
- Task rời `active` (ngày ốm, phá sản, khiếu nại thắng) thì phiên mở của nó kết thúc ngay lúc đó. Phiên còn mở của task không còn `active` không được tính là "đã bắt đầu".
- Hủy một thay đổi nới chờ (`CHG-04`) cũng phải giữ lịch hợp lệ ở mọi mốc; không thì từ chối với mã lỗi của lịch.
- Ngày ốm và đổi múi giờ chỉ nhận khi `now` còn thuộc ngày được truyền vào (`NOT_TODAY`).
- Kết quả khiếu nại đến đúng `T(D) + 15 phút` vẫn được tính, giống kết quả chấm (`SETTLE-07`). Quyết toán chỉ chờ khiếu nại gửi trong ngày D.

### Thay đổi ở v3.1

- Ledger: `reason = failed` khi task thường trượt hết lượt (`DEBT-04`); `reason = bankrupt` khi phá sản (`BANK-01`). Tập `reason`: `unfinished`, `failed`, `paid`, `bankrupt`.
- `DEBT-04`: `debt_since` là ngày địa phương theo `tz` của snapshot chứa thời điểm chấm.
- `SETTLE-07`: task `submitted` thành nợ sau 15 phút chờ vẫn giữ `status = submitted`, chỉ bật `is_debt`.
- Streak xét nợ **sau** khi cộng nợ của lần quyết toán đó; "mở khẩn cấp trong ngày D" là `granted_at ∈ [starts_at(D), T(D))`.
- "Đủ quota hôm nay" trong ngày (`ENF-08`, `ENF-09`) dùng cùng định nghĩa ở §4 với mốc là `now`.
- Ngân sách giải trí lưu theo ngày; ngày mới bắt đầu từ 0 (`ENF-12`).
- Khung giờ được kết thúc lúc nửa đêm, ghi là `24:00` (`QUOTA-16`); `00:00` ở giờ kết thúc là vắt qua nửa đêm.
- Giờ địa phương xuất hiện hai lần lấy lần đầu (`QUOTA-14`).
- Kết quả chấm chỉ tính cho D nếu đến trước `T(D) + 15 phút`, kể cả khi quyết toán chạy muộn hơn; task của D nhận kết quả "muộn" (nộp từ `T(D)` trở đi hoặc kết quả sau `T(D) + 15 phút`) được coi là nợ từ `T(D)` dù quyết toán đã chạy hay chưa (`SETTLE-07`, `SETTLE-10`).
- `validateSchedule` trả cả `DAILY_CAP` và `OVERLAPS_PROTECTED` (test mang ID `FEAS-04`, `FEAS-05`, `FEAS-08`).

### Thay đổi ở v3

- Quota tính theo độ dài danh nghĩa của khung giờ, không đổi theo giờ mùa hè (`QUOTA-14`, `QUOTA-15`).
- Đổi múi giờ: khung giờ bắt đầu trước mốc bắt đầu ngày bị bỏ, kể cả khung vắt qua mốc (`TZ-07`).
- Thêm chuyển trạng thái `submitted → cancelled` và lý do hủy `appeal`. Kết quả chấm đến sau khi task đã bị hủy thì bỏ qua.
- Khiếu nại thắng với task nợ ghi ledger `−1 reason=paid` (`APL-06`).
- Phiên nhốt với danh sách trắng rỗng vẫn hợp lệ (`LOCK-05`).
- `PLAN_SPREAD_MIN` giảm từ 45 xuống 30 để còn 15 phút trước khung sớm nhất.
- Hợp đồng có hiệu lực được tính trực tiếp từ các thay đổi có `effective_at ≤ now`, không phụ thuộc lúc job chạy (`CHG-11`).
- Xóa hoặc thu hẹp giờ không được đụng tới thì áp dụng ngay (`CHG-09`).
- Giới hạn ngày nghỉ mỗi tháng tính theo tháng của ngày nghỉ (`REST-10`).
- Khoảng mất heartbeat được phát hiện cả lúc nhận heartbeat (`HB-05`).

### Thay đổi ở v2

- Thêm quy ước biên chung: khoảng thời gian nửa mở `[start, end)`.
- "Đủ quota" tính theo `submitted_at`, khớp với `SETTLE-07`.
- Thêm nhóm `PLAN`: lập kế hoạch ngày chạy ngay sau quyết toán, có snapshot quota theo ngày.
- Khung giờ ngắn hơn 30 phút hoặc bắt đầu trước 01:00 bị từ chối ngay khi validate.
- Thay đổi về lịch và quota chỉ có hiệu lực ở ranh giới ngày.
- Thêm chính sách chặn theo trạng thái và chế độ. Danh sách đen luôn bắt buộc; origin của app luôn được cho phép.
- Ngày có mở khẩn cấp luôn kết thúc với streak bằng 0.
- Cửa sổ khiếu nại đóng lúc quyết toán.
- Nhắc bắt đầu và `late_start` tính theo khung giờ, không theo task.
- Thêm `debt_since` để xếp thứ tự nợ.
- Thêm quy tắc ngày đầu tiên khi đổi múi giờ.
- `LAST_WARNING` được miễn khỏi bộ lọc thông báo.
- Công thức kiểm tra khả thi viết chi tiết.

---

## 0. Quy ước

- **Thời gian:** mọi hàm nhận `now` (instant, UTC) và `tz` (IANA) qua tham số. Core không đọc đồng hồ hệ thống và không dùng `Math.random`.
- **Khoảng thời gian luôn là nửa mở `[start, end)`.** Thời điểm `end` không thuộc khoảng. Ví dụ: khung 20:00–21:00 gồm 20:00 nhưng không gồm 21:00, nên khung 21:00–22:00 không chồng lên nó.
- **Giới hạn:** "tối đa N" nghĩa là ≤ N; "ít nhất N" nghĩa là ≥ N.
- **7 ngày trượt:** một sự kiện còn được tính khi `thời điểm xảy ra > now − 168h`.
- **Ngày D:** ngày lịch theo giờ địa phương trong snapshot của ngày đó (xem `PLAN`).
- **Tháng:** tháng lịch theo giờ địa phương.
- **Hàm thuần:** input là state, output là `{ state mới, events[] }`. API chịu trách nhiệm ghi DB và gửi thông báo từ `events`.
- **Lỗi nghiệp vụ:** trả về `{ ok: false, code }`, không throw. Các `code` được liệt kê trong từng luật.

### Trạng thái task

| Từ | Sang | Khi nào |
|---|---|---|
| `scheduled` | `active` | Bắt đầu phiên làm |
| `active` | `scheduled` | Phiên bị hủy do 3 vi phạm (`SESS-05`) |
| `active` | `submitted` | Nộp bằng chứng |
| `submitted` | `passed` | Đạt |
| `submitted` | `active` | Trượt, còn lượt |
| `submitted` | `failed` | Trượt, hết lượt |
| `failed` | `passed` | Khiếu nại thắng (`APL-01`) |
| `active` | `passed` | Khiếu nại thắng cho lượt 1 bị trượt (`APL-01`) |
| `scheduled`, `active`, `submitted` | `cancelled` | Ngày ốm (`REST-05`, `cancel_reason = sick`) hoặc phá sản (`BANK-01`, `cancel_reason = bankrupt`) |
| `scheduled` | `cancelled` | Task tương đương bị hủy khi khiếu nại thắng (`APL-01`, `APL-06`, `cancel_reason = appeal`) |

- `is_debt` là **cờ**, không phải trạng thái.
- Kết quả chấm đến sau khi task đã `cancelled` thì bị bỏ qua: chỉ ghi vào `submissions`, không đổi trạng thái task.
- `debt_since` là ngày (theo giờ địa phương) mà khoản nợ phát sinh lần đầu. Task tương đương sinh ra để thay task nợ sẽ **thừa hưởng** `debt_since`.
- **Task nợ đang mở** = `is_debt = true` và `status ∉ {passed, failed, cancelled}`.
- **Số nợ** = số task nợ đang mở. `debt_ledger` chỉ là nhật ký và luôn phải khớp với con số này.
- `reason` của ledger: `unfinished`, `failed`, `paid`, `bankrupt`, `appeal`.
- **Phiên làm mở** = bản ghi `sessions` có `ended_at` trống và task của nó đang `active`. Task `active` không đồng nghĩa với đang trong phiên: sau lượt 1 trượt, task về `active` mà không có phiên.
- **Tín hiệu đến hạn:** core không nhớ đã nhắc hay đã ghi vi phạm chưa. Mỗi event nhắc hoặc vi phạm mang `key`; API ghi idempotent theo `key`.

### Events core phát ra

`DAY_SETTLED`, `DAY_PLANNED`, `PLAN_MISSING`, `TASK_DEBTED`, `DEBT_PAID`, `TASK_VARIANT_REQUESTED`, `BANKRUPTCY`, `STREAK_CHANGED`, `REMIND_START`, `IDLE_REMIND`, `VIOLATION`, `SESSION_VOIDED`, `OVERTIME_FLAGGED`, `EMERGENCY_REQUESTED`, `EMERGENCY_GRANTED`, `EMERGENCY_EXPIRED`, `CHANGE_APPLIED`, `CHANGE_SCHEDULED`, `REST_DAY_APPROVED`, `LOCKDOWN_STARTED`, `APPEAL_RESOLVED`, `TZ_MISMATCH`, `TZ_CHANGE_SCHEDULED`, `CONTRACT_ABANDONED`, `CONTRACT_TERMINATED`, `LAST_WARNING`.

### Bộ lọc thông báo

Khi hợp đồng không còn `active`, mọi thông báo, email và báo cáo đều bị chặn, **trừ đúng một** thông báo `LAST_WARNING` được phát ra cùng lúc với lần chuyển trạng thái đó (`EXIT-04`, `EXIT-06`).

---

## 1. Hằng số mặc định (`packages/config/rules.ts`)

| Hằng số | Giá trị |
|---|---|
| `MIN_WINDOW_MIN` | 30 (ngắn hơn thì từ chối khi validate) |
| `ROLLING_WINDOW_H` | 168 (7 ngày trượt, §0) |
| `GOAL_MIN_DAYS` | 7 |
| `GOAL_MAX_DAYS` | 730 |
| `DEADLINE_SLACK_DAYS` | 7 |
| `GOAL_CLARIFY_ROUNDS` | 3 |
| `EARLIEST_WINDOW_START` | 01:00 |
| `MAX_COMMIT_HOURS_PER_DAY` | 8 |
| `SETTLE_LOCAL_TIME` | 00:00 |
| `SETTLE_PENDING_GRACE_MIN` | 15 |
| `PLAN_SPREAD_MIN` | 30 |
| `BANKRUPTCY_MULTIPLIER` | 3 |
| `BANKRUPTCY_LOCKDOWN_H` | 48 |
| `ATTEMPTS_PER_TASK` | 2 |
| `OFFTASK_VOID_THRESHOLD` | 3 |
| `START_REMIND_MIN` | 15 |
| `START_VIOLATION_MIN` | 30 |
| `IDLE_REMIND_MIN` | 15 |
| `OVERTIME_FACTOR` | 2 |
| `EMERGENCY_WAIT_MIN` | 30 |
| `EMERGENCY_CONFIRM_WINDOW_MIN` | 10 |
| `EMERGENCY_OPEN_MIN` | 15 |
| `EMERGENCY_MAX_PER_7D` | 2 |
| `BUDGET_DEFAULT_MIN` | 60 |
| `RELAX_COOLDOWN_H` | 72 |
| `REST_NOTICE_H` | 48 |
| `REST_DAYS_PER_MONTH` | 2 |
| `REST_HORIZON_DAYS` | 365 |
| `SICK_DAYS_PER_MONTH` | 1 |
| `LOCKDOWN_MIN_H` / `LOCKDOWN_MAX_H` | 1 / 12 |
| `APPEALS_PER_7D` | 1 |
| `TZ_CHANGES_PER_MONTH` | 2 |
| `HEARTBEAT_INTERVAL_MIN` | 5 |
| `HEARTBEAT_GAP_VIOLATION_MIN` | 15 |
| `ABANDON_GAP_H` | 72 |
| `ABANDON_MIN_MISSED_WINDOWS` | 2 |
| `EXIT_FACTS_DAYS` | 30 |

`ALWAYS_ALLOW` (danh sách luôn được cho phép: origin của web app, origin của API, trang của extension, domain đăng nhập OAuth) được dựng lúc build extension, trong `apps/extension/src/origins.ts`, vì origin khác nhau theo môi trường. Domain đăng nhập là `SIGN_IN_HOSTS` trong `packages/config/src/extension.ts`.

---

## 2. Lịch và quota (`QUOTA`)

**Validate lịch.** Mỗi khung giờ phải:

- dài ít nhất 30 phút;
- nằm gọn trong một ngày;
- bắt đầu từ 01:00 trở đi;
- không chồng lên khung khác trong cùng ngày;
- không đè lên giờ không được đụng tới.

Ngoài ra, tổng thời lượng khung giờ của một ngày tối đa 8 giờ (`DAILY_CAP`), và khung giờ không được đè lên giờ không được đụng tới (`OVERLAPS_PROTECTED`). Giờ kết thúc có thể là `24:00` (nửa đêm cuối ngày); `00:00` ở giờ kết thúc nghĩa là vắt qua nửa đêm.

**Công thức**

- `tasksForWindow(w) = max(1, floor(hours(w) × tasksPerHour))`, trong đó `hours(w)` là **độ dài danh nghĩa** theo lịch tuần (`end_time − start_time`), không phụ thuộc giờ mùa hè.
- Thời điểm thực của khung (dùng cho chặn, nhắc, heartbeat) tính bằng Luxon; giờ địa phương không tồn tại được dời tới theo cách của Luxon. Giờ địa phương xuất hiện hai lần (ngày đổi về giờ chuẩn) lấy **lần đầu**, để khung giữ đúng độ dài thực như `QUOTA-14`. Luật này áp dụng cả cho 00:00 (mốc đầu ngày và `T(D)`) ở các múi đổi giờ lúc nửa đêm.
- `quota(D)` = 0 nếu D là ngày nghỉ hoặc ngày ốm đã duyệt; ngược lại bằng tổng `tasksForWindow` của các khung trong snapshot của D.
- `quotaRef(D) = max(1, ceil(Σ quota của 7 ngày trong lịch tuần đang áp dụng cho D / 7))`

| ID | Given | When | Then |
|---|---|---|---|
| QUOTA-01 | Khung 20:00–21:00, `tasksPerHour = 2` | Tính quota | 2 task |
| QUOTA-02 | Khung 20:00–20:45, `tasksPerHour = 2` | Tính quota | `floor(1.5) = 1` task |
| QUOTA-03 | Khung 20:00–20:20 | Validate lịch | Từ chối `WINDOW_TOO_SHORT` |
| QUOTA-04 | Khung 30 phút, `tasksPerHour = 1` | Tính quota | `max(1, floor(0.5)) = 1` task |
| QUOTA-05 | Hai khung 1h và 2h trong cùng ngày, `tasksPerHour = 2` | Tính quota | 2 + 4 = 6 |
| QUOTA-06 | Thứ Bảy không có khung giờ nào | Tính quota | 0, không giao task |
| QUOTA-07 | Ngày có khung giờ nhưng là ngày nghỉ đã duyệt | Tính quota | 0 |
| QUOTA-08 | Quota tuần `[2,2,2,2,2,0,4]` | Tính `quotaRef` | `ceil(14/7) = 2`, ngưỡng phá sản = 6 |
| QUOTA-09 | Quota tuần `[0,0,0,0,0,0,1]` | Tính `quotaRef` | 1, ngưỡng phá sản = 3 |
| QUOTA-10 | Khung 23:30–00:30 | Validate lịch | Từ chối `WINDOW_CROSSES_MIDNIGHT` |
| QUOTA-11 | Khung 00:30–01:30 | Validate lịch | Từ chối `WINDOW_TOO_EARLY` |
| QUOTA-12 | Khung 20:00–21:00 và 20:30–21:30 cùng ngày | Validate lịch | Từ chối `WINDOWS_OVERLAP` |
| QUOTA-13 | Khung 20:00–21:00 và 21:00–22:00 cùng ngày | Validate lịch | Hợp lệ (nửa mở, không chồng) |
| QUOTA-14 | `America/New_York`, ngày đổi về giờ chuẩn (01:00–02:00 diễn ra hai lần); khung 01:00–02:00, `tasksPerHour = 2` | Tính quota | 2 task: độ dài danh nghĩa là 1 giờ, dù thời gian thực là 2 giờ |
| QUOTA-15 | `America/New_York`, ngày chuyển sang giờ mùa hè (02:00 không tồn tại); khung 02:00–03:00, `tasksPerHour = 2` | Tính quota và thời điểm thực | Quota 2 task. Theo Luxon, cả hai đầu khung rơi vào 03:00 nên khung dài 0 phút và không có giờ khóa; task vẫn phải xong trong ngày |
| QUOTA-16 | Khung 23:00–24:00 | Validate lịch | Hợp lệ (kết thúc đúng nửa đêm, vẫn nằm trong ngày) |
| QUOTA-17 | Giờ sai định dạng (`25:00`, `ab:cd`) hoặc `24:00` ở giờ bắt đầu | Validate lịch | Từ chối `INVALID_TIME` |

---

## 3. Lập kế hoạch ngày (`PLAN`)

Với mỗi user, từ mốc quyết toán `T(D)`, chạy **rollover**: quyết toán ngày D, rồi lập kế hoạch ngày D+1. Lời gọi LLM được rải đều trong `PLAN_SPREAD_MIN` phút sau khi quyết toán xong. Quyết toán chờ tối đa 15 phút, cộng 30 phút rải, nên kế hoạch xong muộn nhất lúc 00:45, còn 15 phút trước khung sớm nhất (01:00).

Rollover chạy qua nhiều lần cron. Mỗi bước idempotent theo `day_plans` (`settled_at`, `planned_at`).

**Ngày đầu của hợp đồng.** Ký hợp đồng trong ngày D thì ngày đầu là D+1: snapshot của D+1 được tạo ngay lúc ký và lập kế hoạch luôn (`plan_after` = lúc ký). Ngày D không có snapshot nên không có quota và trạng thái chặn là `FREE`. Lập kế hoạch cho một ngày chỉ hợp lệ khi đó là ngày ngay sau ngày đã quyết toán, hoặc là ngày đầu của hợp đồng.

| ID | Given | When | Then |
|---|---|---|---|
| PLAN-01 | Đến `T(D)` | Rollover | Quyết toán D (kể cả thời gian chờ ở `SETTLE-07`) xong rồi mới lập D+1. Event `DAY_SETTLED` luôn đi trước `DAY_PLANNED` |
| PLAN-02 | Lập kế hoạch D+1 | — | Dùng trạng thái hợp đồng đang có hiệu lực tại thời điểm lập. Lưu snapshot: `tz`, danh sách khung giờ, `quota(D+1)`, `quotaRef(D+1)` |
| PLAN-03 | Trong ngày D+1, hợp đồng thay đổi (bất kỳ loại nào) | — | Snapshot của D+1 giữ nguyên; quota và khung giờ của D+1 không đổi. Riêng ngày ốm vẫn đặt quota về 0 (`REST-05`) |
| PLAN-04 | Đến giờ bắt đầu khung đầu tiên của D+1 mà chưa có kế hoạch | — | Event `PLAN_MISSING`; API sinh ngay task mẫu không cần LLM |
| PLAN-05 | D+1 là ngày nghỉ đã duyệt | Lập kế hoạch | Snapshot có quota 0 và danh sách khung giờ rỗng |
| PLAN-06 | Snapshot có các khung với `tasks` là 2 và 1 | Soạn task | Đúng `quota` task, gắn lần lượt vào khung theo thứ tự thời gian: 2 task cho khung đầu, 1 cho khung sau. Quota 0: không có task, không gọi AI, ngày vẫn được đánh dấu đã lập kế hoạch |
| PLAN-07 | Pool có candidate đã giao và chưa giao | Chọn candidate | Task mới từ pool dùng chung (LeetCode, model, repo): ưu tiên candidate chưa từng giao trong hợp đồng, rồi tag thuộc phần còn yếu, rồi độ khó hợp trình độ. Hết bài mới thì lấy bài giao ít lần nhất. Tài liệu của user: chương thuộc tuần hiện tại trong lộ trình trước, rồi chương được giao ít nhất, rồi chương yếu. Trong một ngày, cặp (loại task, candidate) không lặp, trừ khi pool không đủ |
| PLAN-08 | Đã đạt một bài LeetCode lúc nào đó | Lập kế hoạch | Bài vào hàng đợi ôn lại sau `REVIEW_INTERVALS_DAYS` (3, 7, 21 ngày) kể từ lần đạt gần nhất; đạt đủ số lần ôn thì ra khỏi hàng đợi. Loại task chỉ có quiz trên tài liệu của user chỉ dùng chương đã có task đạt trước đó. Bài ôn đang còn task chưa xong thì không giao lại. Không có candidate hợp lệ thì loại task đó không được giao |
| PLAN-09 | Trình độ `beginner` / `intermediate` / `advanced` | Chọn độ khó | Mức đích là `easy` / `medium` / `hard`. Trong 7 ngày gần nhất có ít nhất 2 task trượt hoặc quá giờ, và nhiều hơn số task đạt đúng giờ: hạ một mức (thấp nhất `easy`) |
| PLAN-10 | AI trả kế hoạch | Kiểm tra | Chỉ nhận khi: đúng số task; mọi candidate có trong pool và hợp với loại task; không lặp cặp (loại task, candidate); timebox nằm trong khoảng của loại task; không có URL trong các trường chữ; quiz đủ số câu, mỗi câu 4 phương án khác nhau. AI không viết tiêu đề (code ghép từ mẫu và tên candidate) và không viết các bước cho bài LeetCode, để không lộ hướng giải. Sai một điều thì bỏ cả câu trả lời và chuyển model kế tiếp |
| PLAN-11 | Mọi model đều lỗi, hoặc khung đầu tiên bắt đầu trong vòng `GUARD_LEAD_MIN` (10) phút mà chưa có kế hoạch | Lập kế hoạch | Sinh task mẫu từ cùng pool, không gọi AI, đúng số task của `PLAN-06`. Task mẫu không có quiz sẵn; quiz được soạn khi cần (M9) |
| PLAN-12 | Hệ thống lập kế hoạch cho D trễ, hoặc không lập được | Lập kế hoạch, quyết toán D | Khung giờ đã bắt đầu quá `LATE_START_MIN` (15) phút lúc lập thì không có task, và quota của D giảm tương ứng. Khung cuối cũng đã quá mốc đó thì không giao gì cho D. Ngày chưa từng có kế hoạch được quyết toán như quota 0: không nợ thêm, streak theo `STREAK-04` hoặc `STREAK-05`. User không chịu phạt vì lỗi của hệ thống |

---

## 4. Quyết toán (`SETTLE`)

`T(D)` = 00:00 của ngày D+1 theo múi giờ trong snapshot của D.

**Đủ quota ngày D** khi số task thỏa mãn **tất cả** các điều kiện sau lớn hơn hoặc bằng `quota(D)` trong snapshot:

- `date = D`;
- không phải nợ tại thời điểm nộp;
- có một lần nộp với `submitted_at < T(D)`;
- lần nộp đó nhận kết quả đạt trước khi quyết toán của user chạy (muộn nhất là `T(D) + 15 phút`).

| ID | Given | When | Then |
|---|---|---|---|
| SETTLE-01 | Quota 2, đạt 2, nợ 0 | Quyết toán D | Nợ 0; đủ quota; streak theo `STREAK-01` |
| SETTLE-02 | Quota 2, đạt 1, còn 1 task `scheduled` | Quyết toán D | Task đó `is_debt = true`, `debt_since = D`; nợ +1; ledger `+1 reason=unfinished`; event `TASK_DEBTED`; streak về 0 |
| SETTLE-03 | Quota 2, cả 2 task `active`/`scheduled` | Quyết toán D | Nợ +2 |
| SETTLE-04 | Trong ngày D, một task thường đã trượt hết lượt (đã thành nợ ở `DEBT-04`) | Quyết toán D | Không cộng nợ lần nữa cho task đó |
| SETTLE-05 | Còn 2 task nợ từ các ngày trước | Quyết toán D | Vẫn là 2, không đếm lại |
| SETTLE-06 | Snapshot của D có `tz = Asia/Ho_Chi_Minh`, D = 2026-12-07 | Tính `T(D)` | `2026-12-07T17:00:00Z` |
| SETTLE-07 | Lúc `T(D)` có một task `submitted` (nộp lúc 23:58) đang chờ AI chấm | Quyết toán | Chờ tối đa 15 phút. Có kết quả đạt trong thời gian chờ thì tính cho D. Hết 15 phút chưa có kết quả thì task thành nợ (`SETTLE-02`), vẫn giữ `status = submitted`; nếu sau đó có kết quả đạt thì tính là trả nợ (`DEBT-03`) |
| SETTLE-08 | Ngày D là ngày nghỉ, không có task | Quyết toán D | Nợ không đổi; streak theo `STREAK-04` hoặc `STREAK-05` |
| SETTLE-09 | Quyết toán D đã chạy rồi (`day_plans.settled_at` đã có giá trị) | Chạy lại | Không thay đổi gì (idempotent) |
| SETTLE-10 | Task của D nộp lúc 00:01 ngày D+1 và đạt | Quyết toán D | Không tính cho D. Task đã thành nợ lúc `T(D)`, nên lần đạt này tính là trả nợ |

---

## 5. Nợ (`DEBT`)

| ID | Given | When | Then |
|---|---|---|---|
| DEBT-01 | Nợ > 0 | User bắt đầu một task thường | Từ chối `DEBT_FIRST` |
| DEBT-02 | Có task nợ với `debt_since` là D1 và D2 (D1 < D2) | User bắt đầu task nợ D2 | Từ chối `OLDEST_DEBT_FIRST`. Cùng `debt_since` thì xếp theo `created_at` |
| DEBT-03 | Một task nợ được nghiệm thu đạt | Ghi kết quả | Nợ −1; ledger `−1 reason=paid`; event `DEBT_PAID` |
| DEBT-04 | Một task thường trượt lần nộp thứ 2 | Ghi kết quả | Task gốc `failed`; tạo task tương đương (`origin_task_id`, `is_debt = true`, `debt_since` = ngày địa phương của lúc chấm theo `tz` của snapshot chứa thời điểm đó, `scheduled`); nợ +1; ledger `+1 reason=failed`; event `TASK_VARIANT_REQUESTED` |
| DEBT-05 | Một task nợ trượt lần nộp thứ 2 | Ghi kết quả | Task đó `failed`; tạo task tương đương mới, **thừa hưởng `debt_since`**; nợ giữ nguyên |
| DEBT-06 | Hôm nay user trả 1 task nợ | Kiểm tra đủ quota hôm nay | Task nợ không được tính vào quota hôm nay |
| DEBT-07 | Một task của D thành nợ lúc quyết toán | User làm và đạt vào ngày D+1 | Được phép, tính là trả nợ (`DEBT-03`), không tính vào quota của D hay D+1 |
| DEBT-08 | Bất kỳ lúc nào | Kiểm tra bất biến | Tổng delta trong ledger bằng số task nợ đang mở |

---

## 6. Phá sản (`BANK`)

| ID | Given | When | Then |
|---|---|---|---|
| BANK-01 | `quotaRef` trong snapshot của D cho ngưỡng 6; sau khi cộng nợ lúc quyết toán, nợ = 6 | Quyết toán | Phá sản: mọi task nợ đang mở thành `cancelled` (`reason=bankrupt`); ledger `−6 reason=bankrupt` (một dòng cho mỗi task); khóa phá sản trong `[T(D), T(D) + 48h)`; streak = 0; ghi `discipline_records`; event `BANKRUPTCY` |
| BANK-02 | Ngưỡng 6, nợ = 5 | Quyết toán | Không phá sản |
| BANK-03 | Trong ngày, nợ chạm 6 do task trượt | Ngay lúc đó | Chưa phá sản. Chỉ xét lúc quyết toán |
| BANK-04 | Đang khóa phá sản | User yêu cầu mở khẩn cấp | Từ chối `LOCKDOWN_ACTIVE` |
| BANK-05 | Đang khóa phá sản | Rollover chạy | Vẫn lập kế hoạch và giao task như bình thường |

---

## 7. Streak (`STREAK`)

Nợ trong các luật dưới đây là số nợ **sau** khi cộng nợ của chính lần quyết toán đó. "Mở khẩn cấp trong ngày D" là lần cấp có `granted_at ∈ [starts_at(D), T(D))`; ngày có mở khẩn cấp luôn kết thúc với streak 0, kể cả khi quota = 0.

| ID | Given | When | Then |
|---|---|---|---|
| STREAK-01 | Quota > 0, đủ quota, nợ = 0, và trong ngày D không có lần mở khẩn cấp nào được cấp | Quyết toán | +1 |
| STREAK-02 | Quota > 0, thiếu quota | Quyết toán | 0 |
| STREAK-03 | Quota > 0, đủ quota, nhưng còn nợ cũ | Quyết toán | 0 |
| STREAK-04 | Quota = 0, nợ = 0, không có mở khẩn cấp | Quyết toán | Giữ nguyên |
| STREAK-05 | Quota = 0, nợ > 0 | Quyết toán | 0 |
| STREAK-06 | Mở khẩn cấp được cấp lúc 18:00 ngày D, cuối ngày đủ quota và nợ = 0 | Lúc cấp và lúc quyết toán D | Về 0 ngay lúc cấp; quyết toán D **không** cộng +1. Ngày D kết thúc với streak 0 |
| STREAK-07 | Phá sản | Ngay lúc đó | 0 |

---

## 8. Trạng thái chặn (`ENF`)

`computeEnforcement(state, now)` trả về trạng thái đầu tiên khớp:

1. `LOCKDOWN_WHITELIST` (phiên nhốt)
2. `LOCKDOWN_BANKRUPT`
3. `EMERGENCY`
4. `DEBT_LOCK`: nợ > 0 và **không** ở trong một khung giờ của snapshot hôm nay có `quota(hôm nay) > 0`
5. `WINDOW_LOCK` hoặc `BUDGET`: đang trong một khung giờ của snapshot hôm nay và `quota(hôm nay) > 0`. `BUDGET` chỉ khi nợ 0, đủ quota và còn ngân sách; còn lại là `WINDOW_LOCK`
6. `FREE`

Hợp đồng không còn `active` thì luôn là `FREE` (`EXIT-01`).

**Chính sách chặn** (`blockPolicy(state, contract)`)

| Trạng thái | Hợp đồng dùng danh sách đen | Hợp đồng dùng danh sách trắng |
|---|---|---|
| `FREE`, `EMERGENCY`, `BUDGET` | Không chặn | Không chặn |
| `WINDOW_LOCK` | Chặn danh sách đen | Chặn mọi domain ngoài danh sách trắng |
| `DEBT_LOCK`, `LOCKDOWN_BANKRUPT` | Chặn danh sách đen | Chặn danh sách đen |
| `LOCKDOWN_WHITELIST` | Chặn mọi domain ngoài danh sách trắng | Chặn mọi domain ngoài danh sách trắng |

- **Mọi trạng thái** đều luôn cho phép `ALWAYS_ALLOW`.
- **Trong phiên làm**, `allowedDomains` của task đang `active` luôn được cho phép, kể cả khi nằm trong danh sách đen. Việc lạc đề do `SESS` xử lý.
- **Mọi hợp đồng bắt buộc có danh sách đen** (ít nhất 1 mục), kể cả khi dùng chế độ danh sách trắng. Danh sách trắng bắt buộc khi dùng chế độ trắng.

| ID | Given | When | Then |
|---|---|---|---|
| ENF-01 | Đang trong phiên nhốt | Tính | `LOCKDOWN_WHITELIST` |
| ENF-02 | Đang khóa phá sản, ngoài khung giờ, nợ 0 | Tính | `LOCKDOWN_BANKRUPT` |
| ENF-03 | Phiên nhốt và khóa phá sản cùng lúc | Tính | `LOCKDOWN_WHITELIST` |
| ENF-04 | Đang mở khẩn cấp, nợ > 0 | Tính | `EMERGENCY` |
| ENF-05 | Nợ > 0, ngoài khung giờ | Tính | `DEBT_LOCK` |
| ENF-06 | Ngày nghỉ, nợ > 0 | Tính | `DEBT_LOCK` |
| ENF-07 | Ngày nghỉ hoặc ngày ốm, nợ 0 | Tính | `FREE` |
| ENF-08 | Trong khung giờ, chưa đủ quota, nợ 0 | Tính | `WINDOW_LOCK`. "Đủ quota" dùng định nghĩa ở §4 với mốc `now` thay cho `T(D)` |
| ENF-09 | Trong khung giờ, đủ quota, nợ 0, đã dùng 20/60 phút ngân sách | Tính | `BUDGET` |
| ENF-10 | Trong khung giờ, đủ quota, đã dùng 60/60 phút | Tính | `WINDOW_LOCK` |
| ENF-11 | Ngoài khung giờ, nợ 0 | Tính | `FREE` |
| ENF-12 | Đang `BUDGET`, user ở trên domain thuộc danh sách đen | Mỗi phút | Ngân sách đã dùng +1. Ngoài `BUDGET` thì không đếm. Ngân sách lưu theo ngày, nên reset lúc quyết toán: ngày mới bắt đầu từ 0 |
| ENF-13 | Hết 15 phút mở khẩn cấp | Tính | Quay về trạng thái theo thứ tự ưu tiên; event `EMERGENCY_EXPIRED` |
| ENF-14 | Hợp đồng dùng danh sách trắng, nợ > 0, ngoài khung giờ | Tính chính sách | `DEBT_LOCK`, chỉ chặn danh sách đen; domain không nằm trong danh sách đen vẫn mở |
| ENF-15 | Bất kỳ trạng thái nào | Truy cập origin của web app, API hoặc trang của extension | Luôn được mở |
| ENF-16 | Đang trong phiên làm của task có `allowedDomains = [youtube.com]`, và youtube.com nằm trong danh sách đen | Tính chính sách | youtube.com được mở trong phiên; hết phiên thì chặn lại theo trạng thái |
| ENF-17 | Ngày không có khung giờ (quota 0), nợ 0 | Tính | `FREE` |
| ENF-18 | Đang trong khoảng hở do đổi múi giờ về phía tây (`TZ-06`) | Tính | `FREE` nếu nợ 0; `DEBT_LOCK` nếu nợ > 0 |
| ENF-20 | Hợp đồng dùng danh sách trắng, nợ > 0, đang trong khung giờ (quota > 0) | Tính trạng thái và chính sách | `WINDOW_LOCK`, chặn mọi domain ngoài danh sách trắng. Với hợp đồng dùng danh sách đen thì chặn danh sách đen. Không bao giờ `BUDGET` khi còn nợ |
| ENF-19 | Validate danh sách chặn | — | Danh sách đen rỗng: `BLACKLIST_REQUIRED`. Chế độ trắng mà danh sách trắng rỗng: `WHITELIST_REQUIRED`. Một domain nằm ở cả hai danh sách, hoặc là subdomain của một domain ở danh sách kia: `DOMAIN_CONFLICT` |

---

## 9. Mở khẩn cấp (`EMG`)

- Câu cam kết được so sau khi chuẩn hóa Unicode (NFC), bỏ khoảng trắng hai đầu và gộp khoảng trắng liên tiếp; vẫn phân biệt hoa thường và dấu.
- Lúc xác nhận vẫn kiểm tra lại khóa toàn bộ (`LOCKDOWN_ACTIVE`).
- Giới hạn đếm theo `granted_at`: yêu cầu hết hạn mà không được cấp không tính.

| ID | Given | When | Then |
|---|---|---|---|
| EMG-01 | Không khóa toàn bộ, 0 lần được cấp trong 7 ngày | Yêu cầu lúc 20:00; xác nhận lúc 20:35 với đúng câu cam kết | Được cấp, mở trong `[20:35, 20:50)`; streak = 0; ghi `discipline_records`; event `EMERGENCY_GRANTED` |
| EMG-02 | Đã yêu cầu lúc 20:00 | Xác nhận lúc 20:20 | Từ chối `NOT_YET_ELIGIBLE` |
| EMG-03 | Đã yêu cầu lúc 20:00 (cửa sổ xác nhận là `[20:30, 20:40)`) | Xác nhận lúc đúng 20:40 | Từ chối `REQUEST_EXPIRED` |
| EMG-04 | Đang trong cửa sổ xác nhận | Gõ sai câu cam kết | Từ chối `SENTENCE_MISMATCH`; yêu cầu vẫn còn hiệu lực đến hết cửa sổ |
| EMG-05 | Đã được cấp 2 lần trong 7 ngày trượt | Yêu cầu mới | Từ chối `LIMIT_REACHED` |
| EMG-06 | Lần được cấp gần nhất cách đây đúng 168h | Yêu cầu mới | Lần đó không còn tính vào giới hạn |
| EMG-07 | Các yêu cầu đã hết hạn mà không được cấp | Kiểm tra giới hạn | Không tính vào giới hạn |
| EMG-08 | Đang có một yêu cầu chờ | Yêu cầu thêm | Từ chối `REQUEST_PENDING` |
| EMG-09 | Đang ở bất kỳ trạng thái khóa toàn bộ nào | Yêu cầu | Từ chối `LOCKDOWN_ACTIVE` |
| EMG-10 | Được cấp khi nợ > 0 | Sau khi cấp | Nợ không đổi |
| EMG-11 | — | Mở trang mở khẩn cấp | Cho biết: lý do yêu cầu mới sẽ bị từ chối (nếu có), yêu cầu đang chờ với giờ được xác nhận và giờ hết hạn, giờ đóng lại nếu đang mở, số lần được cấp còn lại trong 7 ngày. Câu phải gõ là câu cam kết của chính hợp đồng. Giờ hiển thị theo múi giờ của ngày đang mở, không theo hồ sơ |

---

## 10. Phiên làm và lượt nộp (`SESS`, `ATT`)

Nhắc bắt đầu và vi phạm `late_start` tính **theo khung giờ**, không theo từng task. Bắt đầu một task nợ cũng được tính là đã bắt đầu. Một phiên đang chạy từ trước giờ bắt đầu khung cũng tính.

- `SESS-01` xét **phiên làm mở** (§0). Làm tiếp một task `active` không có phiên là một lần bắt đầu bình thường, vẫn theo `DEBT-01`, `DEBT-02`. Bắt đầu lại task đang có phiên mở thì không đổi gì.
- Nộp bài phải nộp từ trong phiên; mỗi lần nộp tăng `attempts`. Bộ quiz của lần bắt đầu là `quiz_version = attempts + 1`.
- Thời gian làm ở `SESS-07` đo theo phiên hiện tại. Phiên tự hết hạn đúng lúc đạt `OVERTIME_FACTOR × timebox` (`SESS-12`): phiên kết thúc tại mốc đó, gắn cờ quá giờ (`sessions.overtime_at`), task vẫn `active`; muốn nộp thì bắt đầu phiên mới.
- Ngày không còn việc phải làm (`SESS-11`) thì không có nhắc lẫn `late_start`.
- Lần nộp có nhiều verifier đạt khi mọi verifier đạt; verifier trượt đầu tiên được ghi vào `submissions.verifier` (`ATT-04`, `APL-03`).

| ID | Given | When | Then |
|---|---|---|---|
| SESS-01 | Đang có một task `active` | Bắt đầu task khác | Từ chối `ANOTHER_TASK_ACTIVE` |
| SESS-02 | Khung 20:00–22:00; từ 20:00 user chưa bắt đầu task nào (thường hay nợ) | Lúc 20:15 | Event `REMIND_START` |
| SESS-03 | Như trên | Lúc 20:30 | Vi phạm `late_start`, tối đa 1 lần mỗi khung giờ |
| SESS-04 | Đang trong phiên, mở domain lạc đề | Ghi nhận | Vi phạm `off_task`; đếm 1, 2, … |
| SESS-05 | Phiên có 2 vi phạm `off_task` | Vi phạm thứ 3 | Phiên bị hủy; task về `scheduled`; đồng hồ reset; số lượt nộp không đổi; event `SESSION_VOIDED` |
| SESS-06 | Không có phiên nào đang chạy | Mở domain lạc đề | Không tính vi phạm (việc chặn do `ENF` lo) |
| SESS-07 | Timebox 35 phút | Thời gian làm đạt 70 phút | Event `OVERTIME_FLAGGED` (hệ số ≥ 2), planner dùng để giảm độ khó lần sau; không phạt |
| SESS-08 | Hết timebox, chưa hết ngày | Nộp bài | Được phép |
| SESS-09 | Còn nợ; lúc 20:10 user bắt đầu một task nợ | — | Tính là đã bắt đầu khung giờ: không có `REMIND_START`, không có `late_start` |
| SESS-10 | Trong khung giờ, xong một task lúc 20:40, còn task phải làm, không có task nào `active` | Lúc 20:55 | Event `IDLE_REMIND`; không tính vi phạm |
| SESS-11 | Trong khung giờ, không còn task nào phải làm (kể cả nợ) | — | Không nhắc gì |
| SESS-12 | Timebox 35 phút, phiên bắt đầu 20:00, không nộp | Lúc 21:10 | Phiên kết thúc tại 21:10, event `OVERTIME_FLAGGED`; `allowedDomains` của task không còn được mở; task vẫn `active`; nộp bài cần bắt đầu phiên mới. Phiên đã hết hạn không tính là đang làm cho nhắc và `late_start` |
| ATT-01 | Lần nộp thứ 1 trượt | Ghi kết quả | `attempts = 1/2`; task về `active` |
| ATT-02 | Lần nộp thứ 2 trượt | Ghi kết quả | Task `failed`; áp dụng `DEBT-04` hoặc `DEBT-05` |
| ATT-03 | Thử lại một task có quiz | Bắt đầu lần thử lại | Phải dùng bộ quiz mới (`quiz_version + 1`) |
| ATT-04 | Verifier gồm `leetcode_ac` rồi `quiz` | AC đạt nhưng quiz trượt | Cả lần nộp tính là trượt |

---

## 11. Sửa hợp đồng (`CHG`)

**Nhóm field**

- **Nhóm lịch:** khung giờ, `tasksPerHour`, deadline, mục tiêu, playbook.
- **Nhóm chặn:** danh sách đen, danh sách trắng, chế độ chặn, ngân sách giải trí.
- **Giờ không được đụng tới:** không thuộc nhóm nào (xem `CHG-09`).

**Thời điểm có hiệu lực**

| | Siết | Nới |
|---|---|---|
| Nhóm lịch | Từ ngày kế tiếp (lần lập kế hoạch tiếp theo) | Từ 00:00 của ngày đầu tiên bắt đầu ở hoặc sau `now + 72h` |
| Nhóm chặn | Ngay lập tức | Đúng `now + 72h` |

**Hợp đồng đang có hiệu lực** tại `now` = hợp đồng gốc, áp lần lượt các thay đổi chưa hủy có `effective_at ≤ now`. Core tính trực tiếp như vậy, nên kết quả không phụ thuộc lúc job `apply-changes` chạy. Job chỉ ghi kết quả vào DB (`applied_at`) và chạy kiểm tra khả thi.

**Phân loại** so với hợp đồng đang có hiệu lực tại `now`.

- Sửa một khung giờ chỉ là **siết** khi cùng thứ và khoảng mới chứa khoảng cũ (thuần kéo dài). Mọi kiểu dời khác, kể cả dời kèm kéo dài, là **nới**.
- Field không có trong bảng thuộc nhóm lịch.
- Yêu cầu mới nhất trên một field (một khung giờ, một domain, một giá trị) **thay thế** mọi yêu cầu cũ hơn của field đó chưa có hiệu lực lúc yêu cầu mới được gửi. Một yêu cầu đã bị hủy vẫn thay thế. Vì vậy một thay đổi siết **chưa có hiệu lực** có thể bị rút lại bằng cách gửi lại giá trị hiện tại (giá trị đang áp dụng không bao giờ lỏng ra); `CHG-04` chỉ nói về nút hủy.
- Lịch được validate ở mọi mốc hiệu lực đang chờ (`CHG-06`); danh sách chặn được validate ở trạng thái cuối cùng.

| Thay đổi | Loại |
|---|---|
| Tăng `tasksPerHour` | Siết |
| Giảm `tasksPerHour` | Nới |
| Thêm hoặc kéo dài khung giờ | Siết |
| Xóa hoặc rút ngắn khung giờ | Nới |
| Dời khung giờ sang giờ khác (giữ nguyên độ dài) | Nới |
| Kéo deadline sớm hơn | Siết |
| Lùi deadline | Nới |
| Đổi nội dung hoặc chỉ tiêu của mục tiêu | Nới |
| Đổi playbook (task nợ cũ vẫn giữ và vẫn phải trả) | Nới |
| Giảm ngân sách giải trí | Siết |
| Tăng ngân sách giải trí | Nới |
| Thêm domain vào danh sách đen / bỏ khỏi danh sách trắng | Siết |
| Bỏ domain khỏi danh sách đen / thêm vào danh sách trắng | Nới |
| Danh sách đen → danh sách trắng | Siết (thời điểm: xem `CHG-12`) |
| Danh sách trắng → danh sách đen | Nới |
| Bất kỳ field nào không có trong bảng | Nới |

| ID | Given | When | Then |
|---|---|---|---|
| CHG-01 | Patch chỉ gồm thay đổi siết thuộc nhóm chặn | Gửi | Áp dụng ngay; event `CHANGE_APPLIED` |
| CHG-02 | Patch chỉ gồm thay đổi nới thuộc nhóm chặn | Gửi | Lên lịch `effective_at = now + 72h`; event `CHANGE_SCHEDULED` |
| CHG-03 | Patch lẫn lộn | Gửi | Tách thành các bản ghi theo cặp (nhóm, loại); mỗi bản ghi có thời điểm hiệu lực riêng theo bảng trên |
| CHG-04 | Đang có một thay đổi nới chờ | User hủy | Hủy ngay, không có cooldown |
| CHG-05 | Thay đổi nới đã qua `effective_at` | Job `apply-changes` chạy | Ghi vào hợp đồng (`applied_at`); chạy lại kiểm tra khả thi và lưu kết quả (không chặn). Chạy lại thì không làm gì (idempotent) |
| CHG-06 | Thay đổi (siết hay nới) làm một ngày vượt 8 giờ cam kết | Gửi | Từ chối `DAILY_CAP` |
| CHG-07 | 15:00 ngày D, thêm một khung giờ (siết, nhóm lịch) | Gửi | Có hiệu lực từ D+1; quota và khung giờ của D không đổi (`PLAN-03`) |
| CHG-08 | Thứ Hai 15:00, xóa một khung giờ (nới, nhóm lịch) | Gửi | `now + 72h` = Thứ Năm 15:00, nên hiệu lực từ 00:00 Thứ Sáu |
| CHG-09 | Thêm giờ không được đụng tới | Gửi | Nếu đè lên khung giờ đang có hoặc đang chờ hiệu lực: từ chối `OVERLAPS_WINDOW`. Nếu không đè: áp dụng ngay. Xóa hoặc thu hẹp giờ không được đụng tới: luôn áp dụng ngay |
| CHG-10 | Patch có field không có trong bảng phân loại | Gửi | Coi là Nới |
| CHG-11 | Thay đổi nới nhóm chặn có `effective_at` = 15:00; job `apply-changes` chạy lúc 15:40 | Tính trạng thái chặn lúc 15:05 | Dùng giá trị mới, vì hợp đồng có hiệu lực đã gồm thay đổi này |
| CHG-12 | Đang ở danh sách đen; bản sửa chuyển sang danh sách trắng, trong đó còn site được phép chưa có hiệu lực | Gửi | Việc chuyển chế độ đi cùng nhóm nới: hiệu lực sau 72 giờ, hủy được. Chuyển ngay thì trong 72 giờ đó mọi site đều bị khóa trong ca. Mọi site được phép đã có hiệu lực thì chuyển ngay |

---

## 12. Ngày nghỉ (`REST`)

Giới hạn mỗi tháng (`REST_DAYS_PER_MONTH`, `SICK_DAYS_PER_MONTH`) đếm theo **tháng của ngày nghỉ**, không theo ngày gửi yêu cầu. Ngày nghỉ đã hủy không tính.

- Ngày ốm chỉ xin được cho **hôm nay**. Snapshot hôm nay về quota 0 và **không còn khung giờ**, nên không có nhắc, `late_start`, `heartbeat_gap` hay `WINDOW_LOCK`.
- Xin trùng một ngày đã duyệt: `ALREADY_REQUESTED`. Chỉ hủy được ngày nghỉ thường chưa tới (`NOT_CANCELLABLE`).

| ID | Given | When | Then |
|---|---|---|---|
| REST-01 | Thứ Hai 19:00 | Xin nghỉ Thứ Năm (53 giờ trước 00:00 Thứ Năm) | Được duyệt; event `REST_DAY_APPROVED` |
| REST-02 | Thứ Hai 19:00 | Xin nghỉ Thứ Tư (29 giờ) | Từ chối `NOTICE_TOO_SHORT` |
| REST-03 | Đã có 2 ngày nghỉ trong tháng | Xin thêm | Từ chối `MONTHLY_LIMIT` |
| REST-04 | Xin nghỉ một ngày trong quá khứ | Gửi | Từ chối `RETROACTIVE` |
| REST-05 | 15:00, xin ngày ốm cho hôm nay | Gửi | Được duyệt ngay; các task thường chưa đạt của hôm nay thành `cancelled` (không thành nợ); quota hôm nay = 0; ghi `discipline_records` (`sick_day`) |
| REST-06 | Đã dùng 1 ngày ốm trong tháng | Xin thêm | Từ chối `MONTHLY_LIMIT` |
| REST-07 | Đang có nợ | Ngày nghỉ hoặc ngày ốm | Nợ không đổi; task nợ vẫn phải trả; `ENF-06` áp dụng |
| REST-08 | Ngày nghỉ đã duyệt chưa tới | User hủy | Hủy được; lượt nghỉ của tháng được hoàn lại. Hủy thì xóa khỏi DB. Ngày đó đã có bản kế hoạch (đổi múi giờ về phía tây thì có trước 00:00) thì từ chối `NOT_CANCELLABLE` |
| REST-09 | Thứ Hai 00:00 | Xin nghỉ Thứ Tư (đúng 48 giờ) | Được duyệt |
| REST-10 | Ngày 30/11; tháng 12 đã có 2 ngày nghỉ, tháng 11 chưa có ngày nào | Xin nghỉ 03/12 | Từ chối `MONTHLY_LIMIT` (đếm theo tháng 12) |
| REST-11 | — | Xin nghỉ một ngày xa hơn 365 ngày (`REST_HORIZON_DAYS`) | Từ chối `TOO_FAR` |

---

## 13. Phiên nhốt (`LOCK`)

Thời lượng là số giờ nguyên từ 1 đến 12. Được bắt đầu phiên nhốt khi đang khóa phá sản (chặt hơn).

| ID | Given | When | Then |
|---|---|---|---|
| LOCK-01 | — | Bắt đầu phiên nhốt 0,5 giờ hoặc 13 giờ | Từ chối `INVALID_DURATION` (1 giờ và 12 giờ đều hợp lệ) |
| LOCK-02 | — | Bắt đầu phiên nhốt 3 giờ | Bắt đầu ngay; event `LOCKDOWN_STARTED` |
| LOCK-03 | Đang trong phiên nhốt | User hủy | Từ chối `CANNOT_CANCEL` |
| LOCK-04 | Đang trong phiên nhốt | Bắt đầu phiên nhốt mới | Từ chối `ALREADY_LOCKED` |
| LOCK-05 | Hợp đồng dùng danh sách đen, danh sách trắng rỗng | Bắt đầu phiên nhốt | Hợp lệ. Trong phiên chỉ mở `ALWAYS_ALLOW` và `allowedDomains` của task đang làm. UI phải cảnh báo điều này trước khi bắt đầu |

---

## 14. Khiếu nại (`APL`)

Cửa sổ khiếu nại đóng tại mốc quyết toán. **Không bao giờ quyết toán lại một ngày.**

- "Bắt đầu task khác" ở `APL-04` gồm mọi phiên bắt đầu sau lần chấm trượt, kể cả phiên làm lại chính task đó.
- Thắng ở lượt 1 (task đang `active`): task `active → passed`.
- Kết quả khiếu nại đến sau `T(D) + 15 phút` được ghi là thua.

| ID | Given | When | Then |
|---|---|---|---|
| APL-01 | Lần nộp gần nhất bị AI chấm trượt (`ai_text`, `ai_image`, `ai_audio`); chưa khiếu nại trong 7 ngày | Khiếu nại | Chấm lại bằng model khác. Nếu lật kết quả: lần nộp tính là đạt; mọi hệ quả của lần trượt đó bị đảo ngược (task tương đương bị `cancelled` với `cancel_reason = appeal`; nếu lần trượt là của task thường và đã cộng nợ ở `DEBT-04` thì ledger `−1 reason=appeal`). Event `APPEAL_RESOLVED` |
| APL-02 | Đã khiếu nại trong 7 ngày trượt | Khiếu nại | Từ chối `APPEAL_LIMIT` |
| APL-03 | Kết quả từ `leetcode_ac`, `github_commit` hoặc `quiz` | Khiếu nại | Từ chối `NOT_APPEALABLE` |
| APL-04 | Sau lần trượt đó, user đã bắt đầu task khác, **hoặc** đã qua `T(D)` của ngày chứa lần nộp | Khiếu nại | Từ chối `APPEAL_WINDOW_CLOSED` |
| APL-05 | Khiếu nại gửi lúc 23:58 ngày D | Quyết toán D | Quyết toán chờ kết quả khiếu nại tối đa 15 phút (như `SETTLE-07`). Có kết quả trong thời gian đó thì áp dụng; không có thì khiếu nại coi như thua và không xét lại |
| APL-07 | Đang có khiếu nại chờ kết quả cho một lần trượt của task X | User bắt đầu X hoặc task tương đương của X | Từ chối `APPEAL_PENDING`. Khiếu nại quá `T(D) + 15 phút` mà chưa có kết quả thì được đóng là thua, và task được bắt đầu lại bình thường |
| APL-06 | Task nợ trượt lần 2 (`DEBT-05` đã tạo task tương đương, nợ giữ nguyên); khiếu nại thắng | Ghi kết quả | Task nợ gốc `failed → passed`; task tương đương `cancelled` (`cancel_reason = appeal`); nợ −1; ledger `−1 reason=paid`; events `DEBT_PAID` và `APPEAL_RESOLVED` |
| APL-08 | Khiếu nại được nhận | Chấm lại | Dùng model khác model đã chấm. Thắng khi lần chấm lại đạt **và** mọi verifier khác của lần nộp đều đạt. Không gọi được model nào thì thử lại cho tới khi hết hạn ở `APL-05` |

---

## 15. Kiểm tra khả thi (`FEAS`)

**Công thức**

- `days` = số ngày lịch từ ngày hiệu lực đến deadline (tính cả hai đầu)
- `scheduledHours` = tổng số giờ khung giờ theo lịch tuần của từng ngày trong khoảng đó
- `restDays = REST_DAYS_PER_MONTH × days / 30` (giữ phần lẻ, không làm tròn)
- `avgWorkDayHours` = tổng giờ khung trong lịch tuần / số ngày có khung trong lịch tuần
- `committedHours = scheduledHours − restDays × avgWorkDayHours`

| ID | Given | When | Then |
|---|---|---|---|
| FEAS-01 | Ước tính `[100, 200]`, `committedHours = 90` | Kiểm tra | `reject` |
| FEAS-02 | Ước tính `[100, 200]`, `committedHours = 120` | Kiểm tra | `ok_with_warning` (điểm giữa = 150) |
| FEAS-03 | Ước tính `[100, 200]`, `committedHours = 150` | Kiểm tra | `ok` |
| FEAS-04 | Một ngày có tổng khung giờ 8,5 giờ | Kiểm tra | `reject` với `DAILY_CAP` |
| FEAS-05 | Khung giờ đè lên giờ không được đụng tới | Kiểm tra | `reject` với `OVERLAPS_PROTECTED` |
| FEAS-06 | Ước tính không hợp lệ (`min > max` hoặc âm) | Kiểm tra | Lỗi `INVALID_ESTIMATE` (lỗi phía AI, gọi lại) |
| FEAS-07 | Từ 2027-01-04 (Thứ Hai) đến 2027-01-31; Thứ Hai đến Thứ Sáu mỗi ngày 2 giờ | Tính `committedHours` | `days = 28`, `scheduledHours = 40`, `restDays = 1,8667`, `avgWorkDayHours = 2`, `committedHours ≈ 36,27` |
| FEAS-08 | Một ngày có tổng khung giờ đúng 8,0 giờ | Kiểm tra | Hợp lệ |

---

## 16. Múi giờ (`TZ`)

Yêu cầu đổi sang múi không hợp lệ (`INVALID_TIMEZONE`), trùng múi hiện tại (`SAME_TIMEZONE`) hoặc khi đang có một lần đổi chờ hiệu lực (`CHANGE_PENDING`) đều bị từ chối. Giới hạn tháng đếm theo tháng địa phương của `effective_at`.

**Ngày đầu tiên theo múi giờ mới.** Gọi `T` là mốc quyết toán của ngày D theo múi giờ cũ. Việc đổi múi giờ có hiệu lực tại `T`.

- Ngày đầu tiên theo múi giờ mới mang nhãn **D+1**.
- Ngày đó bắt đầu tại `max(T, 00:00 của D+1 theo múi mới)` và kết thúc tại 00:00 của D+2 theo múi mới.
- Khung giờ của D+1 có giờ bắt đầu trước mốc bắt đầu ngày thì bị bỏ khỏi snapshot, kể cả khung vắt qua mốc (không cắt ngắn khung).
- Nếu `T` sớm hơn 00:00 của D+1 theo múi mới (đổi về phía tây), khoảng giữa hai mốc **không thuộc ngày nào**: không có quota, không có khung giờ.

| ID | Given | When | Then |
|---|---|---|---|
| TZ-01 | Hồ sơ `Asia/Ho_Chi_Minh`; lúc 15:00 ngày D yêu cầu đổi múi giờ | Gửi | Ghi vào `timezone_changes` với hiệu lực tại `T`; event `TZ_CHANGE_SCHEDULED`. Ngày D vẫn quyết toán theo múi giờ cũ |
| TZ-02 | Đã đổi 2 lần trong tháng | Đổi lần 3 | Từ chối `TZ_LIMIT` |
| TZ-03 | Extension thấy múi giờ của máy khác hồ sơ | Ghi nhận | Event `TZ_MISMATCH` (hỏi user), không tự đổi. Hai múi có cùng độ lệch lúc này và ở mỗi mốc 30 ngày trong 12 mốc tới thì coi như một (Chrome có thể báo tên cũ `Asia/Saigon` thay cho `Asia/Ho_Chi_Minh`). Trình duyệt trên web cũng kiểm tra như vậy |
| TZ-04 | `tz = America/New_York`, ngày chuyển giờ mùa hè | Tính mốc quyết toán và thời điểm thực của khung giờ | Đúng theo giờ địa phương thực tế (ngày đó dài 23 hoặc 25 giờ). Quota vẫn theo độ dài danh nghĩa (`QUOTA-14`, `QUOTA-15`) |
| TZ-05 | Đổi từ Việt Nam sang `Asia/Tokyo`, D = 2026-12-07 | Lập kế hoạch 08/12 | `T = 2026-12-07T17:00Z` = 02:00 ngày 08/12 giờ Tokyo. Ngày 08/12 bắt đầu tại `T` (còn 22 giờ) và kết thúc tại `2026-12-08T15:00Z`. Khung 01:00–02:00 của 08/12 bị bỏ; khung 20:00–21:00 giữ nguyên |
| TZ-06 | Đổi từ Việt Nam sang `Europe/London`, D = 2026-12-07 | Lập kế hoạch 08/12 | `T = 2026-12-07T17:00Z`. Ngày 08/12 bắt đầu lúc 00:00 giờ London = `2026-12-08T00:00Z`. Khoảng 7 giờ `[17:00Z, 00:00Z)` không thuộc ngày nào; chặn theo `ENF-18` |
| TZ-08 | Đổi sang một tên mà hồ sơ không nhận (`PROF-02`), ví dụ `+14:00` | Gửi | Từ chối `INVALID_TIMEZONE` |
| TZ-07 | Như `TZ-05` (ngày 08/12 giờ Tokyo bắt đầu lúc 02:00); lịch có khung 01:30–02:30 | Lập kế hoạch 08/12 | Bỏ cả khung 01:30–02:30, không cắt thành 02:00–02:30 |

---

## 17. Heartbeat và thoát (`HB`, `EXIT`)

**Khung giờ bị bỏ lỡ** là khung giờ cam kết đã kết thúc mà trong suốt khung đó không có heartbeat nào. Khung trong ngày nghỉ hoặc ngày ốm đã duyệt không tính.

Chưa từng có heartbeat thì khoảng mất tính từ lúc ký hợp đồng. `discipline_records` kiểu `abandoned` ghi khi hợp đồng chuyển sang `abandoned`.

**Phát hiện khoảng mất heartbeat** ở hai chỗ: (1) lúc nhận heartbeat, nếu phần giao giữa khoảng từ heartbeat trước đến giờ và một khung giờ dài ≥ 15 phút; (2) lúc watchdog chạy, cho khoảng mất đang diễn ra. Mỗi khoảng mất chỉ ghi một vi phạm.

| ID | Given | When | Then |
|---|---|---|---|
| HB-01 | Đang trong khung giờ, mất heartbeat ≥ 15 phút | Watchdog chạy | Vi phạm `heartbeat_gap` (mỗi khoảng mất tối đa 1 lần) |
| HB-02 | Mất heartbeat ≥ 72 giờ và có ≥ 2 khung giờ bị bỏ lỡ; hợp đồng `active`; `last_warning_sent_at` trống | Watchdog chạy | Trong cùng một lần chuyển trạng thái: `status = abandoned`, ghi `last_warning_sent_at`, phát `CONTRACT_ABANDONED` và `LAST_WARNING` (gửi qua email, được miễn khỏi bộ lọc) |
| HB-03 | Mất heartbeat 80 giờ nhưng chỉ có 1 khung giờ bị bỏ lỡ | Watchdog chạy | Chưa coi là bỏ |
| HB-04 | Các khung giờ bị bỏ lỡ đều nằm trong ngày nghỉ đã duyệt | Watchdog chạy | Không tính |
| HB-05 | Khung 20:00–22:00; heartbeat lúc 20:10 rồi 20:40; watchdog chạy lúc 20:00 và 21:00 | Nhận heartbeat lúc 20:40 | Ghi vi phạm `heartbeat_gap` ngay lúc đó; watchdog lúc 21:00 không ghi thêm |
| EXIT-01 | Hợp đồng `active` | User kết thúc trong app (sau màn last warning) | `status = terminated`; ghi `last_warning_sent_at`; trạng thái chặn về `FREE`; event `CONTRACT_TERMINATED` |
| EXIT-02 | Hợp đồng `active`, không còn trình duyệt nào khác liên lạc với server trong `ABANDON_GAP_H` giờ qua | Trang `/exit` được mở với token hợp lệ | `status = abandoned`; ghi `last_warning_sent_at`; trang này chính là last warning, không gửi email. Còn trình duyệt khác thì hợp đồng giữ nguyên, trang nói rõ điều đó và lần cuối trình duyệt kia báo về (`OUT-04`) |
| EXIT-03 | `last_warning_sent_at` đã có giá trị | Bất kỳ kênh nào kích hoạt | Không gửi thêm warning |
| EXIT-04 | Hợp đồng không còn `active` | Bất kỳ thông báo, email hay báo cáo nào | Bị bộ lọc chặn, **trừ** đúng một `LAST_WARNING` phát ra cùng lúc với lần chuyển trạng thái |
| EXIT-05 | Token sai hoặc đã dùng | Mở `/exit` | Không làm gì; trang hiển thị trung tính |
| EXIT-06 | Email `LAST_WARNING` của `HB-02` bị gửi lại do retry | Gửi | Không tạo bản thứ hai (idempotent theo `contract_id` + `kind`) |

---

## 18. Hồ sơ (`PROF`)

Hồ sơ được tạo khi đăng ký. Múi giờ ban đầu lấy từ trình duyệt nếu hợp lệ, ngược lại là `UTC`; user xác nhận lại ở bước cổng vào (plan §7 bước 1).

| ID | Given | When | Then |
|---|---|---|---|
| PROF-01 | Hồ sơ chưa xác nhận đủ 18 tuổi | Lưu hồ sơ với `ageConfirmed = false`, hoặc vào các trang sau cổng vào | Từ chối `AGE_NOT_CONFIRMED`; đã xác nhận rồi thì không bỏ xác nhận được |
| PROF-02 | Sửa múi giờ trong hồ sơ | Lưu | Múi giờ không phải IANA hợp lệ: `INVALID_TIMEZONE`. Chưa có hợp đồng `active`: đổi ngay. Đã có hợp đồng `active` và múi giờ khác hiện tại: từ chối `TZ_CHANGE_REQUIRES_REQUEST` (phải đi qua `TZ-01`) |

---

## 19. Onboarding (`ONB`)

Mục tiêu do AI chuẩn hóa (plan §7 bước 2) có dạng `{statement, metric, target, deadline, assumptions[], questions[]}`. "Hôm nay" là ngày địa phương theo múi giờ của hồ sơ.

| ID | Given | When | Then |
|---|---|---|---|
| ONB-01 | Mục tiêu có deadline D | Nhận mục tiêu | D trước `hôm nay + GOAL_MIN_DAYS`: `DEADLINE_TOO_SOON`. D sau `hôm nay + GOAL_MAX_DAYS`: `DEADLINE_TOO_FAR`. Hai biên đều hợp lệ |
| ONB-02 | AI còn câu hỏi (`questions` không rỗng) | Nhận mục tiêu | Chưa nhận: `GOAL_NEEDS_ANSWERS`. User được trả lời và gửi lại tối đa `GOAL_CLARIFY_ROUNDS` lần. Nếu AI vẫn hỏi sau lần trả lời cuối (không còn lượt) thì trả `CLARIFY_LIMIT` ngay thay vì hiện câu hỏi không trả lời được; user viết lại mục tiêu |
| ONB-03 | AI trả mục tiêu hợp lệ (`ONB-01`, `ONB-02`) | Lưu, sửa, xác nhận | AI trả về: lưu ở dạng đề xuất (chưa xác nhận). User được sửa mọi field rồi xác nhận; bản xác nhận phải qua lại `ONB-01`, và `statement`, `metric`, `target` không được rỗng (`GOAL_INCOMPLETE`). Chưa xác nhận thì các bước sau từ chối `GOAL_NOT_CONFIRMED`. Mỗi lần lưu hoặc xác nhận mục tiêu, lộ trình cũ bị xóa |
| ONB-04 | Hợp đồng nháp | Tính bước hiện tại | Thứ tự `goal` → `sources` → `placement` → `schedule` → `blocking` → `sign`. Xong `sources` khi: mọi connection playbook cần đã xác minh (playbook có `github_commit` thì phải chọn thêm repo); playbook có task nguồn `user_materials` thì có ít nhất 1 tài liệu đã trích dàn ý; đã có lộ trình. Dựng lộ trình khi còn thiếu nguồn: `SOURCES_INCOMPLETE`. Xong `schedule` khi lịch đã lưu và kiểm tra khả thi (`ONB-12`) không phải `reject`. Xong `blocking` khi danh sách chặn đã lưu (`ONB-14`) và extension đạt (`ONB-16`) |
| ONB-05 | Mục tiêu đã xác nhận với deadline D | Dựng lộ trình | Số tuần = `ceil((D − hôm nay) / 7)`. AI trả các giai đoạn có số tuần; core chia lại cho tổng đúng bằng số tuần, mỗi giai đoạn ít nhất 1 tuần. Nhiều giai đoạn hơn số tuần, hoặc không có giai đoạn nào: `INVALID_PHASES`. D là hôm nay hoặc đã qua: `DEADLINE_PASSED` |
| ONB-06 | User khai báo tài khoản LeetCode | Xác minh | Chỉ `verified` khi `aboutMe` của profile chứa mã ngẫu nhiên do server cấp (không phân biệt hoa thường); không thì `CODE_NOT_FOUND`. Khai báo username khác thì mất trạng thái đã xác minh và nhận mã mới |
| ONB-07 | Hợp đồng nháp | Bắt đầu hoặc nộp bài đầu vào | Chỉ khi đang ở bước `placement`; còn ở bước trước: `SOURCES_INCOMPLETE`; đã có kết quả: `PLACEMENT_DONE`. Xong bước khi có kết quả. Lưu hoặc xác nhận mục tiêu, đổi tài liệu đã trích dàn ý, hoặc đổi tài khoản LeetCode thì bài và kết quả cũ bị xóa; dựng lại lộ trình thì không |
| ONB-08 | Bài đầu vào có hạn `minutes` phút của playbook, bắt đầu lúc T | Nộp quiz | Nhận đến hết `T + minutes + PLACEMENT.GRACE_SECONDS`; muộn hơn: `PLACEMENT_EXPIRED`, user làm lại với bộ câu mới. Đang còn hạn mà bắt đầu lại thì nhận lại đúng bài cũ, đồng hồ không chạy lại. `GRACE_SECONDS` là 90 giây vì trình duyệt chỉ đánh thức tab ẩn khoảng mỗi phút một lần |
| ONB-09 | Quiz có N câu, mỗi câu thuộc một chủ đề | Chấm | Câu bỏ trống tính sai. Tỷ lệ đúng dưới `INTERMEDIATE_RATIO`: `beginner`; dưới `ADVANCED_RATIO`: `intermediate`; còn lại `advanced`. Phần yếu là các chủ đề có tỷ lệ đúng dưới `WEAK_RATIO`, yếu nhất trước, tối đa `MAX_WEAK_AREAS` |
| ONB-10 | Playbook dùng `api_stats` (LeetCode) | Chấm | Trình độ theo số bài medium và hard đã giải (`LEETCODE_LEVELS`). User phải AC một bài easy được giao trong khoảng từ T đến hết hạn; không có AC thì hạ một bậc (thấp nhất `beginner`). Còn hạn (tính cả `GRACE_SECONDS`) mà chưa có AC: `NOT_SOLVED_YET`, trừ khi user chọn bỏ bài; hết hạn thì chốt kết quả. Phần yếu là các tag nền tảng có dưới `WEAK_TAG_SOLVED` bài đã giải, ít nhất trước, tối đa `MAX_WEAK_AREAS` |
| ONB-11 | Hợp đồng nháp | Lưu khung giờ và giờ không được đụng tới | Chỉ khi đã xong bài đầu vào (`PLACEMENT_REQUIRED`). Không có khung giờ nào: `SCHEDULE_EMPTY`. Lịch phải qua §2 (`QUOTA-03`, `QUOTA-10` đến `QUOTA-13`, `QUOTA-16`, `QUOTA-17`, `FEAS-04`, `FEAS-05`). Giờ không được đụng tới được phép vắt qua nửa đêm (giờ ngủ): core tách thành hai khoảng ở hai ngày liền nhau; giờ đầu trùng giờ cuối: `INVALID_TIME`. Lưu lại thì thay toàn bộ lịch cũ |
| ONB-12 | Lịch đã lưu | Kiểm tra khả thi | AI ước tính `[min, max]` giờ **một lần** cho mỗi kết quả bài đầu vào; sửa lịch hoặc lùi hạn thì dùng lại ước tính đó, nên không thể thử lại để lấy con số dễ hơn. Mất kết quả bài đầu vào (`ONB-07`) thì mất ước tính. AI không được biết lịch và deadline: bước chuẩn hóa mục tiêu chỉ ghi ngày vào `deadline`, không ghi ngày hay giờ rảnh vào các trường chữ; prompt ước tính bỏ qua chúng nếu user tự gõ vào. Giờ cam kết (§15) tính từ ngày mai (ngày đầu của hợp đồng nếu ký hôm nay) đến deadline. Khi thiếu giờ, trả thêm số giờ còn thiếu và deadline đề xuất: ngày sớm nhất vẫn đủ giờ dù bắt đầu muộn thêm từ 0 đến `DEADLINE_SLACK_DAYS` ngày (không có nếu vượt `GOAL_MAX_DAYS`). Nhờ vậy, hạn vừa nhận không bị từ chối ngay hôm sau, và mọi hạn muộn hơn hạn đề xuất cũng đủ giờ |
| ONB-13 | Đã xong bài đầu vào | Lùi deadline | Chỉ nhận ngày muộn hơn deadline hiện tại (`DEADLINE_NOT_LATER`) và qua `ONB-01`. Lộ trình giữ nguyên các giai đoạn, chia lại theo số tuần mới (`ONB-05`); số tuần còn lại ít hơn số giai đoạn thì mỗi giai đoạn vẫn giữ một tuần. Mục tiêu, tài liệu hoặc lộ trình vừa đổi ở nơi khác: `DRAFT_CHANGED`. Bài đầu vào và ước tính giữ nguyên |
| ONB-14 | Bước `blocking` hoặc `sign` | Lưu danh sách chặn | Trước đó: `SCHEDULE_REQUIRED`. Danh sách đen = domain của các preset đã chọn + domain tự thêm, bỏ trùng; preset lạ: `UNKNOWN_PRESET`. Kiểm tra theo `ENF-19`. Domain của app (`ENF-15`): `APP_DOMAIN`. Đuôi chung như `com`, `com.vn` (cả hai danh sách): `INVALID_DOMAIN`. Danh sách trắng chỉ được lưu khi bật chế độ trắng. Lưu lại thì thay danh sách cũ |
| ONB-15 | Danh sách đen chứa domain của tài liệu, domain cha hoặc subdomain của nó | Lưu danh sách, thêm tài liệu, lập task | Danh sách chặn thắng: domain đó không được mở trong task. Chỉ áp dụng cho domain user khai báo; `allowedDomains` của playbook vẫn mở trong phiên theo `ENF-16`. Trang cho thấy những domain bị bỏ. Thêm tài liệu có domain như vậy khi đã có danh sách chặn: `DOMAIN_BLOCKED` |
| ONB-16 | Chưa có thiết bị nào, hoặc thiết bị chưa được phép chạy trong cửa sổ ẩn danh | Kiểm tra extension | `EXTENSION_REQUIRED`, hoặc `INCOGNITO_REQUIRED`. Đạt khi có ít nhất một thiết bị được phép chạy ẩn danh. Thiết bị quá `SEEN_MIN` = 15 phút chưa đồng bộ thì coi như không có |
| ONB-17 | Bước `sign` | Ký | Chưa tới bước này: `NOT_READY_TO_SIGN`. Kiểm tra khả thi lại theo ngày ký, `reject` thì quay về bước `schedule`. Bản tóm tắt hoặc lộ trình đã đổi so với bản user đọc: `SUMMARY_CHANGED`. Câu cam kết so như `EMG-04`, sai: `SENTENCE_MISMATCH`. Ký xong: `active`, `level` lấy từ bài đầu vào, lộ trình chia lại theo số tuần còn lại, và có kế hoạch cho ngày mai (`PLAN-02`). Ngày ký không có quota. Đã có hợp đồng `active`: `CONTRACT_ACTIVE` |
| ONB-18 | User đã dùng `ONBOARDING_CALLS_PER_DAY` (30) lần gọi AI trong onboarding hôm nay (ngày UTC) | Chuẩn hóa mục tiêu, trích dàn ý, dựng lộ trình, ra đề đầu vào, ước tính giờ | Từ chối `AI_LIMIT`, không gọi AI. Đếm trước khi gọi, nên lần gọi bị lỗi cũng tính, và hai tab cùng lúc không vượt được. Việc không cần AI (xem, sửa, bài đầu vào LeetCode) không bị ảnh hưởng |

---

## 20. Nghiệm thu (`VER`)

Nộp bài có hai chặng. **Chặng bằng chứng** chạy trước khi nhận bài: thiếu bằng chứng thì từ chối, lượt nộp giữ nguyên và phiên vẫn chạy. **Chặng chấm** chạy sau khi nhận bài: AI chấm và quiz. Hằng số nằm ở `GRADING` trong `packages/config/verifiers.ts`.

"Lần bắt đầu đầu tiên" là `tasks.started_at`: đặt ở phiên đầu tiên của task, xóa khi phiên bị hủy (`SESS-05`).

| ID | Given | When | Then |
|---|---|---|---|
| VER-01 | Task có `leetcode_ac` | Nộp bài | Nhận khi đúng bài đó được AC trong khoảng từ lần bắt đầu đầu tiên đến lúc nộp. Không có: `NOT_ACCEPTED_YET`, không mất lượt |
| VER-02 | Task có `github_commit` | Nộp bài | Cộng số dòng thêm vào của các commit do chính user viết trong khoảng của `VER-01`, chỉ tính file khớp `pathGlob`. Commit đã dùng cho task khác thì không tính lại. Dưới `minChangedLines`: `COMMIT_NOT_FOUND`, không mất lượt |
| VER-03 | Task có `ai_text` | Nộp bài | Dưới `minWords` từ: `TEXT_TOO_SHORT`. Số ký tự dán vượt `maxPasteChars`: `TEXT_PASTED`. Cả hai không mất lượt |
| VER-04 | Task có `ai_image` | Nộp bài, chấm | Chưa có ảnh hợp lệ (JPEG, PNG hoặc WebP, tối đa `IMAGE_MAX_BYTES`): `IMAGE_REQUIRED`, không mất lượt. Mỗi phiên có một mã 4 ký tự. AI đọc mã trong ảnh mà không được biết mã đúng; code so lại, không khớp thì trượt `ai_image` dù điểm rubric cao. File không mở được thành ảnh cũng là `IMAGE_REQUIRED` |
| VER-05 | AI chấm từng tiêu chí 0–100 | Tính điểm | Điểm = tổng `trọng số × điểm / 100`, do code tính. Đạt khi điểm ≥ `passScore` |
| VER-06 | Quiz đã sẵn sàng | Trả lời | Server giữ đồng hồ. Mỗi câu có `secondsPerQuestion` tính từ lúc câu hiện ra, cộng `QUIZ_GRACE_SECONDS` cho đường truyền; trễ thì câu đó sai. Không quay lại câu trước. Cả quiz đóng sau `QUIZ_WINDOW_MIN` phút kể từ lúc nộp, hoặc từ lúc soạn xong nếu soạn sau khi nộp, nhưng không muộn hơn 15 phút sau lúc nộp (`SETTLE-07`) khi quiz soạn xong trước `GIVE_UP_MIN`; câu chưa trả lời tính sai. Tải lại trang nhận lại đúng câu đang mở với giờ còn lại |
| VER-07 | Quiz không có sẵn cho lượt nộp này (task mẫu, lượt 2, model và repo) | Nhận bài | Soạn bộ mới với `version = attempts`, dựa trên bài nộp. Đáp án không bao giờ được trả cho client, kể cả khi đã chấm xong |
| VER-08 | AI không chấm được, hoặc không soạn được quiz | Đã qua `GIVE_UP_MIN` (10) phút từ lúc nộp | Bỏ qua verifier đó, khi cron đã tự thử ít nhất 1 lần; các verifier còn lại quyết định. Không còn verifier nào thì lần nộp đạt: lỗi của hệ thống không phạt user. Bài mà các model đã xem đều từ chối nội dung thì không phải lỗi hệ thống: verifier đó trượt, lý do `UNREADABLE` |
| VER-09 | Lần nộp có nhiều verifier | Ra kết quả | Chỉ ra kết quả khi mọi verifier đã có kết quả hoặc bị bỏ qua. Vừa trượt AI vừa trượt verifier tự động thì ghi verifier tự động, vì khiếu nại không cứu được lần nộp đó |
| VER-10 | LeetCode không trả lời lúc nộp | Nộp bài | `LEETCODE_DOWN`, không mất lượt. Khi đó user nộp được bằng bài giải thích lời giải (ít nhất `FALLBACK_MIN_WORDS` từ), chấm như `ai_text`, rồi quiz như thường. LeetCode trả lời lại thì dùng `VER-01` |
| VER-11 | Task chỉ có quiz | Bắt đầu | Bộ quiz của lượt đó phải có trước; chưa có thì soạn ngay. Không soạn được: `QUIZ_NOT_READY`, chưa tính là bắt đầu |
| VER-12 | Event `TASK_VARIANT_REQUESTED` | Tạo task tương đương | Cùng loại task, candidate khác theo thứ tự của `PLAN-07`; chỉ còn một candidate thì dùng lại. Nội dung lấy từ task mẫu, không gọi AI |
| VER-13 | User đã nộp `ATTEMPTS_PER_DAY` (30) lần trong 24 giờ qua | Bắt đầu task | Từ chối `ATTEMPT_LIMIT`. Giới hạn này giữ phần quota AI dùng chung, cao hơn mức mà một ngày 8 giờ cần tới |
| VER-14 | Nộp bài hoặc bắt đầu làm server phải gọi dịch vụ ngoài | Gọi lại khi lần trước chưa xong, hoặc chưa qua `EVIDENCE_WAIT_S` giây | Từ chối `TOO_SOON` (nộp bài) hoặc `QUIZ_NOT_READY` (bắt đầu); không mất lượt. Mỗi task xin tối đa `UPLOADS_MAX` ảnh, quá thì `UPLOAD_LIMIT` |

---

## 21. Bảng việc (`BOARD`)

Web và extension chỉ hiển thị kết quả của core, không tự suy ra luật.

| ID | Given | When | Then |
|---|---|---|---|
| BOARD-01 | Có task nợ, task hôm nay, task đã xong | Mở bảng việc | Thứ tự: nợ đang mở theo `DEBT-02`; task của ngày đang mở theo khung giờ rồi theo `created_at`; cuối cùng là task đã đóng trong ngày. Task `cancelled` không hiện |
| BOARD-02 | — | Mở bảng việc | Số task đạt tính như `ENF-08` (`countQuotaMet` tại `now`), số nợ là số task nợ đang mở |
| BOARD-03 | Một task chưa đóng | Mở bảng việc | Kèm lý do mà lệnh bắt đầu sẽ trả về lúc này, hoặc không có lý do nào nếu bắt đầu được. Task nên làm tiếp là task đang trong phiên, không có thì là task đầu tiên bắt đầu được. Khiếu nại đã quá hạn ở `APL-07` không còn chặn, đúng như lệnh bắt đầu |
| BOARD-04 | Lần nộp gần nhất bị trượt | Mở task | Cho biết khiếu nại lúc này có được nhận không (`APL-01` đến `APL-04`) |
| BOARD-05 | — | Mở trang nợ và hồ sơ | Streak, nợ đang mở, ngưỡng phá sản của ngày đang mở, nhật ký nợ mới nhất trước (tối đa `RECORD_LIMIT` dòng) và mọi bản ghi kỷ luật của user, kể cả của hợp đồng cũ. Không có cách xóa |
| BOARD-06 | Ngày đang mở | Mở bảng việc | Kèm giai đoạn của ngày: `not_started` (chưa tới `T(D−1)`), `planning` (chưa có kế hoạch, còn kịp giao), `unplanned` (chưa có kế hoạch và khung cuối đã quá mốc của `PLAN-12`), `ended` (đã qua `T(D)`, chờ quyết toán), còn lại là `open`. Trang nói rõ giai đoạn thay vì để một danh sách trống |
| BOARD-07 | Phiên gần nhất của task đã đóng ở `SESS-12`, không có lần nộp nào kể từ lúc phiên đó bắt đầu, task vẫn `active` | Mở task | Cho biết phiên đã đóng mà chưa nộp. Không mất lượt |
| BOARD-08 | Phiên gần nhất của task bị hủy ở `SESS-05`, task đang `scheduled` | Mở task | Cho biết phiên đã bị hủy vì lạc đề. Trong phiên đang mở thì cho biết số lần lạc đề đã tính |

---

## 22. Extension (`EXT`)

Extension không có luật riêng: nó đưa bản chụp từ server vào `computeEnforcement` và `blockPolicy` (§8).

| ID | Given | When | Then |
|---|---|---|---|
| EXT-01 | User đã đăng nhập trên web, trình duyệt có extension | Kết nối | Server cấp cho trình duyệt đó một mã thiết bị ngẫu nhiên, chỉ trả về một lần và chỉ lưu bản băm. Kết nối lại cùng thiết bị thì mã cũ hết hiệu lực. Mỗi user tối đa `MAX_DEVICES` thiết bị, quá thì bỏ thiết bị lâu không đồng bộ nhất |
| EXT-02 | Có mã thiết bị | Gọi API | Chỉ gọi được `/ext/*`. Mã đăng nhập của user không gọi được `/ext/*`. Mã thiết bị không ký, không sửa hợp đồng, không mở khẩn cấp được |
| EXT-03 | Không có hợp đồng `active` | Đồng bộ | Không có bản chụp; extension gỡ toàn bộ rule (`EXIT-01`) |
| EXT-04 | Mất mạng, hoặc đồng hồ máy bị vặn lùi | Mỗi phút, và khi trình duyệt có hoạt động mà nhịp mỗi phút đã ngừng | Tính trạng thái từ bản chụp gần nhất, theo giờ server (giờ máy cộng độ lệch đo lúc đồng bộ; không bao giờ lùi). Bản chụp có các ngày trong `OFFLINE_HOURS` giờ tới; sau đó không còn khung giờ nào, nhưng nợ vẫn khóa (`ENF-18`) |
| EXT-05 | Hệ thống chưa lập được kế hoạch cho ngày đang mở | Lập bản chụp | Khung giờ đã quá mốc của `PLAN-12` không khóa, kể cả khi ngày đó chưa có dòng nào vì ngày trước chưa quyết toán: không có việc để làm vì lỗi của hệ thống |
| EXT-06 | Đang `BUDGET` | Mỗi phút | Tính một phút (`ENF-12`) khi có domain trong danh sách đen ở tab đang xem của cửa sổ đang dùng, hoặc ở tab đang phát tiếng. Nhiều tab cùng lúc vẫn là một phút. Domain luôn được mở thì không tính |
| EXT-07 | Extension báo tổng số phút của ngày | Đồng bộ | Server chỉ cộng phần tăng thêm của thiết bị đó, nên gửi lại không cộng hai lần; các thiết bị cộng dồn. Chỉ nhận ngày có trong kế hoạch đang mở hoặc vừa quyết toán |
| EXT-08 | Trạng thái chặn đổi, tab đang mở nằm trên domain vừa bị chặn | Áp dụng | Tab đó chuyển sang trang chặn |
| EXT-09 | Một trang bị chặn | Hiện trang chặn | Trang chỉ biết domain, không biết URL (luật 9). Cho thấy lý do khóa, giờ hết khóa nếu có (còn nợ thì không có), số nợ, việc nên làm tiếp, phút giải trí đã dùng, và đường tới trang mở khẩn cấp |
| EXT-10 | Tin nhắn gửi tới extension từ bên ngoài | Nhận | Chỉ nhận từ đúng origin của web app. Server từ chối mã thiết bị thì extension bỏ kết nối và gỡ rule |

---

## 23. Tín hiệu từ trình duyệt (`SIG`)

Extension quan sát, core quyết định, server ghi. Không gửi tên trang hay domain lạ cho ai, kể cả LLM (luật 9, luật 11).

Hằng số ở `EXTENSION`: `OFFTASK_REPEAT_MIN` = 5, `OFFTASK_TRIP_SEC` = 30, `OFFTASK_BATCH` = 20, `NOTICE_FRESH_MIN` = 30, `DAY_NOTICE_HOURS` = 12.

| ID | Given | When | Then |
|---|---|---|---|
| SIG-01 | Đang trong phiên | Mở một domain | Lạc đề khi domain khớp một mục trong danh sách đen, không nằm trong `allowedDomains` của task, không phải domain luôn được mở, và không đang mở khẩn cấp. Domain lạ không bao giờ là lạc đề, kể cả ở chế độ danh sách trắng (bị chặn nhưng không tính). Chỉ ghi mục trong danh sách (`youtube.com`), không ghi domain thật (`m.youtube.com`) |
| SIG-02 | Như trên | — | Chỉ tính tab đang xem của cửa sổ đang dùng. "Mở" là: tab đó chuyển tới domain, kể cả khi bị rule chặn đưa sang trang chặn; chuyển sang tab hoặc cửa sổ đang mở domain; hoặc vẫn đang xem nó khi hết mỗi phút. Tab ở nền tự đổi địa chỉ (video tự phát bài tiếp) thì không tính. Tab do chính extension chuyển sang trang chặn, và trang chặn được tải lại, thì không tính |
| SIG-03 | Một mục vừa bị tính | Mở lại trong vòng `OFFTASK_REPEAT_MIN` phút, cùng phiên | Không tính thêm, kể cả ở trình duyệt khác. Hai lần cách nhau dưới `OFFTASK_TRIP_SEC` giây cũng là một, dù khác mục (site tự chuyển sang tên miền khác) |
| SIG-04 | Có lần lạc đề chưa gửi | Đồng bộ | Gửi kèm `/ext/sync`, mỗi lần có `id` riêng; mất mạng thì giữ lại, tối đa `OFFTASK_BATCH`. Server chỉ nhận khi phiên đó còn mở, `startedAt ≤ at`, domain có trong danh sách đen của hợp đồng, và lúc `at` không đang mở khẩn cấp (trình duyệt khác có thể chưa biết). Gửi lại cùng `id` không tính hai lần. `at` ở tương lai thì tính là lúc nhận |
| SIG-05 | Vừa ghi một lần lạc đề | — | Đồng bộ ngay. Lần thứ `OFFTASK_VOID_THRESHOLD` hủy phiên (`SESS-05`), và xóa `started_at`, mã phiên của task |
| SIG-06 | Extension đồng bộ | Server nhận | Đó là một heartbeat. Heartbeat trước đó là lần muộn nhất trong mọi trình duyệt của user, đọc trước khi ghi lần này; mất quá lâu thì ghi vi phạm theo `HB-05`. Vi phạm và heartbeat mới ghi cùng một lần, để lỗi giữa chừng không làm mất khoảng hở. Chỉ xét ngày đã có kế hoạch |
| SIG-07 | Có bản chụp của hợp đồng `active` | Mỗi phút và sau mỗi lần đồng bộ | Hiện các thông báo tới hạn, mỗi `key` một lần trên mỗi trình duyệt: vào khung giờ mà chưa có phiên (trước mốc nhắc của `SESS-02`), `REMIND_START`, `late_start`, `IDLE_REMIND`, lạc đề lần n, phiên bị hủy, nghiệm thu, hết ngày, phá sản. Không có task phải làm hoặc đang mở khẩn cấp thì không nhắc bắt đầu |
| SIG-08 | Sự việc đã qua (trình duyệt vừa mở lại) | Như trên | Nghiệm thu và phiên bị hủy chỉ báo trong `NOTICE_FRESH_MIN` phút; riêng phiên mà trình duyệt này đang thấy mở thì luôn báo khi biết nó bị hủy. Số phút trong thông báo tính tới lúc hiện, không phải tới lúc đáng ra phải hiện; hết ngày và phá sản trong `DAY_NOTICE_HOURS` giờ. Ngày không có quota thì không báo hết ngày. Vừa phá sản thì chỉ báo phá sản |
| SIG-09 | Kết nối (`EXT-01`) | — | Trình duyệt nhận thêm một mã chỉ dùng để gỡ, cũng chỉ lưu bản băm. Extension đặt trang mở khi bị gỡ là `/exit` kèm mã ở phần sau dấu `#` (không gửi lên server web). Không có hợp đồng `active` hoặc mất kết nối thì bỏ trang đó (`EXIT-04`) |
| SIG-10 | Hợp đồng `active`, web mở trên Chrome máy tính | Không thấy extension, hoặc extension chưa được chạy ẩn danh | Web báo ngay trên mọi trang, kèm hậu quả là mất heartbeat thành vi phạm. Trình duyệt không cài được extension thì không báo |

---

## 24. Job nền (`JOB`)

Job chỉ chọn hợp đồng cần xem, gọi core, rồi ghi. Job nào chạy lại, hoặc chạy hai bản cùng lúc, cũng không ghi hai lần. Một hợp đồng lỗi không làm dừng các hợp đồng khác.

Hằng số ở `PLANNER.BATCH`: `APPLY` = 15, `ABANDON` = 15, `ROWS` = 100. `PLANNER.LATE_SETTLE_H` = 3.

**Khung giờ có nhiệm vụ** là khung của ngày đã có kế hoạch và khung đó có task. Khung bị bỏ vì hệ thống lập kế hoạch trễ (`PLAN-12`) không tính. Ngày mà hệ thống quyết toán trễ hơn `LATE_SETTLE_H` giờ, hoặc quá chừng đó giờ vẫn chưa quyết toán, cũng không tính: hệ thống đã ngừng chạy trong ngày đó. `heartbeat_gap` (cả lúc đồng bộ), `late_start` và `HB-02` chỉ xét khung giờ có nhiệm vụ.

| ID | Given | When | Then |
|---|---|---|---|
| JOB-01 | Hợp đồng `active` có thay đổi đã đến hạn, chưa ghi `applied_at`, chưa hủy | Mỗi giờ | Ghi `applied_at` (`CHG-05`). Không sửa hợp đồng gốc: hợp đồng có hiệu lực vẫn là gốc cộng các thay đổi (`CHG-11`) |
| JOB-02 | Trong số đó có thay đổi nhóm lịch | Như trên | Chạy lại kiểm tra khả thi với hợp đồng đang có hiệu lực và ước tính giờ đã lưu lúc onboarding (`ONB-12`) **trừ đi số giờ đã làm**, không gọi AI lại. Giờ đã làm của một ngày đã quyết toán = số giờ khung có task × số task của ngày đó đã đạt / quota (tối đa 1); task tương đương tính cho ngày của task gốc đầu tiên. Kết quả lưu cùng thay đổi, chỉ để hiển thị, không chặn gì. Không còn ước tính thì để trống |
| JOB-03 | Mỗi giờ | Watchdog chạy | Heartbeat là lần muộn nhất trong mọi trình duyệt của user (`SIG-06`). Chỉ khung giờ có nhiệm vụ mới tính là mất tín hiệu hoặc bị bỏ lỡ (`EXT-05`). Hợp đồng chưa có ngày nào chứa thời điểm hiện tại (hệ thống vừa ngừng chạy và đang quyết toán bù) thì chưa xét bỏ cuộc |
| JOB-04 | `HB-02` xảy ra | Ghi | Trạng thái, `last_warning_sent_at`, hồ sơ kỷ luật và email chờ gửi ghi cùng một lần. Không ghi gì nếu hợp đồng vừa đổi, không còn `active`, vừa có heartbeat mới, hoặc có trình duyệt nào đã liên lạc với server trong `ABANDON_GAP_H` giờ qua (kể cả khi lần đồng bộ đó bị lỗi giữa chừng) |
| JOB-05 | Khung giờ có nhiệm vụ đã qua `START_VIOLATION_MIN` phút | Mỗi 5 phút, tới hết khung | Ghi vi phạm `late_start` nếu tới hạn (`SESS-03`), mỗi khung một lần, kể cả khi user không mở trình duyệt |
| JOB-06 | Có thông báo gửi bằng email | Đưa vào hàng đợi | Hàng đợi chỉ chứa email. Từ chối nếu hợp đồng không còn `active`, trừ `LAST_WARNING` (`EXIT-04`). `LAST_WARNING` thứ hai của cùng hợp đồng, hoặc cùng `kind` và `key`, thì bỏ qua (`EXIT-06`) |
| JOB-07 | Hợp đồng không còn `active` | Mọi job | Không đụng tới |

---

## 25. Sửa hợp đồng trên web (`TERM`)

Trang chỉ gửi mong muốn; core quyết định theo §11 (`CHG`), §12 (`REST`), §13 (`LOCK`), §16 (`TZ`). Hằng số ở `TERMS`: `TASKS_PER_HOUR_MIN` = 0,5, `TASKS_PER_HOUR_MAX` = 4, `TASKS_PER_HOUR_STEP` = 0,5, `BUDGET_MAX_MIN` = 240, `CHANGES_PER_DAY` = 20.

| ID | Given | When | Then |
|---|---|---|---|
| TERM-01 | Hợp đồng `active` | Mở trang hợp đồng | Cho biết: điều khoản đang có hiệu lực, điều khoản khi mọi thay đổi chờ đã có hiệu lực (form sửa trên bản này), từng thay đổi đang chờ với thời điểm hiệu lực (bỏ những phần đã bị một yêu cầu mới hơn thay thế, vì chúng sẽ không bao giờ có hiệu lực), kiểm tra khả thi của bản đó (`JOB-02`), giờ không được đụng tới, ngày nghỉ từ hôm nay, khóa đang chạy, múi giờ đang dùng và lần đổi đang chờ. Không có hợp đồng `active` thì nói rõ |
| TERM-02 | Điều khoản hoặc giờ không được đụng tới đã đổi so với bản user đang xem (tab khác) | Gửi, hoặc xem trước | Từ chối `CONTRACT_CHANGED`. Không so sánh thì bản gửi sẽ âm thầm đảo ngược thay đổi của tab kia |
| TERM-03 | Một bản sửa hợp lệ | Xem trước | Trả đúng những gì sẽ được ghi nếu gửi lúc này: từng nhóm thay đổi với thời điểm hiệu lực, kết quả khả thi, domain tài liệu sẽ bị chặn (`ONB-15`). Không ghi gì. Trang luôn cho xem trước rồi mới cho gửi. Khi gửi phải kèm mã của bản xem trước; nếu những gì sẽ ghi đã khác (qua nửa đêm, một thay đổi chờ vừa có hiệu lực) thì từ chối `PREVIEW_STALE` |
| TERM-04 | Bản sửa đụng tới một field | Gửi, hoặc xem trước | `tasksPerHour` ngoài giới hạn hoặc sai bước: `INVALID_TASKS_PER_HOUR`. Ngân sách không phải số phút nguyên từ 0 đến `BUDGET_MAX_MIN`: `INVALID_BUDGET`. Deadline theo `ONB-01`. Không còn khung giờ nào: `SCHEDULE_EMPTY`. Domain **mới thêm** kiểm tra như `ONB-14`: `INVALID_DOMAIN`, `APP_DOMAIN`. Field không đổi thì không kiểm tra lại |
| TERM-05 | — | Sửa mục tiêu hoặc playbook | Trang không hỗ trợ: lộ trình, tài liệu và bài đầu vào đều gắn với chúng. Muốn đổi thì kết thúc hợp đồng và ký lại |
| TERM-06 | Đang ở chế độ trắng | Chuyển sang chế độ đen | Danh sách trắng giữ nguyên trong lần gửi đó. Bỏ nó là siết, có hiệu lực ngay, và sẽ khóa sạch mọi site trong 72 giờ chờ. Thêm site thì vẫn nhận. Gửi lần sau trong lúc chế độ trắng còn hiệu lực mà bỏ bớt site: từ chối `WHITELIST_IN_USE` |
| TERM-07 | Đã có `CHANGES_PER_DAY` bản ghi thay đổi trong 24 giờ | Gửi thêm | Từ chối `CHANGE_LIMIT` (mọi lần đồng bộ đều phải đọc lại các bản ghi này). Hủy thay đổi thì luôn được |
| TERM-08 | Xin ngày ốm (`REST-05`) | Ghi | Ngày nghỉ, quota và khung giờ hôm nay, task, phiên, hồ sơ kỷ luật ghi cùng một lần. Kế hoạch đang được lập dở cho hôm nay không được ghi đè lên |
| TERM-09 | Mọi thao tác trong mục này | Ghi | Chỉ user đã đăng nhập, không phải mã thiết bị (`EXT-02`). Hợp đồng vừa đổi thì core quyết định lại trên bản mới, tối đa 3 lần, rồi `TRY_AGAIN`. Ghi xong, trang bảo extension đồng bộ ngay |
| TERM-10 | Đổi múi giờ được nhận (`TZ-01`) | Ghi | Hồ sơ mang múi giờ mới ngay, nên trang không hỏi lại (`TZ-03`) và hợp đồng sau bắt đầu ở múi mới. Múi đang có hiệu lực vẫn tính theo `timezone_changes` |

---

## 26. Kết thúc hợp đồng và gửi email (`OUT`)

Luật chuyển trạng thái ở §17 (`HB`, `EXIT`). Mục này nói về số liệu, xác nhận, trang và việc gửi. Hằng số ở `EMAIL`: `BATCH` = 10, `RETRY_MIN` = 30, `MAX_AGE_H` = 23, `TIMEOUT_MS` = 10.000.

| ID | Given | When | Then |
|---|---|---|---|
| OUT-01 | Một hợp đồng | Lập số liệu last warning | Tính trong `EXIT_FACTS_DAYS` ngày gần nhất, hoặc từ lúc ký nếu ngắn hơn (ngày lẻ làm tròn lên, ít nhất 1): số phút trong phiên (phần nằm trong khoảng đó; phiên chưa đóng tính tới bây giờ nhưng không quá `SESS-12`), số task đạt, số nợ đang mở, streak hiện tại. Chỉ của hợp đồng này |
| OUT-02 | Hợp đồng `active`, kể cả khi đang nợ, đang bị khóa hoặc phá sản | User gõ đúng câu xác nhận rồi gửi | `EXIT-01`. Sai câu: `PHRASE_MISMATCH`. Câu của ngôn ngữ nào app hỗ trợ cũng nhận; so sánh như câu cam kết (`EMG-04`). Bỏ cuộc luôn được, nhưng khóa đang chạy tính theo user: ký hợp đồng mới thì phần khóa còn lại vẫn áp dụng |
| OUT-03 | Hợp đồng vừa đổi giữa lúc đọc và ghi | Kết thúc, hoặc mở `/exit` | Core quyết định lại, tối đa 3 lần, rồi `TRY_AGAIN`. Gỡ một trình duyệt mà hợp đồng giữ nguyên cũng tính là một lần đổi, nên khi hai trình duyệt bị gỡ cùng lúc thì lần sau kết thúc hợp đồng. Mất câu trả lời thì trang nói chưa biết, không nói là chưa kết thúc. Trạng thái, `last_warning_sent_at` và hồ sơ kỷ luật ghi cùng một lần |
| OUT-04 | Token hợp lệ | Mở `/exit` | Trình duyệt đó bị quên trong mọi trường hợp: cả hai mã của nó hết hiệu lực, kể cả khi không có hợp đồng `active`. Nếu không, một địa chỉ cũ trong lịch sử trình duyệt sẽ kết thúc được hợp đồng ký sau này. Trình duyệt đã bị quên không tính là trình duyệt khác (`EXIT-02`) và không tính là đã cài extension (`ONB-16`) |
| OUT-05 | Token sai, đã dùng, hoặc không có hợp đồng `active` | Mở `/exit` | Cùng một câu trả lời trung tính (`EXIT-05`). Token chỉ đi trong phần sau dấu `#` và trong thân request, không nằm trong địa chỉ gửi lên server. Có câu trả lời thì trang xóa token khỏi thanh địa chỉ; chưa có (mất mạng) thì giữ để thử lại |
| OUT-06 | Không có hợp đồng `active` | Mở trang nợ và hồ sơ | Vẫn xem được, và có đường tới ký hợp đồng mới. Các trang khác dưới `/app` dẫn về onboarding |
| OUT-07 | Có email chờ gửi, đã cấu hình dịch vụ email | Mỗi giờ, sau watchdog | Lọc lại ngay trước khi gửi (`EXIT-04`): không được gửi nữa, không có địa chỉ đã xác nhận, loại không biết, hoặc last warning của user đang có hợp đồng `active` thì ghi `suppressed`. Gửi được thì `sent`. Thiếu cấu hình thì không gửi gì |
| OUT-08 | Gửi lỗi | Mạng lỗi, dịch vụ bận, hết lượt miễn phí, hoặc khóa hay địa chỉ gửi chưa đúng | Vẫn `pending`, thử lại ở lần chạy sau. Hết lượt hoặc sai cấu hình thì dừng cả lượt chạy. Dịch vụ từ chối nội dung thì `failed`, không thử lại |
| OUT-09 | Email chờ quá `MAX_AGE_H` giờ | Mỗi giờ | `suppressed`. Last warning đến trễ vài ngày tệ hơn là không có |
| OUT-10 | Một email được gửi lại vì không biết lần trước đã tới chưa | Gửi | Dùng `id` của dòng trong hàng đợi làm khóa chống trùng của dịch vụ. Dịch vụ nhớ khóa 24 giờ, nên `MAX_AGE_H` phải nhỏ hơn (`EXIT-06`) |
| OUT-11 | Mọi email | Gửi | Chỉ chữ thuần, nội dung từ `packages/voice` theo ngôn ngữ của user. Địa chỉ và nội dung không bao giờ vào log |

---

## 27. Báo cáo tuần (`REP`)

Một tuần là thứ Hai đến Chủ nhật theo ngày của hợp đồng. Hằng số ở `REPORT`: `BATCH` = 50, `SPEED_DAYS` = 14, `FORECAST_MAX_DAYS` = 3.650, `HISTORY` = 12.

| ID | Given | When | Then |
|---|---|---|---|
| REP-01 | Hợp đồng `active`, Chủ nhật vừa được quyết toán, tuần đó chưa có báo cáo | Mỗi giờ | Lập báo cáo cho tuần đó. Chỉ Chủ nhật gần nhất, không lập bù các tuần cũ hơn |
| REP-02 | Như trên | Lập số liệu | Số task được giao = tổng quota của các ngày có kế hoạch trong tuần. Số task đạt = task của các ngày đó đã đạt, tối đa bằng số được giao; task tương đương (`origin_task_id`) tính cho ngày của task gốc đầu tiên. Nợ đang mở gồm cả nợ đã nộp mà chưa có kết quả. Tỷ lệ phần trăm làm tròn xuống, không có nếu không được giao task nào. Nợ đang mở, số vi phạm từ đầu tuần tới hết Chủ nhật. Chỉ tính các ngày của hợp đồng này |
| REP-03 | Có phút giải trí trong tuần (`EXT-06`) | Gương thời gian | Tổng số phút, và quy ra số task theo thời lượng trung bình các task của hợp đồng, làm tròn xuống. Chưa có task nào thì không quy đổi |
| REP-04 | Các ngày đã quyết toán trong `SPEED_DAYS` ngày tới hết Chủ nhật | Tính tốc độ | Số giờ đã làm (`JOB-02`) chia cho số ngày. Hợp đồng chạy chưa đủ `SPEED_DAYS` ngày thì chia cho số ngày đã chạy, ít nhất 7 |
| REP-05 | Có ước tính giờ (`ONB-12`) và tốc độ lớn hơn 0 | Dự báo | Còn lại = giữa khoảng ước tính trừ số giờ đã làm. Ngày đạt = Chủ nhật + còn lại / tốc độ, làm tròn lên. So với deadline đang có hiệu lực: trễ hay sớm bao nhiêu ngày. Hết giờ còn lại thì ngày đạt là Chủ nhật đó |
| REP-06 | Không có ước tính, tốc độ bằng 0, hoặc ngày đạt xa hơn `FORECAST_MAX_DAYS` ngày | Dự báo | Không có ước tính: không có dự báo. Hai trường hợp sau: nói rõ với tốc độ này thì không tới, không đưa ra ngày |
| REP-07 | Job chạy lại, hoặc hai bản cùng lúc; hợp đồng vừa hết `active` | Ghi | Mỗi tuần một báo cáo, bản đã ghi không đổi nữa. Hợp đồng không còn `active` thì không ghi (`EXIT-04`) |
| REP-08 | User mở trang báo cáo | — | `HISTORY` báo cáo gần nhất của chính user, mới nhất ở trên. Chỉ lưu số; câu chữ dựng từ `packages/voice` theo ngôn ngữ đang chọn. Không gọi LLM (dữ liệu dùng thiết bị không được rời server), không gửi email |

---

## 28. Xóa tài khoản và quyền riêng tư (`ACC`)

Hằng số ở `ACCOUNT`: `FILES_BATCH` = 1.000, `ORPHAN_AFTER_H` = 24.

| ID | Given | When | Then |
|---|---|---|---|
| ACC-01 | User đã đăng nhập, ở mọi trạng thái: chưa xác nhận tuổi, hợp đồng `active`, đang nợ, đang bị khóa | Gõ đúng câu xác nhận rồi gửi | Xóa tài khoản. Sai câu: `PHRASE_MISMATCH`, không xóa gì. Câu của ngôn ngữ nào app hỗ trợ cũng nhận, so sánh như `OUT-02`. Mã của extension không dùng được ở đây |
| ACC-02 | Như trên | Xóa | Xóa user trước, mọi bảng của app xóa theo, kể cả hồ sơ kỷ luật và khóa đang chạy; rồi mới xóa file của user trong mọi bucket (tối đa `FILES_BATCH`). Xóa user bị lỗi thì mọi thứ còn nguyên. Xóa file bị lỗi thì tài khoản vẫn đã xóa, phần còn lại do `ACC-04` dọn. Không gửi email |
| ACC-03 | Tài khoản vừa bị xóa | Web hoặc extension gọi server của app | Mọi mã cũ bị từ chối ngay, với mã lỗi riêng `USER_GONE`. Trang chỉ báo đã xóa khi server nói vậy: câu trả lời của lần xóa, hoặc `USER_GONE`. Phiên hết hạn hay dịch vụ đăng nhập trục trặc không phải bằng chứng. Khi đó web bảo extension đồng bộ, đăng xuất và xóa bản nháp; extension quên mọi thứ và mở khóa (`EXT-10`) |
| ACC-04 | File trong Storage đã quá `ORPHAN_AFTER_H` giờ mà không có dòng tài liệu hay bài nộp nào trỏ tới | Mỗi ngày | Xóa, tối đa `FILES_BATCH` file. Gồm cả file của tài khoản đã xóa và file upload xong mà không nộp |
| ACC-05 | Bất kỳ ai, kể cả chưa đăng nhập hoặc server không trả lời | Mở `/privacy` | Xem được, bằng mọi ngôn ngữ app hỗ trợ. Nói rõ: lưu gì ở server và trên máy, extension thấy gì và gửi gì, ai nhận dữ liệu, AI miễn phí có thể dùng nội dung, cách xóa. Đổi thứ được lưu hay gửi thì sửa trang này trong cùng commit |
| ACC-06 | Đang đăng nhập | Mở `/account` | Vào được ở mọi trạng thái như `ACC-01` |
