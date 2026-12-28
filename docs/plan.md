# Uncooked — Product & Technical Plan

> *Your brain isn't cooked. Yet.*
>
> Phiên bản: v0.5 · Ngày: 05/12/2026 · Tên app: **Uncooked** · Persona AI: **Chef** (dùng chung cho vi và en)
>
> Tài liệu liên quan: `docs/rules-spec.md` (nguồn sự thật cho luật), `docs/milestones.md` (kế hoạch thực thi), `CLAUDE.md` (quy ước cho Claude Code).

### Thay đổi ở v0.5 (đi cùng rules-spec v3)

- Quota theo độ dài danh nghĩa của khung giờ. Khi đổi múi giờ, bỏ cả khung vắt qua mốc bắt đầu ngày.
- Rollover là state machine trên `day_plans`, chạy bằng cron 5 phút; lời gọi LLM rải trong 30 phút.
- Hợp đồng có hiệu lực được tính trực tiếp từ các thay đổi đã đến hạn; `apply-changes` chỉ ghi vào DB.
- Data model: mọi bảng dữ liệu user có `user_id`; `violations` có tham chiếu khung giờ; khoảng mất heartbeat được phát hiện ngay lúc nhận heartbeat.

### Thay đổi ở v0.4 (sau review, đi cùng rules-spec v2)

- Sửa sơ đồ vòng đời task cho khớp spec (`is_debt` là cờ, không có trạng thái `voided`).
- Lập kế hoạch ngày chạy **ngay sau quyết toán**, thay cho batch 02:00. Khung giờ sớm nhất là 01:00.
- Thêm chính sách chặn theo trạng thái và chế độ. Danh sách đen luôn bắt buộc.
- Bổ sung data model: `day_plans`, `protected_blocks`, `timezone_changes`, `notifications`, cùng các cột còn thiếu.
- Gộp job `plan-day` và `settle-day` thành `rollover-day`.

### Thay đổi ở v0.3

- Chốt tên app **Uncooked**. Persona đổi từ Sếp thành **Chef**, một bếp trưởng khó tính (xem mục 14).
- Ẩn dụ bếp **chỉ dùng trong lời thoại**. Code và data model vẫn dùng thuật ngữ trung tính (task, debt, quota…).

### Thay đổi ở v0.2

- Độ tuổi tối thiểu chốt **18+**.
- Playbook non-dev cho MVP chốt **`student-exam`**.
- Chốt các luật còn mơ hồ (xem mục 9 và `docs/rules-spec.md`).
- Tên app sẽ là tiếng Anh. Code không phụ thuộc tên: scope package là `@repo/*`, tên app và persona lấy từ `packages/config`.
- Thêm i18n (vi, en) ngay từ đầu; MVP mặc định tiếng Việt.

---

## 1. Tóm tắt

**Uncooked là một AI quản lý giờ rảnh của bạn, xuất hiện dưới vai Chef, một bếp trưởng khó tính.** Nó lấy lại giờ rảnh, giao việc thật theo chuyên môn của bạn, chỉ tính khi có bằng chứng, và không mặc cả. Người dùng chủ ý bỏ cuộc sẽ nhận **một last warning duy nhất**, sau đó Chef buông.

Ví dụ một ngày:

- **20:00:** Chef giao task: *"Order 1/2: Container With Most Water. 35 phút. Lên bếp."*
- **Trong lúc làm:** YouTube và TikTok bị khóa. Extension theo dõi các tab.
- **Nộp bài:** hệ thống kiểm tra LeetCode AC, sau đó bạn phải trả lời quiz 3 câu. Trả lời sai thì không tính.
- **Hết ngày mà chưa xong:** task thành **nợ việc**. Còn nợ thì các site giải trí bị khóa 24/7.

---

## 2. Vấn đề và cơ sở nghiên cứu

- **Chặn là có hiệu quả.** Một thử nghiệm ngẫu nhiên có đối chứng (PNAS Nexus, 2025) chặn mobile internet trong 2 tuần. Kết quả:
  - Screen time giảm từ 314 xuống 161 phút/ngày.
  - Mức độ hạnh phúc và sức khỏe tinh thần cải thiện.
  - Khả năng duy trì chú ý tăng, tương đương trẻ lại 10 năm.
- **Nhưng duy trì mới là bài toán thật.** Trong 467 người đã cam kết, chỉ 119 người (25.5%) tuân thủ đúng định nghĩa của nghiên cứu.
- **Tự đặt luật là cơ chế mạnh.** Nghiên cứu "Digital Addiction" (AER, 2022) cho thấy:
  - Vấn đề tự kiểm soát chiếm khoảng 31% lượng dùng mạng xã hội.
  - Công cụ cho người dùng tự đặt giới hạn giúp giảm 22 phút/ngày (17%).
  - 89% người được cung cấp công cụ đã tự nguyện dùng nó.
  - Mức dùng giảm vẫn duy trì sau khi kết thúc thử nghiệm, tức là có hình thành thói quen.

**Hệ quả cho thiết kế**

1. App là người **thực thi cam kết** mà user tự ký lúc tỉnh táo.
2. Độ căng phải nằm ở **cái giá của mỗi lối thoát**, không chỉ ở lời lẽ. Lời gắt mà thoát dễ thì user chỉ đơn giản là gỡ app.
3. **Vài tuần đầu là quan trọng nhất.** Qua được giai đoạn này, thói quen có xu hướng tự duy trì.

---

## 3. Định vị và khác biệt

| | App hiện có (Daybound, LOCKR, Zensi, FocusGuard, stoa…) | Uncooked |
|---|---|---|
| Vai trò AI | Coach: khuyên nhủ, thương lượng thời gian dùng | Chef: ra lệnh, không thương lượng |
| Nội dung việc | Chặn app, user tự nghĩ nên làm gì | Tự sinh task theo chuyên môn, dựa trên dữ liệu thật |
| Nghiệm thu | Tự khai báo, hoặc chụp ảnh chung chung | Bằng chứng theo task: API, sản phẩm đầu ra, quiz |
| Đơn vị đo | Phút tập trung (Pomodoro) | Output đã nghiệm thu |
| Khi user muốn mở app | Nhắc nhẹ, bài hít thở, override dễ | Mặc định khóa; mở khẩn cấp phải trả giá |
| Khi user bỏ việc | Không có hậu quả | Nợ việc cộng dồn, có thể phá sản, ghi vào hồ sơ |
| Đối tượng | Mọi người muốn giảm screen time | Người muốn bị ép làm việc có nội dung |

---

## 4. Nguyên tắc sản phẩm (không được vi phạm)

1. **Tính output, không tính giờ ngồi.** Ngồi 2 tiếng mà không có bằng chứng thì bằng 0.
2. **Giờ rảnh đã khai là giờ làm.** Site giải trí mặc định bị khóa trong các khung giờ này.
3. **Không mặc cả.** Không có nút "5 phút nữa", không cho AI thương lượng.
4. **Không khen, không dỗ dành.** Chef chỉ làm ba việc: giao việc, nghiệm thu, báo hậu quả.
5. **Mọi lối thoát đều có giá**, trừ việc bỏ hẳn.
6. **Nới lỏng thì chậm (72 giờ), siết chặt thì có hiệu lực ngay.**
7. **Bỏ cuộc là quyền của user.** Chef gửi một last warning, sau đó im lặng hoàn toàn.
8. **Không ký hợp đồng bất khả thi.** AI phải kiểm tra số giờ cam kết với mục tiêu trước khi cho ký.
9. **Dữ liệu duyệt web giữ trên máy nhiều nhất có thể.**

---

## 5. Người dùng mục tiêu

- **MVP:** Developer, nhóm học chủ yếu trên máy tính. Thêm 1 role non-dev (học sinh, sinh viên ôn thi) để kiểm chứng rằng hệ thống playbook dùng được cho nhiều role.
- **Sau MVP:** người học ngoại ngữ, designer, người đi làm học kỹ năng mới, người tự học hoặc đọc sách.
- **Độ tuổi:** 18+ (đã chốt). Điều khoản Gemini API yêu cầu người dùng đủ 18 tuổi và cấm dùng API trong sản phẩm hướng tới người dưới 18. Muốn mở cho người dưới 18 sau này thì phải đổi AI provider và thêm luồng xin đồng ý của phụ huynh.
- **Không dành cho:** người cần được động viên. Onboarding nói thẳng điều này.

---

## 6. Khái niệm

