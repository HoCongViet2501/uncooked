import { APP_NAME, type Locale } from "@repo/config";

/** What the user types to delete the account (ACC-01). */
const PHRASES: Record<Locale, string> = { vi: "xóa tài khoản", en: "delete account" };
export const deletePhrase = (locale: Locale): string => PHRASES[locale];

export type Policy = {
  title: string;
  /** The day the text last changed, YYYY-MM-DD. */
  date: string;
  intro: string;
  sections: { title: string; items: string[] }[];
};
const DATE = "2026-12-27";

/**
 * ACC-05. Exact and plain, not in the voice of the persona. Whoever changes what is stored, sent or
 * shared changes this text and its date in the same commit.
 */
const POLICIES: Record<Locale, Policy> = {
  vi: {
    title: "Quyền riêng tư",
    date: DATE,
    intro: `Trang này nói ${APP_NAME} (web và extension) lưu gì, gửi gì cho ai và cách xóa. App chỉ dành cho người từ 18 tuổi.`,
    sections: [
      {
        title: "Lưu trên server",
        items: [
          "Tài khoản: địa chỉ email, múi giờ, ngôn ngữ, xác nhận đủ 18 tuổi. Đăng nhập bằng GitHub hoặc Google thì có thêm tên, ảnh đại diện và mã tài khoản mà họ gửi sang.",
          "Hợp đồng: mục tiêu, khung giờ làm, giờ không được đụng tới, danh sách site chặn và site cho phép.",
          "Việc đã làm: task, bài nộp (chữ và ảnh), câu trả lời quiz, kết quả chấm, thời gian làm, nợ, vi phạm, hồ sơ kỷ luật, báo cáo tuần.",
          "Nguồn học: username LeetCode và GitHub đã khai, file PDF đã tải lên và dàn ý của nó.",
        ],
      },
      {
        title: "Extension thấy gì và gửi gì",
        items: [
          "Để chặn đúng site, extension đọc địa chỉ của các tab đang mở. Việc đó diễn ra ngay trên máy. Địa chỉ đầy đủ, tiêu đề và nội dung trang không được gửi đi.",
          "Gửi về server: tên miền trong danh sách chặn được mở trong lúc đang làm task và thời điểm mở; tổng số phút mỗi ngày trên các site trong danh sách chặn; lúc extension còn chạy; extension có được phép chạy trong cửa sổ ẩn danh hay không.",
          "Lưu trên máy: danh sách chặn, lịch hôm nay, số phút đã dùng và mã kết nối. Gỡ extension thì Chrome xóa hết.",
          "Việc dùng dữ liệu nhận từ các API của Chrome tuân theo Chrome Web Store User Data Policy, kể cả các yêu cầu Limited Use.",
        ],
      },
      {
        title: "Ai nhận dữ liệu",
        items: [
          "Supabase: database, đăng nhập và file. Cloudflare: chạy server. Như mọi dịch vụ web, họ thấy địa chỉ IP của các yêu cầu.",
          "Google Gemini và các model qua OpenRouter: mục tiêu, nội dung tài liệu, task và bài nộp, để soạn việc và chấm bài. App dùng gói miễn phí của họ: nội dung gửi lên có thể được dùng để cải thiện sản phẩm và có thể có người đọc. Đừng nộp thứ gì bí mật.",
          "LeetCode và GitHub: username đã khai, để đọc hồ sơ và commit công khai.",
          "Resend: địa chỉ email và nội dung thư, khi app gửi thư cảnh báo cuối.",
          "Dữ liệu dùng thiết bị (site đã mở, số phút) không được gửi cho AI hay cho bất kỳ ai trong số trên, ngoài Supabase và Cloudflare.",
        ],
      },
      {
        title: "Không làm",
        items: [
          "Không bán dữ liệu, không quảng cáo, không gắn công cụ theo dõi.",
          "Không gửi email quảng cáo. Chỉ có thư đăng nhập và tối đa một thư cảnh báo cuối cho mỗi hợp đồng.",
        ],
      },
      {
        title: "Giữ bao lâu và cách xóa",
        items: [
          "Dữ liệu được giữ tới khi tài khoản bị xóa. Ảnh tải lên mà không nộp thì bị xóa trong khoảng hai ngày.",
          "Xóa tài khoản làm được bất cứ lúc nào ở trang Tài khoản, kể cả khi đang nợ hay đang bị khóa. Mọi dữ liệu trong database bị xóa ngay, file sót lại bị xóa trong khoảng hai ngày.",
          "Nội dung đã gửi cho AI và nhật ký kỹ thuật của các dịch vụ trên thì theo thời hạn của họ.",
        ],
      },
    ],
  },
  en: {
    title: "Privacy",
    date: DATE,
    intro: `What ${APP_NAME} (the web app and the extension) stores, what it sends to whom, and how to delete it. The app is only for people aged 18 and over.`,
    sections: [
      {
        title: "Stored on the server",
        items: [
          "Account: email address, time zone, language, the confirmation of being 18 or older. Signing in with GitHub or Google adds the name, picture and account id that they send.",
          "Contract: the goal, working hours, hours that must stay free, the blocklist and the allowlist.",
          "Work: tasks, submissions (text and photos), quiz answers, grades, working times, debts, violations, the discipline record, weekly reports.",
          "Sources: the LeetCode and GitHub usernames that were given, uploaded PDF files and their outline.",
        ],
      },
      {
        title: "What the extension sees and sends",
        items: [
          "To block the right sites, the extension reads the addresses of open tabs. That happens on the device. Full addresses, titles and page content are not sent anywhere.",
          "Sent to the server: domain names from the blocklist that are opened while a task is in progress, and when; the total minutes per day on sites of the blocklist; when the extension was last running; whether it may run in incognito windows.",
          "Kept on the device: the blocklist, the schedule of the day, the minutes used and a connection key. Chrome deletes them when the extension is removed.",
          "The use of information received from Chrome APIs adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements.",
        ],
      },
      {
        title: "Who receives data",
        items: [
          "Supabase: database, sign-in and files. Cloudflare: runs the server. Like every web service, they see the IP address of requests.",
          "Google Gemini and models through OpenRouter: the goal, the content of study material, tasks and submissions, to write tasks and grade work. The app uses their free plans: what is sent may be used to improve their products and may be read by people. Do not hand in anything secret.",
          "LeetCode and GitHub: the usernames that were given, to read public profiles and commits.",
          "Resend: the email address and the text of the mail, when the app sends a last warning.",
          "Data about the use of the device (sites opened, minutes) goes to no AI and to nobody above except Supabase and Cloudflare.",
        ],
      },
      {
        title: "What does not happen",
        items: [
          "No data is sold. There are no ads and no tracking tools.",
          "No marketing mail. There are only sign-in mails and at most one last warning per contract.",
        ],
      },
      {
        title: "How long it is kept, and how to delete it",
        items: [
          "Data is kept until the account is deleted. Photos that were uploaded but not handed in are deleted within about two days.",
          "The account can be deleted at any time on the Account page, also with debts or in a lockdown. Everything in the database is deleted at once, files that are left over within about two days.",
          "What was sent to an AI, and the technical logs of the services above, follow the retention of those services.",
        ],
      },
    ],
  },
};
export const privacyPolicy = (locale: Locale): Policy => POLICIES[locale];
