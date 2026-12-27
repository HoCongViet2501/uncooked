import { Button } from "../components/ui/button";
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
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-4 p-6">
      <p role="alert" className="text-red-700">
        {t("common.error")}
      </p>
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