| Khái niệm | Định nghĩa |
|---|---|
| **Hợp đồng (Contract)** | Cam kết user ký khi onboarding: mục tiêu, deadline, khung giờ, quota, danh sách chặn |
| **Playbook** | Cấu hình của một track: nguồn nguyên liệu, kiểu task, cách nghiệm thu, rubric chấm. Thêm role mới chỉ cần thêm playbook |
| **Task** | Một đơn vị việc có thời hạn, tiêu chí đạt và cách nghiệm thu |
| **Bằng chứng** | Thứ user nộp: AC, commit, bài viết, ảnh, câu trả lời quiz |
| **Nghiệm thu** | Quá trình kiểm tra bằng chứng; kết quả là đạt hoặc không đạt |
| **Quota** | Số task phải đạt trong một ngày |
| **Nợ việc** | Task chưa đạt khi hết ngày; cộng dồn sang ngày sau và phải làm trước |
| **Phá sản** | Xảy ra khi nợ vượt ngưỡng: xóa nợ nhưng khóa toàn bộ 48 giờ và ghi vào hồ sơ |
| **Phiên làm** | Khoảng thời gian user đang làm một task; extension theo dõi tab trong suốt phiên |
| **Vi phạm** | Mở tab lạc đề trong phiên, chậm bắt đầu, mất heartbeat, mở khẩn cấp |
| **Ngân sách giải trí** | Số phút giải trí mỗi ngày, chỉ mở khi đã hết nợ và đủ quota |
| **Mở khẩn cấp** | Mở khóa tạm thời, phải trả giá |
| **Phiên nhốt** | User tự khóa N giờ, không có mở khẩn cấp |
| **Hồ sơ kỷ luật** | Lịch sử vĩnh viễn: các lần phá sản, mở khẩn cấp, hợp đồng bị bỏ |
| **Last warning** | Thông điệp duy nhất gửi khi user chủ ý bỏ cuộc |

---

## 7. Onboarding (8 bước, khoảng 10–15 phút)

| # | Bước | Nội dung | Output |
|---|---|---|---|
| 1 | **Cổng vào** | Nói thẳng đây là app căng, không động viên. Xác nhận đủ 18 tuổi | `age_confirmed_18` |
| 2 | **Mục tiêu** | User gõ tự do hoặc chọn template theo role. AI chuẩn hóa thành mục tiêu đo được, có deadline, và hỏi lại nếu còn mơ hồ. User xem, sửa rồi xác nhận (`ONB-03`) | `goal {statement, metric, target, deadline}` |
| 3 | **Nguồn** | Kết nối tài khoản (LeetCode, GitHub…) và/hoặc upload giáo trình, đề cương, sách. AI dựng lộ trình theo tuần | `connections[]`, `materials[]`, `roadmap[]` |
| 4 | **Kiểm tra đầu vào** | Bài test 10 phút do playbook định nghĩa, lấy trình độ thật thay cho tự khai. Lưu vào `assessments` của hợp đồng nháp, không tính quota hay nợ | `level`, `weak_areas[]` |
| 5 | **Thời gian** | Khung giờ rảnh theo tuần, các giờ không được đụng tới (ngủ, ăn, gia đình). Nói rõ phase 1 chỉ chặn được Chrome trên máy tính (`ONB-11`) | `windows[]`, `protectedBlocks[]`, `timezone` |
| 6 | **Kiểm tra khả thi** | AI ước tính số giờ cần (theo khoảng) và so với số giờ cam kết. Nếu thiếu rõ ràng thì từ chối: tăng giờ hoặc lùi hạn (`ONB-12`, `ONB-13`) | `feasibility {ok, estimate_range, message}` |
| 7 | **Chặn** | Chọn từ preset (mạng xã hội, video, game, mua sắm, tin tức) và thêm domain riêng. **Danh sách đen luôn bắt buộc.** Có thể bật thêm chế độ danh sách trắng, chế độ này chỉ áp dụng trong khung giờ và phiên nhốt. **Bắt buộc** cài extension, bật "Allow in Incognito" và kiểm tra lại | `blocklist`, `extension_linked` |
| 8 | **Ký hợp đồng** | Hiện bản tóm tắt, user gõ lại câu cam kết, hợp đồng có hiệu lực ngay | `contract.status = active` |

**Ví dụ mục tiêu sau khi chuẩn hóa (bước 2)**

```json
{
  "statement": "Sẵn sàng phỏng vấn thuật toán vòng 1",
  "metric": "LeetCode medium giải được trong 35 phút",
  "target": "70% medium ngẫu nhiên trong 35 phút, 150 bài đã giải",
  "deadline": "2027-03-15",
  "assumptions": ["Ngôn ngữ: TypeScript", "Hiện đã giải 40 bài"],
  "questions": []
}
```

---

## 8. Vòng lặp hằng ngày

1. **00:00 (giờ địa phương), rollover:** quyết toán ngày cũ (task chưa đạt thành nợ, xét phá sản, tính streak), rồi lập kế hoạch ngày mới: chụp snapshot quota và khung giờ, soạn task (rải trong 30 phút). Khung giờ sớm nhất là 01:00 nên task luôn sẵn sàng trước khung đầu tiên.
2. **Đầu mỗi khung giờ:** extension hiện thông báo giao task.
3. **Sau 15 phút chưa bắt đầu task nào trong khung:** Chef nhắc. **Sau 30 phút:** ghi một vi phạm (mỗi khung tối đa 1 lần).
4. **Phiên làm:** đồng hồ chạy, extension theo dõi tab, chỉ cho phép các domain thuộc task.
5. **Nộp bằng chứng:** nghiệm thu tự động. Không đạt thì được thử lại 1 lượt.
6. **Giữa hai task:** rảnh quá 15 phút trong khung mà còn task thì Chef nhắc (không tính vi phạm).
7. **Đủ quota và hết nợ:** mở ngân sách giải trí trong ngày.
8. **Chủ nhật:** báo cáo tuần gồm tỷ lệ đạt, nợ, vi phạm, thời gian đã mất và dự báo trễ hạn.

---

## 9. Luật (rules engine)

Toàn bộ luật nằm trong `packages/core` dưới dạng hàm thuần (pure function), có unit test. Giá trị mặc định có thể chỉnh trong config, nhưng việc nới lỏng luôn phải chờ 72 giờ.

Nguồn sự thật chi tiết, kèm test case, là `docs/rules-spec.md`. Bảng dưới chỉ là bản tóm tắt. Quy ước chung: mọi khoảng thời gian là nửa mở `[start, end)`, "tối đa N" nghĩa là ≤ N.

| Luật | Mặc định |
|---|---|
| Lịch | Mỗi khung giờ dài ít nhất 30 phút, bắt đầu từ 01:00, nằm gọn trong một ngày, không chồng nhau, không đè lên giờ không được đụng tới; tổng mỗi ngày tối đa 8 giờ |
| Quota | Mỗi khung nhận `max(1, floor(số giờ × tasksPerHour))` task, với số giờ là độ dài danh nghĩa theo lịch (không đổi theo giờ mùa hè). Quota ngày = tổng các khung, được **chụp snapshot lúc lập kế hoạch** và không đổi trong ngày. Ngày không có khung giờ hoặc ngày nghỉ: quota 0 |
| Quyết toán | 00:00 giờ địa phương. Task của ngày D chưa đạt thì thành nợ. Lần nộp trước 00:00 mà đang chờ chấm thì chờ tối đa 15 phút. Không bao giờ quyết toán lại |
| Khóa khi còn nợ | Nợ > 0 thì site giải trí bị khóa **24/7**, kể cả ngoài khung giờ và trong ngày nghỉ |
| Nợ và quota | Nợ không thay thế quota, phải làm cả hai. Còn task nợ thì không được bắt đầu task thường, và nợ cũ nhất phải làm trước |
| Trả nợ | Task thường trượt hết lượt thì nợ +1 và được giao lại bằng một bản tương đương. Task nợ trượt thì được thay bằng bản tương đương khác, số nợ giữ nguyên |
| Ngưỡng phá sản | Nợ ≥ 3 × quota tham chiếu, trong đó quota tham chiếu = trung bình quota/ngày trong tuần, làm tròn lên, tối thiểu 1. Chỉ xét lúc quyết toán |
| Phạt phá sản | Xóa nợ; khóa site giải trí 48 giờ, **không có** mở khẩn cấp; reset streak; ghi vào hồ sơ vĩnh viễn |
| Thử lại | Mỗi task được nộp 2 lần (1 lần thử lại). Lần thử lại dùng bộ quiz mới |
| Số task mở cùng lúc | 1 |
| Hết timebox | Được làm tiếp đến hết ngày, không phạt, nhưng ghi "quá giờ". Vượt quá 2 lần timebox thì lần sau planner giảm độ khó |
| Tab lạc đề | Mỗi lần là 1 vi phạm. Đủ 3 vi phạm trong một phiên thì phiên bị hủy, đồng hồ chạy lại từ đầu, không mất lượt nộp |
| Chậm bắt đầu | Tính theo khung giờ: +15 phút chưa bắt đầu task nào (nợ cũng tính): nhắc. +30 phút: vi phạm, tối đa 1 lần mỗi khung |
| Mở khẩn cấp | Không cần giữ trang mở. Chờ 30 phút kể từ lúc yêu cầu, sau đó có 10 phút để gõ câu cam kết, quá hạn thì hủy. Được mở 15 phút và mất streak. Tối đa 2 lần trong 7 ngày trượt. Không áp dụng khi đang khóa toàn bộ |
| Ngân sách giải trí | 60 phút/ngày. Giảm thì có hiệu lực ngay, tăng phải chờ 72 giờ |
| Sửa hợp đồng | Nhóm lịch (khung giờ, tasksPerHour, deadline, mục tiêu, playbook): siết thì hiệu lực từ ngày kế tiếp, nới thì từ 00:00 của ngày đầu tiên sau 72 giờ. Nhóm chặn (danh sách, chế độ, ngân sách): siết thì ngay, nới thì sau đúng 72 giờ. Thay đổi không có trong bảng phân loại thì coi là nới. Hợp đồng có hiệu lực được tính trực tiếp từ các thay đổi đã đến hạn, không phụ thuộc lúc job chạy |
| Ngày nghỉ | Xin trước ít nhất 48 giờ (tính đến 00:00 của ngày nghỉ), tối đa 2 ngày/tháng (tính theo tháng của ngày nghỉ). Ngày ốm: 1 lần/tháng, có hiệu lực ngay, hủy các task còn lại của hôm đó, vẫn ghi vào hồ sơ. **Nợ vẫn giữ nguyên trong ngày nghỉ** |
| Phiên nhốt | User tự chọn 1–12 giờ, chỉ cho phép danh sách trắng (rỗng thì chỉ còn app và domain của task), không hủy được |
| Khiếu nại | 1 lần trong 7 ngày trượt, chỉ áp dụng cho kết quả do AI chấm, chấm lại bằng model khác. Cửa sổ khiếu nại đóng lúc quyết toán |
| Kiểm tra khả thi | AI ước tính `[min, max]` số giờ cần. Giờ cam kết đến deadline < min: từ chối. Từ min đến dưới điểm giữa: cho ký kèm cảnh báo. Từ điểm giữa trở lên: cho ký. Trần cứng 8 giờ/ngày. Khung giờ không được đè lên các giờ không được đụng tới |
| Đổi múi giờ | Hiệu lực tại mốc quyết toán của ngày hiện tại (theo múi giờ cũ). Ngày đầu tiên theo múi mới bắt đầu tại mốc đó hoặc lúc 00:00 theo múi mới, lấy mốc muộn hơn; khoảng hở nếu có không thuộc ngày nào; khung giờ bắt đầu trước mốc đó bị bỏ. Tối đa 2 lần/tháng |
| Streak | +1 khi ngày có quota > 0, đủ quota, nợ bằng 0 và không có lần mở khẩn cấp nào trong ngày. Ngày có quota 0: giữ nguyên (trừ khi còn nợ). Reset khi thiếu quota, còn nợ, mở khẩn cấp hoặc phá sản |
| Thoát | Một last warning, sau đó im lặng (xem mục 15) |

