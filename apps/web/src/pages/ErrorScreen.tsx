import { Button } from "../components/ui/button";
import { Alert } from "../components/ui/notice";
import { useI18n } from "../i18n/I18nProvider";
import { Legal } from "./Legal";

/** Shown when the profile cannot be loaded; always leaves a way out. */
export function ErrorScreen({
  onRetry,
  onSignOut,
}: {
  onRetry: () => Promise<void>;
  onSignOut: () => Promise<void>;
}) {
  const { t } = useI18n();
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-4 p-4 sm:p-6">
      <Alert>{t("common.error")}</Alert>
      <div className="flex gap-2">
        <Button onClick={() => void onRetry()}>{t("common.retry")}</Button>
        <Button variant="outline" onClick={() => void onSignOut()}>
          {t("nav.signOut")}
        </Button>
      </div>
      <Legal account />
    </main>
  );
}
