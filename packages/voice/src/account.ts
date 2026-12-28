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
          "Tài khoản: địa chỉ email, múi giờ, ngôn ngữ, xác nhận đủ 18 tuổi, số lần gọi AI trong ngày. Đăng nhập bằng GitHub hoặc Google thì có thêm tên, username, ảnh đại diện và mã tài khoản mà họ gửi sang. Mỗi phiên đăng nhập có kèm địa chỉ IP và loại trình duyệt.",
          "Hợp đồng: mục tiêu, khung giờ làm, giờ không được đụng tới, danh sách site chặn và site cho phép, các lần sửa, ngày nghỉ, ngày ốm, lần đổi múi giờ, lần tự khóa và mở khẩn cấp.",
          "Việc đã làm: bài kiểm tra đầu vào và trình độ, task, bài nộp (chữ và ảnh), nội dung các commit dùng làm bằng chứng, câu trả lời quiz, kết quả chấm, khiếu nại, thời gian làm, nợ, vi phạm, hồ sơ kỷ luật, báo cáo tuần.",
          "Nguồn học: username LeetCode và GitHub, repo dùng để nộp bài, file PDF đã tải lên và dàn ý của nó, lộ trình.",
        ],
      },
      {
        title: "Extension thấy gì và gửi gì",
        items: [
          "Để chặn đúng site, extension đọc địa chỉ của các tab đang mở. Việc đó diễn ra ngay trên máy. Địa chỉ đầy đủ, tiêu đề và nội dung trang không được gửi đi.",
          "Gửi về server: tên miền trong danh sách chặn được mở trong lúc đang làm task và thời điểm mở; tổng số phút mỗi ngày trên các site trong danh sách chặn; lúc extension còn chạy; extension có được phép chạy trong cửa sổ ẩn danh hay không.",
          "Extension lưu trên máy: danh sách chặn và cho phép, khung giờ, khóa, trạng thái các task và tên task kế tiếp, số nợ, số phút đã dùng, các tên miền đã báo và mã kết nối. Gỡ extension thì Chrome xóa hết và mở một trang của app; trang đó báo cho server biết, và hợp đồng có thể kết thúc.",
          "Web lưu trong trình duyệt: phiên đăng nhập, ngôn ngữ, bản nháp bài làm và lựa chọn múi giờ. Đăng xuất thì xóa phiên đăng nhập và bản nháp.",
          "Việc dùng dữ liệu nhận từ các API của Chrome tuân theo Chrome Web Store User Data Policy, kể cả các yêu cầu Limited Use.",
        ],
      },
      {
        title: "Ai nhận dữ liệu",
        items: [
          "Supabase: database, đăng nhập và file. Cloudflare: chạy server. Như mọi dịch vụ web, họ thấy địa chỉ IP của các yêu cầu.",
          "Google Gemini và các model qua OpenRouter: mục tiêu, trình độ và điểm yếu, nội dung tài liệu, task, bài nộp, nội dung commit, kết quả các task trong bảy ngày gần nhất và số nợ, để soạn việc và chấm bài. App dùng gói miễn phí của họ: nội dung gửi lên có thể được dùng để cải thiện sản phẩm và có thể có người đọc. Đừng nộp thứ gì bí mật.",
          "LeetCode: username, để đọc hồ sơ công khai, thống kê bài đã giải và các bài vừa giải. GitHub: username, tên repo và khoảng thời gian, để đọc commit công khai.",
          "Resend: địa chỉ email và nội dung thư, khi app gửi thư cảnh báo cuối. Thư có số ngày, số phút làm việc, số task đạt, số nợ và streak.",
          "Các site đã mở và số phút trên đó không được gửi cho AI hay cho bất kỳ ai trong số trên, ngoài Supabase và Cloudflare.",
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
          "Xóa tài khoản làm được bất cứ lúc nào ở trang Tài khoản, kể cả khi đang nợ hay đang bị khóa. Mọi thứ app lưu trong database bị xóa ngay, file sót lại bị xóa trong khoảng hai ngày.",
          "Nội dung đã gửi cho AI, email đã gửi, nhật ký kỹ thuật và nhật ký đăng nhập của các dịch vụ trên (có thể có địa chỉ email) thì theo thời hạn của họ.",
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
          "Account: email address, time zone, language, the confirmation of being 18 or older, the number of AI calls on the current day. Signing in with GitHub or Google adds the name, username, picture and account id that they send. Each sign-in session comes with the IP address and the kind of browser.",
          "Contract: the goal, working hours, hours that must stay free, the blocklist and the allowlist, changes to them, rest days, sick days, changes of the time zone, lockdowns and emergency unlocks.",
          "Work: the placement test and the level, tasks, submissions (text and photos), the content of commits used as proof, quiz answers, grades, appeals, working times, debts, violations, the discipline record, weekly reports.",
          "Sources: the LeetCode and GitHub usernames, the repository used to hand in work, uploaded PDF files and their outline, the roadmap.",
        ],
      },
      {
        title: "What the extension sees and sends",
        items: [
          "To block the right sites, the extension reads the addresses of open tabs. That happens on the device. Full addresses, titles and page content are not sent anywhere.",
          "Sent to the server: domain names from the blocklist that are opened while a task is in progress, and when; the total minutes per day on sites of the blocklist; when the extension was last running; whether it may run in incognito windows.",
          "Kept on the device by the extension: the blocklist and the allowlist, working hours, locks, the state of tasks and the name of the next one, the number of debts, the minutes used, the domain names that were reported and a connection key. When the extension is removed, Chrome deletes them and opens a page of the app; that page tells the server, and the contract may end.",
          "Kept in the browser by the web app: the sign-in session, the language, drafts of work and the choice of time zone. Signing out deletes the session and the drafts.",
          "The use of information received from Chrome APIs adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements.",
        ],
      },
      {
        title: "Who receives data",
        items: [
          "Supabase: database, sign-in and files. Cloudflare: runs the server. Like every web service, they see the IP address of requests.",
          "Google Gemini and models through OpenRouter: the goal, the level and weak areas, the content of study material, tasks, submissions, the content of commits, the results of tasks of the last seven days and the number of debts, to write tasks and grade work. The app uses their free plans: what is sent may be used to improve their products and may be read by people. Do not hand in anything secret.",
          "LeetCode: the username, to read the public profile, statistics of solved problems and recently solved problems. GitHub: the username, the name of the repository and a time range, to read public commits.",
          "Resend: the email address and the text of the mail, when the app sends a last warning. The mail has the number of days, working minutes, passed tasks and debts, and the streak.",
          "Which sites were opened, and the minutes on them, go to no AI and to nobody above except Supabase and Cloudflare.",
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
          "The account can be deleted at any time on the Account page, also with debts or in a lockdown. Everything that the app keeps in the database is deleted at once, files that are left over within about two days.",
          "What was sent to an AI, mails that were sent, and the technical and sign-in logs of the services above (which may contain the email address) follow the retention of those services.",
        ],
      },
    ],
  },
};
export const privacyPolicy = (locale: Locale): Policy => POLICIES[locale];