### Trạng thái chặn

Hàm `computeEnforcement(state, now)` trả về trạng thái đầu tiên khớp, theo thứ tự ưu tiên:

| Ưu tiên | Trạng thái | Điều kiện | Hành vi |
|---|---|---|---|
| 1 | `LOCKDOWN_WHITELIST` | Đang trong phiên nhốt | Chỉ mở các domain trong danh sách trắng và domain của task |
| 2 | `LOCKDOWN_BANKRUPT` | Đang trong 48 giờ sau phá sản | Khóa danh sách đen, không có mở khẩn cấp |
| 3 | `EMERGENCY` | Đang trong 15 phút mở khẩn cấp | Mở |
| 4 | `DEBT_LOCK` | Nợ > 0, ngoài khung giờ | Khóa danh sách đen 24/7 |
| 5 | `WINDOW_LOCK` | Trong khung giờ, còn nợ, chưa đủ quota hoặc hết ngân sách | Khóa theo chế độ của hợp đồng |
| 6 | `BUDGET` | Trong khung giờ, đủ quota, còn ngân sách | Mở và đếm phút đã dùng |
| 7 | `FREE` | Ngoài khung giờ, ngày nghỉ, ngày có quota 0 | Mở |

**Chính sách chặn**

- **Danh sách đen:** mọi hợp đồng bắt buộc có (ít nhất 1 mục), kể cả khi dùng chế độ danh sách trắng.
- **Chế độ danh sách trắng:** chỉ áp dụng ở `WINDOW_LOCK` và `LOCKDOWN_WHITELIST`. Trong khung giờ có quota, còn nợ vẫn là `WINDOW_LOCK` nên danh sách trắng vẫn áp dụng. `DEBT_LOCK` (nợ, ngoài khung giờ) và `LOCKDOWN_BANKRUPT` chỉ chặn danh sách đen, nên còn nợ thì user vẫn dùng được các trang bình thường ngoài khung giờ.
- **Luôn cho phép, ở mọi trạng thái:** origin của web app, API, trang của extension và domain đăng nhập OAuth (`ALWAYS_ALLOW`).
- **Trong phiên làm:** `allowedDomains` của task đang làm luôn được mở, kể cả khi nằm trong danh sách đen. Domain user tự khai cho tài liệu thì không: danh sách chặn thắng (`ONB-15`).

### Vòng đời của task

`is_debt` là **cờ** đi kèm task, không phải trạng thái. Task tương đương sinh ra để thay task nợ sẽ thừa hưởng `debt_since`.

```mermaid
stateDiagram-v2
  [*] --> scheduled
  scheduled --> active: bắt đầu phiên
  active --> scheduled: phiên bị hủy (3 vi phạm)
  active --> submitted: nộp bằng chứng
  submitted --> passed: đạt
  submitted --> active: không đạt, còn lượt
  submitted --> failed: không đạt, hết lượt
  failed --> passed: khiếu nại thắng
  scheduled --> cancelled: ngày ốm, phá sản, hoặc khiếu nại thắng (task tương đương)
  active --> cancelled: ngày ốm hoặc phá sản
  submitted --> cancelled: ngày ốm hoặc phá sản
  passed --> [*]
  failed --> [*]
  cancelled --> [*]
```

---

## 10. Hệ thống playbook (phần cần thiết kế đầu tiên)

Playbook được định nghĩa bằng code trong `packages/playbooks`, có kiểm tra kiểu và đánh version. Database chỉ lưu `slug` và `version` mà hợp đồng đang dùng.

```ts
import { z } from "zod";

export const VerifyMethod = z.discriminatedUnion("type", [
  z.object({ type: z.literal("leetcode_ac") }),
  z.object({ type: z.literal("github_commit"), pathGlob: z.string().optional(), minChangedLines: z.number().default(10) }),
  z.object({ type: z.literal("codeforces_ac") }),                       // Phase 2
  z.object({ type: z.literal("quiz"), questions: z.number().min(2).max(5), passRatio: z.number(), secondsPerQuestion: z.number().default(45) }),
  z.object({ type: z.literal("ai_text"), rubricId: z.string(), minWords: z.number().optional(), maxPasteChars: z.number().default(40) }),
  z.object({ type: z.literal("ai_image"), rubricId: z.string(), requireSessionCode: z.boolean().default(true) }),
  z.object({ type: z.literal("ai_audio"), rubricId: z.string(), minSeconds: z.number() }),  // Phase 2
]);

export const TaskType = z.object({
  id: z.string(),                         // "lc_solve"
  description: z.string(),                // mô tả cho planner
  source: z.string(),                     // id của candidate pool
  verify: z.array(VerifyMethod).min(1),   // chạy theo thứ tự, tất cả phải đạt
  timeboxMin: z.tuple([z.number(), z.number()]),
  allowedDomains: z.array(z.string()),    // domain hợp lệ trong phiên làm
});

export const Rubric = z.object({
  id: z.string(),
  criteria: z.array(z.object({ name: z.string(), weight: z.number(), passHint: z.string() })),
  passScore: z.number(),                  // 0–100
});

export const Playbook = z.object({
  slug: z.string(),                       // "dev-leetcode"
  version: z.number().int(),
  role: z.enum(["developer", "student", "language", "designer", "upskill", "reader"]),
  name: z.string(),
  goalTemplates: z.array(z.object({ label: z.string(), metric: z.string(), example: z.string() })),
  connections: z.array(z.enum(["leetcode", "github", "codeforces"])).default([]),
  acceptsMaterials: z.boolean(),          // cho upload tài liệu riêng
  placement: z.object({ kind: z.enum(["quiz", "api_stats", "sample_task"]), minutes: z.number() }),
  taskTypes: z.array(TaskType).min(1),
  rubrics: z.array(Rubric),
  effortModel: z.string(),                // gợi ý cho AI khi ước tính khả thi
  defaults: z.object({ tasksPerHour: z.number() }),
});
```

**Ví dụ rút gọn: `dev-leetcode`**

```ts
export const devLeetcode: Playbook = {
  slug: "dev-leetcode", version: 1, role: "developer", name: "Thuật toán / LeetCode",
  goalTemplates: [{ label: "Chuẩn bị phỏng vấn", metric: "tỷ lệ giải medium trong 35 phút", example: "70% medium trước 15/03" }],
  connections: ["leetcode"], acceptsMaterials: false,
  placement: { kind: "api_stats", minutes: 10 },     // thống kê tag + 1 bài easy có giới hạn thời gian
  taskTypes: [
    { id: "lc_solve", description: "Giải 1 bài theo tag còn yếu", source: "leetcode_pool",
      verify: [{ type: "leetcode_ac" }, { type: "quiz", questions: 3, passRatio: 0.67, secondsPerQuestion: 45 }],
      timeboxMin: [20, 45], allowedDomains: ["leetcode.com"] },
    { id: "lc_review", description: "Giải lại bài cũ đến hạn ôn", source: "review_queue",
      verify: [{ type: "leetcode_ac" }], timeboxMin: [15, 30], allowedDomains: ["leetcode.com"] },
  ],
  rubrics: [], effortModel: "…", defaults: { tasksPerHour: 2 },
};
```

