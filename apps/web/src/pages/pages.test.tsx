import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n/I18nProvider";
import { ErrorScreen } from "./ErrorScreen";
import { GatePage } from "./GatePage";
import { LoginForm } from "./LoginForm";
import { SetupForm } from "./SetupForm";

const render = (node: React.ReactNode, locale: "vi" | "en" = "vi") =>
  renderToString(<I18nProvider initialLocale={locale}>{node}</I18nProvider>);
const noop = async () => {};

describe("pages", () => {
  it("the gate states the rules in the user's language, with the app and persona names", () => {
    const vi = render(<GatePage signedIn={false} />);
    expect(vi).toContain("Uncooked. Không phải app động viên.");
    expect(vi).toContain("Chef giao việc");
    expect(render(<GatePage signedIn={false} />, "en")).toContain("Not a motivation app.");
  });

  it("the login form shows only the configured OAuth providers", () => {
    const none = render(<LoginForm providers={[]} onSendLink={noop} onOAuth={noop} />);
    expect(none).toContain("Gửi link đăng nhập");
    expect(none).not.toContain("GitHub");
    const both = render(
      <LoginForm providers={["github", "google"]} onSendLink={noop} onOAuth={noop} />,
    );
    expect(both).toContain("Tiếp tục với GitHub");
    expect(both).toContain("Tiếp tục với Google");
  });

  it("the setup form asks for 18+ and preselects the given time zone", () => {
    const html = render(
      <SetupForm
        initialTimezone="Asia/Ho_Chi_Minh"
        zones={["Asia/Ho_Chi_Minh", "UTC"]}
        onSave={noop}
        error={null}
      />,
    );
    expect(html).toContain("Tôi đủ 18 tuổi.");
    expect(html).toMatch(/<option value="Asia\/Ho_Chi_Minh" selected="">/);
  });

  it("the setup form shows the server error in the user's language", () => {
    const html = render(
      <SetupForm initialTimezone="UTC" zones={["UTC"]} onSave={noop} error="AGE_NOT_CONFIRMED" />,
      "en",
    );
    expect(html).toContain("You must confirm you are 18 or older.");
  });

  it("an unknown setup failure shows the generic error, not a time zone error", () => {
    const html = render(
      <SetupForm initialTimezone="UTC" zones={["UTC"]} onSave={noop} error="UNKNOWN" />,
      "en",
    );
    expect(html).toContain("Something went wrong. Try again.");
    expect(html).not.toContain("time zone is not valid");
  });

  it("the error screen offers a retry and a sign-out", () => {
    const html = render(<ErrorScreen onRetry={noop} onSignOut={noop} />, "en");
    expect(html).toContain("Try again");
    expect(html).toContain("Sign out");
  });
});
