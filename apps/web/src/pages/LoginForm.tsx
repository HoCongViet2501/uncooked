import { type FormEvent, useState } from "react";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import type { OAuthProvider } from "../env";
import { useI18n } from "../i18n/I18nProvider";
import { Legal } from "./Legal";

type Props = {
  providers: OAuthProvider[];
  onSendLink: (email: string) => Promise<void>;
  onOAuth: (provider: OAuthProvider) => Promise<void>;
};

export function LoginForm({ providers, onSendLink, onOAuth }: Props) {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFailed(false);
    try {
      await onSendLink(email.trim());
      setSentTo(email.trim());
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-6">
      <Card className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold">{t("login.title")}</h1>
        {sentTo !== null ? (
          <p role="status">{t("login.linkSent", { email: sentTo })}</p>
        ) : (
          <form className="flex flex-col gap-3" onSubmit={(e) => void submit(e)}>
            <Label htmlFor="email">{t("login.emailLabel")}</Label>
            <Input
              id="email"
              type="email"
              required
              autoComplete="email"
              placeholder={t("login.emailPlaceholder")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Button type="submit" disabled={busy}>
              {t("login.sendLink")}
            </Button>
            {failed && (
              <p role="alert" className="text-sm text-red-700">
                {t("login.error")}
              </p>
            )}
          </form>
        )}
        {providers.length > 0 && (
          <div className="flex flex-col gap-2">
            <p className="text-center text-xs text-neutral-500">{t("login.or")}</p>
            {providers.map((p) => (
              <Button key={p} variant="outline" onClick={() => void onOAuth(p)}>
                {t(p === "github" ? "login.github" : "login.google")}
              </Button>
            ))}
          </div>
        )}
      </Card>
      <Legal />
    </main>
  );
}