**Ví dụ rút gọn: `student-exam` (kiểm chứng role non-dev)**

- **Nguồn:** tài liệu user upload (giáo trình, đề cương). AI chia thành từng chương và dạng bài.
- **Task:** "Giải 8 bài tích phân từng phần, chương 3, trang 112–114."
- **Nghiệm thu:** `ai_image` (chụp bài giải trên giấy, có mã phiên viết tay), sau đó `quiz` 3 câu.
- **Domain cho phép:** các trang được khai báo khi upload tài liệu (nếu có).

**Playbook cho MVP (đã chốt):** `dev-leetcode`, `dev-ai-oss` (khám phá model và repo AI mới, nghiệm thu bằng commit ghi chú vào repo learning-log và quiz), `student-exam`.

**Quy ước cho playbook (chốt ở M3):**
- Chuỗi hiển thị cho user (`name`, các field của `goalTemplates`) có dạng `{ vi, en }` ngay trong playbook. Chuỗi chỉ dành cho AI (`description` của task type, `effortModel`, `passHint` của rubric) viết tiếng Anh.
- Mỗi task type có ít nhất một verifier **không cần AI chấm** (`leetcode_ac`, `github_commit`, `codeforces_ac`, `quiz`), nên không task nào chỉ dựa vào phán đoán của AI.
- `source` thuộc tập cố định: `leetcode_pool`, `review_queue`, `hf_models`, `github_repos`, `user_materials`.
- Giá trị mặc định của verifier nằm trong `packages/config` (`VERIFIER_DEFAULTS`).
- Kiểm tra thêm khi parse: `timeboxMin` là `[a, b]` với `5 ≤ a ≤ b ≤ 90`; `passRatio ∈ (0, 1]`; trọng số rubric cộng đúng 100; `passScore ∈ [0, 100]`; id và tên tiêu chí không trùng; `rubricId` phải tồn tại; `allowedDomains` là hostname chữ thường; `tasksPerHour > 0`; `leetcode_ac` cần connection `leetcode`, `github_commit` cần `github`.
- Playbook MVP không dùng verifier Phase 2 (`codeforces_ac`, `ai_audio`). `allowedDomains` của `student-exam` để rỗng; domain user khai báo khi upload tài liệu được ghép thêm lúc chạy, trừ domain nằm trong danh sách chặn (`ONB-15`).
- Quiz dùng `minCorrect` (số câu đúng tối thiểu, nguyên, `1 ≤ minCorrect ≤ questions`) thay cho `passRatio`, để tránh lỗi làm tròn (0,67 × 3 thành 3/3).
- Task có `leetcode_ac` phải có `quiz` (§12). Task dùng nguồn `user_materials` cần `acceptsMaterials`; placement `api_stats` cần ít nhất một connection.
- Mã phiên của `ai_image` là cổng bắt buộc kiểm tra trước khi chấm rubric (`requireSessionCode`), không phải một tiêu chí có trọng số.
- Id của task type, rubric và tiêu chí là `snake_case`; trọng số rubric là số nguyên; `passScore` trong `(0, 100]`. Một phiên bản playbook đã phát hành không được sửa tại chỗ (test snapshot); muốn đổi thì tăng `version`.

---

## 11. Task engine

### Pipeline batch đêm

1. **Chạy trong rollover.** Cron chạy mỗi 5 phút, chọn những user đã qua 00:00 giờ địa phương mà ngày cũ chưa quyết toán hoặc ngày mới chưa lập kế hoạch. Rollover là state machine trên `day_plans` (chờ quyết toán → đã quyết toán → đã lập kế hoạch). Mỗi bước idempotent, nên không lần chạy Worker nào phải chờ lâu. Quyết toán xong mới lập kế hoạch. Các lời gọi LLM được rải đều trong 30 phút; khung giờ sớm nhất là 01:00.
2. **Gom ngữ cảnh:** hợp đồng, tuần hiện tại trong lộ trình, trình độ, kết quả gần đây (đạt/trượt, phần còn yếu), nợ, hàng đợi ôn tập, số khung giờ của ngày mới (để suy ra số task).
3. **Dựng candidate pool bằng code, không dùng LLM**, chỉ từ dữ liệu thật:
   - Danh sách bài LeetCode, lọc theo tag và độ khó.
   - Model/repo trending từ Hugging Face Hub API và GitHub Search API. Cache **một lần mỗi ngày, dùng chung cho mọi user**.
   - Các chương và dạng bài trích từ tài liệu user upload.
4. **LLM chọn từ pool và soạn task.** Chỉ được tham chiếu `candidateId` có trong pool, không được tự viết URL.
5. **Kiểm tra bằng Zod** và đối chiếu `candidateId`. Nếu lỗi thì thử lại, rồi lần lượt rơi xuống các lựa chọn dự phòng.
6. **Ghi snapshot và task** cho ngày mới vào `day_plans` và `tasks`, gắn task vào từng khung giờ. Quiz được sinh luôn trong cùng lượt gọi và lưu ẩn. Nếu đến giờ khung đầu tiên mà chưa có kế hoạch, API sinh ngay task mẫu.

### Schema output

```ts
export const QuizItem = z.object({
  question: z.string(),
  options: z.array(z.string()).length(4),
  answerIndex: z.number().int().min(0).max(3),
});

export const GeneratedTask = z.object({
  candidateId: z.string(),
  taskType: z.string(),
  // Không có title: code ghép từ mẫu và tên candidate.
  why: z.string().max(160),                     // dựa trên dữ liệu: "tag two-pointers mới giải 3 bài"
  instructions: z.array(z.string()).max(6),     // rỗng với bài LeetCode (code viết, tránh lộ lời giải)
  timeboxMin: z.number().int().min(5).max(90),
  difficulty: z.enum(["easy", "medium", "hard"]),
  acceptance: z.array(z.string()).max(4),       // rỗng khi instructions rỗng
  quiz: z.array(QuizItem).max(5).optional(),    // để trống nếu quiz phụ thuộc vào bài nộp
});

export const DayPlan = z.object({
  date: z.string(),
  tasks: z.array(GeneratedTask).min(1),
});
```

### Chuỗi dự phòng

Thứ tự model nằm trong `AI_CHAINS` (`packages/config`), có hai chuỗi:

1. **User đang chờ** (onboarding): Gemini Helium (tối đa 10 giây) → 3.1 Flash-Lite → 3.5 Flash-Lite → OpenRouter `:free`.
2. **Chạy ban đêm** (soạn kế hoạch): Gemini 3.8 Flash → 3.6 Flash → các model ở chuỗi trên.
3. Mọi model đều là free tier; một model lỗi, quá giờ hoặc trả kết quả không hợp lệ thì chuyển sang model kế tiếp.
4. **Task mẫu không cần LLM**, sinh trực tiếp từ pool (ví dụ: "Giải bài {slug}. 35 phút."). Nhờ vậy user luôn có việc, không có ngày nào "AI lỗi nên được nghỉ".

### Ước tính quota LLM

Mỗi user mỗi ngày dùng khoảng: 1 lượt soạn kế hoạch, cộng k lượt chấm (k là số task cần AI chấm). Báo cáo tuần không dùng AI. Với 2 task/ngày thì tối đa khoảng 3 lượt/user/ngày. Lấy con số này đối chiếu với giới hạn request/ngày hiển thị trong AI Studio để biết free tier gánh được bao nhiêu user.

### Prompt (cấu trúc)

- **System:** vai planner của Chef. Luật: chỉ dùng candidate có trong pool, không bịa link, output JSON đúng schema, giọng ngắn và mang tính mệnh lệnh.
- **Context:** mục tiêu, tuần hiện tại trong lộ trình, trình độ, phần còn yếu, kết quả 7 ngày qua, số nợ, số task cần giao.
- **Pool:** danh sách candidate với id ngắn (`k1`, `k2`…) do code đặt; code đổi lại id thật sau khi kiểm tra.
- **Grader** (dùng khi chấm `ai_text`, `ai_image`, `ai_audio`): rubric và bài nộp, trả về `{passed, score, issues[], feedback}`. Phần feedback tối đa 2 câu, giọng Chef.

---

## 12. Nghiệm thu và chống gian lận

| Verifier | Cách hoạt động | Chống gian lận |
|---|---|---|
| `leetcode_ac` | Gọi GraphQL `recentAcSubmissionList` (tối đa 20 bài AC gần nhất, public), khớp `titleSlug` và kiểm tra `timestamp` nằm trong khoảng từ `started_at` đến lúc nộp | Bắt buộc quiz sau đó (hướng giải, độ phức tạp, vì sao chọn cấu trúc dữ liệu đó). Xác minh chủ tài khoản |
| `github_commit` | GitHub REST: lấy commits với `author` và `since` trên repo đã chọn, có thể lọc thêm theo path | OAuth GitHub đảm bảo đúng chính chủ. Đặt ngưỡng số dòng thay đổi tối thiểu. Quiz soạn từ chính diff và chủ đề của task (`VER-07`) |
| `quiz` | 2–5 câu trắc nghiệm, sinh riêng cho từng task | Giới hạn 45 giây/câu, không được quay lại câu trước, xáo thứ tự đáp án |
| `ai_text` | Viết trong editor của app, AI chấm theo rubric | Editor ghi nhận thao tác dán: dán quá ngưỡng thì bài không hợp lệ. Có quiz vấn đáp về chính bài viết |
| `ai_image` | Chụp trực tiếp bằng camera trong web app, AI vision chấm theo rubric | **Mã phiên 4 ký tự** phải viết tay lên giấy và xuất hiện trong ảnh. Ưu tiên chụp trực tiếp thay vì chọn file (chỉ ở mức best effort) |
| `ai_audio` (Phase 2) | Ghi âm trực tiếp trong trình duyệt | Đề chỉ hiện ra khi bấm ghi. Không cho upload file |

