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
} as const;

export type UiKey = keyof typeof vi;
