import type { Playbook } from "@repo/playbooks";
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
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 p-6">
      <h1 className="text-xl font-semibold">{t("onboarding.pick.title")}</h1>
      <p className="text-sm text-neutral-600">{t("onboarding.pick.hint")}</p>
      {playbooks.map((p) => (
        <Card key={p.slug} className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-medium">{p.name[locale]}</h2>
            <p className="text-sm text-neutral-600">{p.goalTemplates[0]?.example[locale]}</p>
          </div>
          <Button
            variant={current === p.slug ? "default" : "outline"}
            onClick={() => void onPick(p.slug)}
          >
            {current === p.slug ? t("onboarding.pick.current") : p.name[locale]}
          </Button>
        </Card>
      ))}
      <a className="self-start text-neutral-600 text-sm underline" href="/app/record">
        {t("nav.record")}
      </a>
      <Legal account />
    </main>
  );
}