**Xác minh chủ tài khoản**

- **LeetCode:** đặt một mã ngẫu nhiên vào phần giới thiệu trên profile, server kiểm tra qua GraphQL (`profile.aboutMe`; cần kiểm tra lại khi implement), sau đó user có thể xóa mã.
- **GitHub:** đăng nhập OAuth qua Supabase Auth.
- **Codeforces (Phase 2):** nộp một bài lỗi biên dịch vào bài được chỉ định trong vòng 5 phút.

**Lưu ý:** API của LeetCode là API không chính thức và có thể hỏng bất cứ lúc nào. Khi đó tự động chuyển sang quiz kèm `ai_text` (giải thích lời giải).

---

## 13. Chrome extension (WXT, Manifest V3)

**Nhiệm vụ**

- **Chặn:** thực thi trạng thái từ `computeEnforcement`. Dùng `declarativeNetRequest` (dynamic rules) để chuyển hướng domain bị chặn về trang `blocked.html` của extension.
- **Trang chặn:** hiện task hiện tại, đồng hồ, số nợ, thời gian đã mất hôm nay, và nút mở khẩn cấp (chờ 30 phút).
- **Chế độ danh sách trắng:** một rule chặn toàn bộ `main_frame` với độ ưu tiên thấp, cộng các rule cho phép với độ ưu tiên cao hơn.
- **Ngân sách giải trí:** đếm thời gian trên các domain giải trí khi đang ở trạng thái `BUDGET`.
- **Theo dõi tab trong phiên:** dùng `tabs.onActivated`, `tabs.onUpdated` và nhịp mỗi phút. Lạc đề là domain trong danh sách đen, quyết định ngay trên máy (`SIG-01`). Không phân loại domain lạ: LLM đang dùng là free tier (luật 11).
- **Heartbeat:** dùng `chrome.alarms` gửi tín hiệu mỗi 5 phút.
- **Thông báo:** dùng `chrome.notifications` cho giao task, nhắc nhở, nghiệm thu, quyết toán. Đây là kênh thông báo chính của MVP.
- **Gỡ extension:** gọi `chrome.runtime.setUninstallURL("https://<app>/exit#t=<token>")` sau khi đăng nhập.
- **Incognito:** kiểm tra `chrome.extension.isAllowedIncognitoAccess()`. Nếu chưa bật thì dashboard và trang chặn hiện cảnh báo, và chưa cho ký hợp đồng.
- **Đăng nhập:** web app xin cho trình duyệt một mã thiết bị (`EXT-01`) rồi gửi sang extension qua `externally_connectable`. Session Supabase không rời web app.
- **Hoạt động offline:** cache snapshot trạng thái và tự tính lại theo đồng hồ máy.

**Quyền cần xin:** `declarativeNetRequest`, `tabs`, `alarms`, `storage`, `notifications`, cùng host permissions. Rule chuyển hướng cần host permission, nên phải giải trình rõ khi nộp lên Chrome Web Store.

**Giới hạn đã biết (nói thẳng với user)**

- Không chặn được trình duyệt khác. Phase 3 sẽ có giải pháp chặn ở cấp hệ điều hành.
- Không chặn được điện thoại. Phase 2 làm app Android.
- User có thể tắt extension. Khi đó heartbeat bị mất: trong khung giờ thì ghi vi phạm và task không xong sẽ thành nợ như bình thường; nếu mất kéo dài thì xử lý theo mục 15.

---

## 14. Giọng của Chef

**Nhân vật:** Chef là một bếp trưởng khó tính, nói ít, chỉ quan tâm món ra có chín hay không. Đây là nhân vật gốc, **không** bắt chước câu cửa miệng hay phong cách của bất kỳ đầu bếp nổi tiếng có thật nào.

**Quy tắc**

- Câu ngắn, mang tính mệnh lệnh, có số liệu và thời hạn.
- Không khen, không động viên, không xin lỗi, không cảm thán, không emoji.
- **Chê món, không chê người.** Nặng bằng sự thật và hậu quả, không bằng chửi bới. Chửi thì user cãi được, con số thì không.
- Ẩn dụ bếp chỉ là gia vị. Con số, thời hạn và hậu quả luôn phải đọc hiểu được ngay, kể cả với người chưa quen giọng của Chef.

**Từ điển bếp (chỉ dùng trong lời thoại)**

| Khái niệm trong code | Chef nói |
|---|---|
| Task | Order |
| Bắt đầu phiên làm | Lên bếp |
| Quiz | Nếm thử |
| Đạt | Chín |
| Không đạt | Còn sống |
| Tab lạc đề | Rời bếp |
| Quyết toán cuối ngày | Hết ca |
| Phá sản | Đóng bếp |
| Kết thúc hợp đồng | Tắt bếp |
| Nợ việc | Nợ (giữ nguyên cho rõ) |

| Tình huống | Mẫu |
|---|---|
| Giao việc | *20:00. Order 1/2: Container With Most Water. 35 phút. Lên bếp.* |
| Chưa bắt đầu | *15 phút. Bếp vẫn nguội. 15 phút nữa tính vi phạm.* |
| Tab lạc đề | *youtube.com không có trong công thức. Rời bếp 1/3.* |
| Quiz | *Nếm thử: 3 câu, 45 giây mỗi câu.* |
| Đạt | *Chín. Còn 1 order.* |
| Không đạt | *Còn sống: chưa giải thích được vì sao O(n). Còn 1 lượt.* |
| Hết ca | *Hết ca. 1 order chưa ra. Nợ: 2. Giải trí khóa đến khi trả hết.* |
| Phá sản | *Nợ 6, vượt ngưỡng. Đóng bếp. Xóa nợ, khóa toàn bộ 48 giờ, không mở khẩn cấp. Đã ghi vào hồ sơ.* |
| Mở khẩn cấp | *Xin rời bếp. Chờ 30 phút. Streak 12 ngày sẽ mất.* |
| Nới hợp đồng | *Đã ghi nhận. Hiệu lực sau 72 giờ: 08/12 21:14.* |
| Bất khả thi | *5 giờ/tuần không nấu kịp mục tiêu này trước 06/2027. Tăng giờ hoặc lùi hạn.* |
| Báo cáo tuần | *Tuần 49: 9/14 order chín (64%). Nợ 2. Vi phạm 11. Mất 6h40 = 13 order. Dự báo đạt mục tiêu 14/09/2027, trễ 3 tháng.* |
| Last warning | *30 ngày: 41 giờ đứng bếp, 87 order chín, nợ 3. Tắt bếp là kết thúc hợp đồng và xóa streak. Không nhắc lại.* |

Tất cả template nằm trong `packages/voice`. LLM chỉ điền phần `feedback` và `why`, có giới hạn độ dài.

---

## 15. Thoát (exit flow)

| Kênh | Cơ chế | Kết quả |
|---|---|---|
| Thoát trong app | Cài đặt → Kết thúc hợp đồng → màn last warning với số liệu thật → gõ "kết thúc" | `contract.status = terminated`. Extension chuyển về `FREE` và gỡ toàn bộ rule |
| Gỡ extension | `setUninstallURL` mở `/exit#t=token`, và chính trang này là last warning | `contract.status = abandoned`. Không gửi email |
| Mất heartbeat kéo dài | Không có heartbeat liên tục ≥ 72 giờ **và** trong khoảng đó bỏ lỡ trọn vẹn ít nhất 2 khung giờ cam kết (ngày nghỉ đã duyệt không tính) | Gửi **1 email** last warning, `contract.status = abandoned` |

- Mọi kênh dùng chung cờ `last_warning_sent_at`, nên **tối đa một lần cho mỗi hợp đồng**.
- Sau khi thoát: **không gửi bất kỳ thông báo hay email nào nữa.** Ngoại lệ duy nhất là chính last warning, được phát ra cùng lúc với lần chuyển trạng thái và miễn khỏi bộ lọc thông báo.
- Dữ liệu được giữ lại để user có thể ký hợp đồng mới. Xóa hẳn khi user yêu cầu xóa tài khoản.

---

## 16. Kiến trúc và tech stack

