import { BLOCK_PRESETS, type BlockPreset } from "@repo/config";
import type { UiKey } from "@repo/voice";
import { useState } from "react";
import { OnboardingFrame } from "../components/frames";
import { Button, buttonVariants } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Textarea } from "../components/ui/input";
import { Choice, Label } from "../components/ui/label";
import { Alert } from "../components/ui/notice";
import { useI18n } from "../i18n/I18nProvider";
import type { BlockingInput, BlockingView } from "../lib/api";
import {
  type BlockingForm,
  blockingInput,
  blockingProblem,
  isBlockingChanged,
  loadBlocking,
  syncBlocking,
} from "./blockingView";
import { useAction } from "./useAction";

type Props = {
  view: BlockingView;
  /** The extension in the store; without it the guide explains the unpacked build. */
  extensionUrl: string | undefined;
  /** Handlers throw ApiError; the page explains it. */
  onSave: (input: BlockingInput) => Promise<void>;
  onCheck: () => Promise<void>;
};

const PRESETS = Object.keys(BLOCK_PRESETS) as BlockPreset[];
const ERRORS = [
  "BLACKLIST_REQUIRED",
  "WHITELIST_REQUIRED",
  "DOMAIN_CONFLICT",
  "INVALID_DOMAIN",
  "APP_DOMAIN",
  "INVALID_BODY",
  "DRAFT_CHANGED",
] as const;
const errorKey = (code: string): UiKey =>
  `onboarding.blocking.error.${ERRORS.find((e) => e === code) ?? "UNKNOWN"}`;

/** Plan §7 step 7: what is blocked, and the extension that blocks it (ONB-14 to ONB-16). */
export function BlockingPage({ view, extensionUrl, onSave, onCheck }: Props) {
  const { t } = useI18n();
  const { busy, error, run } = useAction();
  const [form, setForm] = useState(() => loadBlocking(view));
  const synced = syncBlocking(form, view);
  if (synced !== form) setForm(synced);
  const set = (patch: Partial<BlockingForm>) => setForm({ ...synced, ...patch });
  const problem = blockingProblem(synced);
  const changed = isBlockingChanged(synced);

  return (
    <OnboardingFrame
      step={6}
      title={t("onboarding.blocking.title")}
      hint={t("onboarding.blocking.hint")}
      back={{ href: "/onboarding/schedule", label: t("onboarding.blocking.back") }}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => onSave(blockingInput(synced)));
        }}
      >
        <Card className="flex flex-col gap-3">
          <h2 className="title-section">{t("onboarding.blocking.blacklist")}</h2>
          {PRESETS.map((preset) => (
            <Choice key={preset}>
              <input
                type="checkbox"
                checked={synced.presets.includes(preset)}
                onChange={(e) =>
                  set({
                    presets: e.target.checked
                      ? [...synced.presets, preset]
                      : synced.presets.filter((p) => p !== preset),
                  })
                }
              />
              <span>
                <span className="font-medium">{t(`onboarding.blocking.preset.${preset}`)}</span>
                <span className="block text-muted text-xs">{BLOCK_PRESETS[preset].join(", ")}</span>
              </span>
            </Choice>
          ))}
          <Label htmlFor="custom">{t("onboarding.blocking.custom")}</Label>
          <Textarea
            id="custom"
            value={synced.custom}
            onChange={(e) => set({ custom: e.target.value })}
          />
        </Card>
        <Card className="flex flex-col gap-3 text-sm">
          <Choice>
            <input
              type="checkbox"
              checked={synced.blockMode === "whitelist"}
              onChange={(e) => set({ blockMode: e.target.checked ? "whitelist" : "blacklist" })}
            />
            <span>
              <span className="font-medium">{t("onboarding.blocking.whitelistMode")}</span>
              <span className="block text-muted">{t("onboarding.blocking.whitelistHint")}</span>
            </span>
          </Choice>
          {synced.blockMode === "whitelist" && (
            <>
              <Label htmlFor="whitelist">{t("onboarding.blocking.whitelist")}</Label>
              <Textarea
                id="whitelist"
                value={synced.whitelist}
                onChange={(e) => set({ whitelist: e.target.value })}
              />
            </>
          )}
        </Card>
        {!changed && view.blockedStudyDomains.length > 0 && (
          <p className="text-warn text-sm">
            {t("onboarding.blocking.study", { domains: view.blockedStudyDomains.join(", ") })}
          </p>
        )}
        {problem !== null && <p className="text-muted text-sm">{t(errorKey(problem))}</p>}
        {error !== null && <Alert>{t(errorKey(error))}</Alert>}
        <Button type="submit" className="self-end" disabled={busy || problem !== null || !changed}>
          {t(changed ? "onboarding.blocking.save" : "onboarding.blocking.saved")}
        </Button>
      </form>
      <Card className="flex flex-col gap-3 text-sm">
        <h2 className="title-section">{t("onboarding.blocking.extension")}</h2>
        <p role="status">{t(`onboarding.blocking.extension.${view.extension}`)}</p>
        {view.extension === "EXTENSION_REQUIRED" && (
          <>
            <p className="text-muted">{t("onboarding.blocking.install")}</p>
            <ol className="flex list-decimal flex-col gap-1 pl-5">
              <li>
                {extensionUrl === undefined ? (
                  t("onboarding.blocking.install.unpacked")
                ) : (
                  <a
                    className="underline"
                    href={extensionUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("onboarding.blocking.install.store")}
                  </a>
                )}
              </li>
              <li>{t("onboarding.blocking.install.incognito")}</li>
              <li>{t("onboarding.blocking.install.check")}</li>
            </ol>
          </>
        )}
        {view.extension !== "ready" && (
          <Button
            type="button"
            variant="outline"
            className="self-start"
            disabled={busy}
            onClick={() => void run(onCheck)}
          >
            {t("onboarding.blocking.check")}
          </Button>
        )}
      </Card>
      {view.step === "sign" && !changed && (
        <a className={buttonVariants({ className: "self-end" })} href="/onboarding/sign">
          {t("onboarding.blocking.next")}
        </a>
      )}
    </OnboardingFrame>
  );
}
