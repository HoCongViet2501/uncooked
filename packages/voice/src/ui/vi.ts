// Vietnamese UI strings. {app} and {chef} come from APP_NAME and PERSONA_NAME (@repo/config).
// Persona lines follow plan §14: short, factual, no praise, no emoji.
export const vi = {
  "common.loading": "Đang tải…",
  "common.error": "Có lỗi. Thử lại.",
  "common.retry": "Thử lại",
  "locale.vi": "Tiếng Việt",
  "locale.en": "English",
  "nav.language": "Ngôn ngữ",
  "nav.signOut": "Đăng xuất",

  "gate.title": "{app}. Không phải app động viên.",
  "gate.body":
    "Bạn ký hợp đồng: mục tiêu, khung giờ, danh sách chặn. Trong khung giờ, site giải trí bị khóa. {chef} giao việc và chỉ tính là xong khi có bằng chứng. Việc không xong thành nợ. Còn nợ thì giải trí khóa cả ngày.",
  "gate.age": "Chỉ dành cho người từ 18 tuổi.",
  "gate.cta": "Vào bếp",
  "gate.signedIn": "Tiếp tục",

  "login.title": "Đăng nhập",
  "login.emailLabel": "Email",
  "login.emailPlaceholder": "ban@vidu.com",
  "login.sendLink": "Gửi link đăng nhập",
  "login.linkSent": "Đã gửi link tới {email}. Mở link trên chính trình duyệt này.",
  "login.or": "hoặc",
  "login.github": "Tiếp tục với GitHub",
  "login.google": "Tiếp tục với Google",
  "login.error": "Không gửi được link. Kiểm tra email hoặc thử lại sau vài phút.",

  "setup.title": "Cổng vào",
  "setup.ageLabel": "Tôi đủ 18 tuổi.",
  "setup.ageHint": "Xác nhận này không rút lại được.",
  "setup.timezoneLabel": "Múi giờ",
  "setup.timezoneHint":
    "Quyết toán lúc 00:00 theo múi giờ này. Sau khi ký hợp đồng, đổi múi giờ phải chờ hết ngày.",
  "setup.save": "Lưu",
  "setup.error.AGE_NOT_CONFIRMED": "Phải xác nhận đủ 18 tuổi.",
  "setup.error.INVALID_TIMEZONE": "Múi giờ không hợp lệ.",
  "setup.error.TZ_CHANGE_REQUIRES_REQUEST": "Đang có hợp đồng. Đổi múi giờ trong phần hợp đồng.",

  "app.home.title": "Hôm nay",
  "app.home.noContract": "Chưa có hợp đồng. Chưa có order nào.",

  "onboarding.pick.title": "Chọn hướng",
  "onboarding.pick.hint":
    "Mỗi hướng có cách giao việc và nghiệm thu riêng. Đổi hướng thì làm lại onboarding.",
  "onboarding.pick.current": "Đang chọn",
  "onboarding.goal.title": "Mục tiêu",
  "onboarding.goal.label": "Bạn muốn đạt gì, trước khi nào?",
  "onboarding.goal.examples": "Ví dụ:",
  "onboarding.goal.submit": "Chuẩn hóa",
  "onboarding.goal.aiNotice":
    "Mục tiêu được gửi tới AI ở gói free tier (Google Gemini hoặc OpenRouter). Nhà cung cấp có thể dùng hoặc cho người xem nội dung này. Không ghi thông tin cá nhân nhạy cảm.",
  "onboarding.goal.back": "Đổi hướng",
  "onboarding.goal.questions": "{chef} cần thêm thông tin:",
  "onboarding.goal.accepted": "Mục tiêu đã chốt:",
  "onboarding.goal.deadline": "Hạn: {date}",
  "onboarding.goal.next": "Bước tiếp theo (nguồn và lộ trình) đang được làm.",
  "onboarding.goal.error.DEADLINE_TOO_SOON": "Hạn phải cách hôm nay ít nhất {days} ngày.",
  "onboarding.goal.error.DEADLINE_TOO_FAR": "Hạn không được xa hơn {days} ngày tính từ hôm nay.",
  "onboarding.goal.error.INVALID_DEADLINE": "Hạn không phải một ngày hợp lệ. Viết rõ ngày.",
  "onboarding.goal.error.CLARIFY_LIMIT": "Đã hỏi lại {rounds} lần. Viết lại mục tiêu cho rõ hơn.",
  "onboarding.goal.error.AI_UNAVAILABLE": "AI đang quá tải. Vài phút nữa thử lại.",
  "onboarding.goal.error.UNKNOWN": "Có lỗi. Thử lại.",
} as const;

export type UiKey = keyof typeof vi;
