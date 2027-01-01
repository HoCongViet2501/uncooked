import { APP_NAME, PERSONA_NAME } from "@repo/config";
import { EntryFrame } from "../components/frames";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { useI18n } from "../i18n/I18nProvider";
import { Legal } from "./Legal";

/** Plan §7 step 1: state plainly that the app is strict; 18+ only. */
export function GatePage({ signedIn }: { signedIn: boolean }) {
  const { t } = useI18n();
  return (
    <EntryFrame tagline>
      <Card className="flex flex-col gap-4">
        <h1 className="title-page">{t("gate.title", { app: APP_NAME })}</h1>
        <p className="leading-relaxed text-base">{t("gate.body", { chef: PERSONA_NAME })}</p>
        <p className="text-sm text-muted">{t("gate.age")}</p>
        <Button asChild size="lg">
          <a href={signedIn ? "/app" : "/login"}>{signedIn ? t("gate.signedIn") : t("gate.cta")}</a>
        </Button>
      </Card>
      <Legal account={signedIn} />
    </EntryFrame>
  );
}
