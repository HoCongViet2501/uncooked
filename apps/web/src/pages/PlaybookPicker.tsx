import type { Playbook } from "@repo/playbooks";
import { OnboardingFrame } from "../components/frames";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { useI18n } from "../i18n/I18nProvider";
import { Legal } from "./Legal";

type Props = {
  playbooks: readonly Playbook[];
  current: string | null;
  onPick: (slug: string) => Promise<void>;
};

/** Plan §7 step 2, first half: which track (playbook) the contract follows. */
export function PlaybookPicker({ playbooks, current, onPick }: Props) {
  const { t, locale } = useI18n();
  return (
    <OnboardingFrame step={1} title={t("onboarding.pick.title")} hint={t("onboarding.pick.hint")}>
      {playbooks.map((p) => (
        <Card key={p.slug} className="flex items-center justify-between gap-4">
          <div>
            <h2 className="title-section">{p.name[locale]}</h2>
            <p className="text-sm text-muted">{p.goalTemplates[0]?.example[locale]}</p>
          </div>
          <Button
            variant={current === p.slug ? "default" : "outline"}
            onClick={() => void onPick(p.slug)}
          >
            {current === p.slug ? t("onboarding.pick.current") : p.name[locale]}
          </Button>
        </Card>
      ))}
      <a
        className="self-start text-muted text-sm underline underline-offset-4 hover:text-ink"
        href="/app/record"
      >
        {t("nav.record")}
      </a>
      <Legal account />
    </OnboardingFrame>
  );
}