```mermaid
flowchart LR
  subgraph Client
    W[Web app - React]
    E[Chrome extension - WXT]
  end
  subgraph Cloudflare
    A[API - Hono on Workers]
    C[Cron triggers]
  end
  subgraph Supabase
    DB[(Postgres + RLS)]
    AU[Auth]
    ST[Storage]
  end
  subgraph External
    G[Gemini API]
    O[OpenRouter free]
    LC[LeetCode GraphQL]
    GH[GitHub API]
    HF[Hugging Face Hub API]
    M[Email provider]
  end
  W --> A
  E --> A
  W --> AU
  C --> A
  A --> DB
  A --> ST
  A --> G
  A -.->|fallback| O
  A --> LC
  A --> GH
  A --> HF
  A --> M
```

| Thành phần | Lựa chọn | Ghi chú |
|---|---|---|
| Ngôn ngữ, monorepo | TypeScript, pnpm workspaces, Turborepo | Chia sẻ schema và luật giữa web, extension, API. Scope package: `@repo/*` |
| i18n | Template thông điệp trong `packages/voice` (vi, en); UI dùng cùng cơ chế key | MVP mặc định tiếng Việt |
| Múi giờ | Luxon | Core không dùng `Date` trực tiếp |
| Web | React, Vite, TanStack Router và Query, Tailwind CSS, shadcn/ui | Host trên Cloudflare. Chưa làm PWA: chưa có manifest và service worker |
| Extension | WXT (Manifest V3) | Cùng một codebase cho Chrome và Edge |
| API, jobs | Hono trên Cloudflare Workers, Cron Triggers | Theo dõi giới hạn CPU và số subrequest mỗi lần chạy của gói free (đo ở spike S5). Job chia thành lô nhỏ, chạy qua nhiều lần cron; khi số user lớn thì tách sang queue |
| Database, auth, file | Supabase: Postgres, RLS, Auth (email, GitHub; Google chưa bật), Storage | Free: 500 MB DB, 1 GB storage, 50.000 MAU. Project bị tạm dừng nếu ít hoạt động trong một tuần, nhưng app dùng hằng ngày thì không sao |
| AI | Gemini API (free tier), structured output qua Vercel AI SDK với Zod; OpenRouter `:free` làm dự phòng | Quota Gemini tính theo project, xem trong AI Studio. OpenRouter `:free`: 20 request/phút, 50 request/ngày (1.000/ngày sau khi mua 10 USD credit) |
| Email | Một dịch vụ có free tier (ví dụ Resend) | Chỉ dùng cho last warning khi mất heartbeat |
| Dữ liệu ngoài | `leetcode-query`, GitHub REST, Hugging Face Hub API | |
| Test, CI | Vitest, Playwright, GitHub Actions | `packages/core` phải có độ phủ test cao |
| Theo dõi | Log của Workers và SQL (`docs/deploy.md` mục 6) | Sentry và PostHog chưa dùng, chờ chủ dự án quyết định (decisions 27/12/2026) |
| Phát hành | Chrome Web Store (phí đăng ký một lần) | |

**Cấu trúc monorepo**

```
<repo>/             # package scope: @repo/*
├─ apps/
│  ├─ web/          # React + Vite: onboarding, dashboard, nộp bài, exit page
│  ├─ extension/    # WXT: chặn, trang chặn, theo dõi tab, heartbeat, thông báo
│  └─ api/          # Hono on Workers: REST + cron handlers
├─ packages/
│  ├─ core/         # rules engine thuần: quota, nợ, quyết toán, phá sản, enforcement, cooldown
│  ├─ playbooks/    # schema Zod + định nghĩa playbook
│  ├─ ai/           # prompts, schemas, chuỗi provider dự phòng
│  ├─ verifiers/    # leetcode, github, quiz, ai_text, ai_image
│  ├─ voice/        # template thông điệp của persona (vi, en)
│  ├─ config/       # APP_NAME, persona, hằng số luật mặc định
│  └─ db/           # type sinh từ schema, query helpers
└─ supabase/
   ├─ migrations/
   └─ seed.sql
```

---

## 17. Data model (Postgres)

Mọi bảng chứa dữ liệu user đều có cột `user_id`, kể cả bảng con của `contracts` (để policy đơn giản và nhanh), và bật RLS với điều kiện `user_id = auth.uid()`. Onboarding ghi vào một hợp đồng `draft` (mỗi user tối đa một bản nháp); khi nháp, các cột `deadline`, `commitment_sentence`, `tasks_per_hour`, `budget_min`, `block_mode` được để trống. **Client chỉ được đọc** dòng của chính mình; mọi thao tác ghi đi qua API (service role) để core áp luật. Bảng `quizzes` không cấp quyền nào cho client. Giờ trong lịch lưu dạng `text` `HH:mm` (cho phép `24:00` ở giờ kết thúc), khớp core. `user_id` tham chiếu `auth.users` với `on delete cascade`. File upload nằm ở bucket private `materials` và `submissions`, đường dẫn bắt đầu bằng `<user_id>/`; client chỉ đọc file của mình, upload qua signed URL do API cấp. Thời gian lưu dạng `timestamptz`. `profiles.timezone` (IANA, ví dụ `Asia/Ho_Chi_Minh`) là múi giờ hiện tại; lịch của từng ngày tính theo `day_plans.tz` trong snapshot.

| Bảng | Cột chính | Ghi chú |
|---|---|---|
| `profiles` | id, display_name, timezone, age_confirmed, created_at | |
| `contracts` | id, user_id, playbook_slug, playbook_version, goal (jsonb), level, deadline, commitment_sentence, tasks_per_hour, budget_min, block_mode, current_streak, best_streak, status (`draft`/`active`/`terminated`/`abandoned`), signed_at, last_warning_sent_at, revision | Mỗi user có tối đa 1 hợp đồng `active`. `revision` tăng ở mỗi lần API ghi trạng thái; ghi với số cũ bị từ chối, API nạp lại và tính lại |
| `day_plans` | contract_id, user_id, date, tz, starts_at, ends_at, windows (jsonb snapshot), quota, quota_ref, plan_after, planned_at, settled_at, quota_met, streak_after | Khóa chính `(contract_id, date)`. Rollover là state machine trên bảng này. `settled_at` đảm bảo quyết toán idempotent; `plan_after` dùng để rải lời gọi LLM; `starts_at` và `ends_at` xử lý ngày bị rút ngắn khi đổi múi giờ |
| `protected_blocks` | id, contract_id, user_id, weekday, start_time, end_time, label | Giờ không được đụng tới (ngủ, ăn, gia đình) |
| `timezone_changes` | id, user_id, from_tz, to_tz, requested_at, effective_at | `effective_at` là mốc quyết toán theo múi cũ; dùng để đếm giới hạn mỗi tháng |
| `contract_changes` | id, contract_id, user_id, ops (jsonb, `ChangeOp[]`), group (`schedule`/`blocking`), kind (`tighten`/`relax`), requested_at, effective_at, applied_at, cancelled_at | Cơ chế chờ 72 giờ. Hợp đồng có hiệu lực = hợp đồng gốc + các thay đổi có `effective_at ≤ now` và chưa hủy |
| `schedule_windows` | id, contract_id, user_id, weekday, start_time, end_time | |
| `blocklists` | contract_id, user_id, presets (text[]), custom_domains (text[]), whitelist (text[]) | |
| `connections` | id, user_id, provider, external_username, verified_at, verification_code, repo | `verification_code`: mã đặt vào About Me của LeetCode, xóa khi đã xác minh. `repo`: repo learning-log (`owner/name`) cho `github_commit` |
| `materials` | id, user_id, contract_id, storage_path, title, domains (text[]), page_count, extracted_outline (jsonb), model, prompt_version | Storage bucket private, chỉ PDF, tối đa 10 MB. `domains`: trang user khai báo, ghép vào `allowedDomains` của task dùng tài liệu |
| `roadmap_weeks` | id, contract_id, user_id, week_index, objectives (jsonb), status, model, prompt_version | `objectives` = `{title, items[], chapterIds[]}`; `chapterIds` trỏ vào dàn ý của `materials` |
| `assessments` | id, contract_id, user_id, kind, items (jsonb), result (jsonb) | Bài kiểm tra đầu vào |
| `tasks` | id, contract_id, user_id, date, window_id, task_type, candidate_id, title, why, instructions (jsonb), timebox_min, difficulty, acceptance (jsonb), verify (jsonb), status, attempts, quiz_version, is_debt, debt_since, origin_task_id, cancel_reason, allowed_domains, session_code, started_at, due_at, passed_at, created_at, model, prompt_version | |
| `pool_candidates` | source, id, title, difficulty, tags (text[]), detail, refreshed_at | Pool dùng chung cho mọi user (LeetCode, model, repo), làm mới mỗi ngày. Không chứa dữ liệu user, client không đọc được. URL do code dựng từ `source` và `id` |
| `quizzes` | id, task_id, user_id, version, items (jsonb, có đáp án), answers (jsonb), score, passed | Không trả đáp án về client. Mỗi lần thử lại tạo một `version` mới |
| `submissions` | id, task_id, user_id, attempt_no, kind, payload (jsonb), storage_path, submitted_at, verdict, verdict_at, score, feedback, verifier | `submitted_at` dùng để xét đủ quota |
| `sessions` | id, task_id, user_id, started_at, ended_at, violation_count, overtime_at | Phiên mở = `ended_at` trống và task đang `active`. `overtime_at` gắn cờ quá giờ một lần mỗi phiên |
| `violations` | id, user_id, session_id (nullable), kind, domain, window_date, window_id, gap_started_at, at | Chỉ lưu domain, không lưu URL đầy đủ. `session_id` để trống với `late_start` và `heartbeat_gap`. Unique `(user_id, window_date, window_id)` khi `kind = late_start`; unique `(user_id, gap_started_at)` khi `kind = heartbeat_gap` |
| `debt_ledger` | id, contract_id, user_id, task_id, delta, reason (`unfinished`/`failed`/`paid`/`bankrupt`/`appeal`), at | Nhật ký kiểm toán. Tổng các delta phải luôn bằng số task nợ đang mở |
| `unlocks` | id, user_id, kind (`emergency`), status (`pending`/`granted`/`expired`), requested_at, eligible_at, granted_at, expires_at | |
| `lockdowns` | id, user_id, kind (`bankrupt`/`voluntary`), starts_at, ends_at | |
| `rest_days` | id, contract_id, user_id, date, kind (`planned`/`sick`), status (`approved`/`cancelled`), requested_at | |
| `discipline_records` | id, user_id, kind (`bankruptcy`/`emergency_unlock`/`abandoned`/`sick_day`), ref_id, at | Hồ sơ kỷ luật vĩnh viễn |
| `devices` | id, user_id, kind (`extension`), last_heartbeat_at, uninstall_token_hash, incognito_allowed | Khoảng mất heartbeat được phát hiện lúc nhận heartbeat (so với `last_heartbeat_at`), và bởi watchdog cho khoảng đang diễn ra |
| `usage_daily` | user_id, date, distraction_minutes, budget_used_min | Dùng cho gương thời gian và báo cáo |
| `device_usage` | device_id, user_id, date, minutes | Số phút từng trình duyệt đã báo trong ngày, để gửi lại không cộng hai lần (`EXT-07`) |
| `ai_calls` | user_id, day, calls | Số lần gọi AI trong onboarding mỗi ngày (`ONB-18`) |
| `weekly_reports` | id, user_id, week_start, stats (jsonb), forecast (jsonb), message | |
| `appeals` | id, user_id, submission_id, requested_at, result, resolved_at | Khiếu nại 1 lần trong 7 ngày trượt |
| `notifications` | id, user_id, contract_id, kind, dedupe_key, channel, payload (jsonb), status, created_at, sent_at | Outbox. Bộ lọc chặn mọi thông báo của hợp đồng không còn `active`, trừ đúng một `last_warning`. Unique `(contract_id, kind)` khi `kind = last_warning`; unique `(user_id, kind, dedupe_key)` khi `dedupe_key` có giá trị (nhắc theo khung giờ, `PLAN_MISSING`) |

---

## 18. API và jobs

**REST (Hono)**

| Method | Path | Mục đích |
|---|---|---|
| GET | `/health` | Kiểm tra API còn chạy, không đụng tới database |
| GET | `/me` | Hồ sơ, có hợp đồng `active` hay không, tiến độ onboarding |
| PUT | `/me/profile` | Sửa hồ sơ, xác nhận đủ 18 tuổi |
| POST | `/onboarding/start` | Chọn playbook, tạo hợp đồng nháp |
| POST · PUT | `/onboarding/goal` | Chuẩn hóa mục tiêu; PUT để sửa và xác nhận |
| GET | `/onboarding/sources` | Trạng thái bước 3: kết nối, tài liệu, lộ trình, còn thiếu gì |
| POST | `/onboarding/connections/leetcode` · `/connections/leetcode/verify` | Cấp mã, xác minh qua `aboutMe` |
| POST · PUT | `/onboarding/connections/github` · `/connections/github/repo` | Nhận tài khoản từ OAuth; chọn repo learning-log |
| POST · DELETE | `/onboarding/materials` · `/materials/:id/outline` · `/materials/:id` | Cấp signed upload URL; trích dàn ý; xóa |
| POST | `/onboarding/roadmap` | Dựng (lại) lộ trình theo tuần |
| GET · POST | `/onboarding/placement` · POST `/onboarding/placement/submit` | Bài kiểm tra đầu vào |
| GET · PUT | `/onboarding/schedule` | Khung giờ và giờ không được đụng tới, kèm kết quả kiểm tra khả thi |
| POST | `/onboarding/schedule/estimate` | AI ước tính số giờ cần, mỗi bài kiểm tra đầu vào một lần (`ONB-12`) |
| PUT | `/onboarding/schedule/deadline` | Lùi hạn khi không đủ giờ |
| GET · PUT | `/onboarding/blocking` | Danh sách chặn, chế độ chặn, trạng thái extension |
| GET · POST | `/onboarding/sign` | Bản tóm tắt; ký |
| GET | `/contract` | Điều khoản, thay đổi đang chờ, ngày nghỉ, khóa, múi giờ |
| POST · DELETE | `/contract/changes/preview` · `/contract/changes` · `/contract/changes/:id` | Xem trước, sửa theo cooldown, hủy thay đổi nới đang chờ |
| PUT | `/contract/protected` | Giờ không được đụng tới |
| GET | `/me/state` | Bảng việc hôm nay cho web: nợ, quota, khung giờ, task |
| GET | `/me/reports` | Các báo cáo tuần |
| POST | `/me/devices` | Cấp mã thiết bị cho extension |
| POST | `/ext/sync` | Extension gửi phút giải trí, heartbeat, lần lạc đề; nhận bản chụp để tự tính trạng thái |
| GET | `/me/record` | Streak, nợ, nhật ký nợ, hồ sơ kỷ luật |
| GET | `/tasks/:id` | Trạng thái một task: phiên, lần nộp, quiz |
| POST | `/tasks/:id/start` · `/upload` · `/submit` · `/grade` · `/quiz` · `/appeal` | Phiên làm và nghiệm thu. `/upload` cấp signed URL cho ảnh; `/grade` chấm phần còn chờ; `/quiz` lấy câu đang mở hoặc trả lời |
| GET · POST | `/unlock/emergency` · POST `/unlock/emergency/confirm` | Mở khẩn cấp: xem, yêu cầu, xác nhận |
| POST | `/contract/lockdowns` | Phiên nhốt |
| POST · DELETE | `/contract/rest-days` · `/contract/rest-days/:id` · POST `/contract/sick-day` | Ngày nghỉ, ngày ốm |
| POST | `/contract/timezone` | Đổi múi giờ |
| GET · POST | `/contract/exit` · `/contract/terminate` | Số liệu cho màn last warning; kết thúc hợp đồng |
| POST | `/exit` | Trang `/exit` của web gọi sau khi gỡ extension, xác thực bằng token gỡ thay cho phiên đăng nhập (`EXIT-02`) |
| POST | `/account/delete` | Xóa tài khoản |

**Cron**

| Job | Tần suất | Việc |
|---|---|---|
| `refresh-pools` | Hằng ngày | Cache bài LeetCode, model/repo trending (dùng chung) |
| `remove-orphans` | Hằng ngày | Xóa file không còn dòng nào trỏ tới (`ACC-04`) |
| `rollover-day` | Mỗi 5 phút | State machine trên `day_plans`. Với user đã qua 00:00: quyết toán ngày cũ khi không còn bài hoặc khiếu nại đang chấm, hoặc đã quá 15 phút; rồi tạo snapshot ngày mới và gọi LLM khi đến `plan_after` (rải trong 30 phút) |
| `grade-sweep` | Mỗi 5 phút, lệch 2 phút | Chấm nốt bài và khiếu nại còn chờ, đóng quiz hết giờ, bỏ qua verifier không chạy được (`VER-08`) |
| `late-start` | Mỗi 5 phút, lệch 2 phút | Ghi vi phạm vào ca trễ, kể cả khi không mở trình duyệt (`JOB-05`) |
| `plan-guard` | Mỗi 5 phút | Khung giờ sắp bắt đầu mà ngày chưa có kế hoạch: sinh task mẫu |
| `apply-changes` | Mỗi giờ | Ghi vào DB các thay đổi đã đến hạn và chạy lại kiểm tra khả thi. Core đã tự tính hợp đồng có hiệu lực, nên job chạy trễ không ảnh hưởng luật |
| `heartbeat-watchdog` | Mỗi giờ | Ghi vi phạm cho khoảng mất heartbeat đang diễn ra (khoảng đã kết thúc được ghi lúc nhận heartbeat); mất ≥ 72 giờ thì gửi last warning |
| `weekly-report` | Mỗi giờ | Báo cáo tuần và dự báo, sau khi Chủ nhật được quyết toán |
| `send-emails` | Mỗi giờ | Gửi email đang chờ trong `notifications`; bỏ qua nếu chưa cấu hình email (`OUT-07`) |

Các job nằm chung một Worker. Mỗi biểu thức cron (5 phút, 5 phút lệch 2 phút, mỗi giờ, hằng ngày) là một trigger, và handler phân nhánh theo `event.cron`. Mỗi lần chạy xử lý một lô nhỏ để nằm trong giới hạn CPU và subrequest của gói free.

---

## 19. Báo cáo và dự báo

- Chi tiết ở `docs/rules-spec.md` §27 (`REP-*`).
- **Tốc độ:** số giờ đã làm mỗi ngày, tính trên 14 ngày gần nhất (đổi ở M14b, trước đây tính theo số task).
- **Tiến độ so với lộ trình:** chưa có trong báo cáo (decisions 27/12/2026).
- **Dự báo:** ngày dự kiến đạt = Chủ nhật của tuần đó + (số giờ còn lại / tốc độ). Đem so với deadline để biết sớm hay trễ bao nhiêu.
- **Gương thời gian:** phút trên site giải trí, quy ra số task theo thời lượng trung bình của playbook. Ví dụ: *9 giờ = 18 task*.
- **Hồ sơ kỷ luật:** hiển thị trên dashboard, user không xóa được.

---

## 20. Bảo mật và quyền riêng tư

- **Lịch sử duyệt web:** phân loại ngay trên máy khi có thể. Server chỉ nhận mục trong danh sách chặn mà user đã mở trong phiên.
- **Free tier LLM:** điều khoản Gemini API ghi rõ ở free tier, Google dùng nội dung gửi lên để cải thiện sản phẩm và có thể có người xem dữ liệu. Một số provider `:free` trên OpenRouter cũng có thể dùng prompt để train. Vì vậy:
  - Chỉ gửi nội dung task và bài nộp, không gửi dữ liệu sử dụng thiết bị.
  - Nói rõ điều này với user ngay trong onboarding.
- **Tài liệu và ảnh upload:** lưu trong Storage private, áp dụng RLS.
- **Đáp án quiz:** không bao giờ gửi xuống client.
- **Token gỡ extension:** dùng một lần, gắn với từng thiết bị.
- **Xóa tài khoản:** xóa toàn bộ dữ liệu và file.

---

## 21. Roadmap

### Phase 1: MVP, gồm web và Chrome extension (5 tuần build + 2 tuần tự dùng)

| Tuần | Hạng mục |
|---|---|
| 1 | **Nền móng:** monorepo, CI, schema Supabase, RLS, migrations, Auth. Schema playbook và 3 playbook. Rules engine trong `packages/core` kèm unit test (nợ, quyết toán, phá sản, enforcement, cooldown) |
| 2 | **Onboarding:** đủ 8 bước, chuẩn hóa mục tiêu, upload tài liệu, bài kiểm tra đầu vào, kiểm tra khả thi, preset chặn, ký hợp đồng. Kết nối và xác minh LeetCode, GitHub |
| 3 | **Task engine và nghiệm thu:** batch đêm theo múi giờ, candidate pool, chuỗi dự phòng, task mẫu. Verifier: `leetcode_ac`, `github_commit`, `quiz`, `ai_text` (phát hiện dán), `ai_image` (mã phiên). Dashboard task |
| 4 | **Extension:** đăng nhập, state machine, rule DNR, trang chặn, chế độ danh sách trắng, ngân sách giải trí, theo dõi và phân loại tab, heartbeat, thông báo, uninstall URL, kiểm tra incognito |
| 5 | **Luật và báo cáo:** quyết toán, nợ, phá sản, mở khẩn cấp, phiên nhốt, ngày nghỉ, cooldown 72 giờ, khiếu nại, báo cáo tuần, dự báo, gương thời gian, hồ sơ kỷ luật, exit flow, email |
| 6–7 | **Tự dùng và phát hành:** tự chạy một hợp đồng thật trong 14 ngày. Chỉnh prompt, rubric, các ngưỡng. Viết privacy policy, nộp Chrome Web Store |

**Tiêu chí hoàn thành MVP**

- Mọi task đều có ít nhất một cách nghiệm thu tự động. Không có task chỉ dựa vào tự khai báo.
- Toàn bộ luật ở mục 9 chạy end-to-end và có test.
- Không có ngày nào thiếu task, kể cả khi mọi LLM đều lỗi.
- Exit flow gửi đúng một last warning trên cả ba kênh.
- Tự dùng 14 ngày liên tục mà không phải sửa dữ liệu bằng tay.

### Phase 2: Android và mở rộng role

- App Android bằng Expo và `expo-app-blocker` (dùng UsageStatsManager và overlay; cần development build, không chạy được trong Expo Go). Heartbeat Android và email last warning.
- Màn chặn trở thành bài tập: hiện flashcard thay vì cho mở app.
- Ôn lại bắt buộc cho mọi track (sau 3, 7 và 21 ngày; quên thì task mở lại thành nợ).
- Tự tăng tải: hoàn thành trên 90% trong 2 tuần liền thì tăng quota và độ khó.
- Thêm `ai_audio` và vấn đáp bằng giọng nói.
- Playbook mới: IELTS, designer, upskill-data, reader. Thêm verifier Codeforces.

### Phase 3

- iOS bằng `react-native-device-activity` (cần Apple Developer Program 99 USD/năm và entitlement Family Controls).
- Learning log và portfolio công khai.
- Phòng chung (squad).
- Chặn ở cấp hệ điều hành trên desktop (app riêng, ví dụ Tauri) để bịt lỗ hổng trình duyệt khác.
- Mô hình kiếm tiền.

---

## 22. Đo lường

| Chỉ số | Định nghĩa |
|---|---|
| **North star** | Tỷ lệ khung giờ đã cam kết có output được nghiệm thu |
| Retention của hợp đồng | Tỷ lệ hợp đồng còn `active` ở ngày 7 và ngày 30 |
| Xu hướng nợ | Nợ trung bình mỗi user theo tuần |
| Tỷ lệ phá sản | Số lần phá sản trên 100 hợp đồng mỗi tháng |
| Mở khẩn cấp | Số lần trung bình mỗi tuần (kỳ vọng giảm dần) |
| Thời gian mất | Phút trên site giải trí mỗi ngày, so với tuần đầu |
| Tỷ lệ bỏ | Hợp đồng `terminated` hoặc `abandoned`, chia theo kênh |
| Độ chính xác dự báo | Sai số giữa ngày dự báo và ngày đạt mục tiêu thực tế |
| Tỷ lệ khiếu nại thắng | Đo chất lượng chấm của AI |

---

## 23. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| API LeetCode không chính thức bị hỏng | Tự chuyển sang quiz kèm `ai_text`; theo dõi lỗi qua log của Workers |
| Hết quota LLM free | Batch đêm, cache pool dùng chung, chuỗi dự phòng, task mẫu |
| AI chấm sai | Rubric rõ ràng, có khiếu nại, đo tỷ lệ khiếu nại thắng |
| AI bịa nội dung | Chỉ chọn từ candidate pool; kiểm tra ID; không để LLM tự viết URL |
| Vòng xoáy nợ dẫn tới bỏ app | Cơ chế phá sản; kiểm tra khả thi khi ký |
| Lách bằng trình duyệt khác, điện thoại, tắt extension | Heartbeat và vi phạm; Phase 2 (Android) và Phase 3 (chặn cấp hệ điều hành); nói thẳng giới hạn |
| Chrome Web Store từ chối vì xin quyền rộng | Chỉ xin quyền tối thiểu, giải trình rõ, có privacy policy |
| Dữ liệu nhạy cảm đi qua LLM free | Không gửi dữ liệu sử dụng thiết bị; minh bạch trong onboarding |
| Kiệt sức | Kiểm tra khả thi, ngày nghỉ xin trước, ngày ốm |

---

## 24. Câu hỏi mở

**Đã chốt:** tên app Uncooked, persona Chef; tuổi 18+; playbook non-dev cho MVP là `student-exam`; các luật ở mục 9.

**Còn mở:**

1. **Nhãn hiệu và domain** cho "Uncooked": cần tra trước khi công khai.
2. **Mô hình kiếm tiền.**
3. **Thời gian giữ dữ liệu** sau khi user thoát.
4. **Các ngưỡng mặc định** (quota, phá sản, ngân sách giải trí): chốt lại sau 2 tuần tự dùng.

---

## 25. Nguồn

- Castelo, Kushlev, Ward, Esterman, Reiner (2025). *Blocking mobile internet on smartphones improves sustained attention, mental health, and subjective well-being.* PNAS Nexus — https://academic.oup.com/pnasnexus/article/4/2/pgaf017/8016017
- Allcott, Gentzkow, Song (2022). *Digital Addiction.* American Economic Review — https://www.aeaweb.org/doi/10.1257/aer.20210867 · Policy brief: https://www.brookings.edu/digital
- Gemini API rate limits — https://ai.google.dev/gemini-api/docs/rate-limits
- Gemini API Additional Terms of Service — https://ai.google.dev/gemini-api/terms_preview
- OpenRouter free model limits — https://www.requesty.ai/blog/openrouter-free-models
- Supabase project pausing — https://supabase.com/docs/guides/platform/pausing-projects
- expo-app-blocker — https://www.jsdelivr.com/package/npm/expo-app-blocker
- react-native-device-activity — https://github.com/kingstinct/react-native-device-activity
- LeetCode-Query — https://github.com/JacobLinCool/LeetCode-Query
- Đối thủ: Daybound https://apps.apple.com/app/id6751446752 · LOCKR https://apps.apple.com/app/id6758957331 · Zensi https://apps.apple.com/us/app/id6756569023 · AppTimeOut https://apps.apple.com/app/id6755306490 · stoa https://chromewebstore.google.com/detail/cmgmpaefonjiepihkejicholiblflgna
