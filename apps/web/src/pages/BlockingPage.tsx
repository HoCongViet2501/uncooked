import { BLOCK_PRESETS, type BlockPreset } from "@repo/config";
import type { UiKey } from "@repo/voice";
import { useState } from "react";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Label } from "../components/ui/label";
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
const AREA = "min-h-24 rounded-md border border-neutral-300 p-2 text-sm";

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
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 p-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-semibold text-xl">{t("onboarding.blocking.title")}</h1>
          <p className="text-neutral-600 text-sm">{t("onboarding.blocking.hint")}</p>
        </div>
        <a className="text-neutral-600 text-sm underline" href="/onboarding/schedule">
          {t("onboarding.blocking.back")}
        </a>
      </header>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => onSave(blockingInput(synced)));
        }}
      >
        <Card className="flex flex-col gap-3">
          <h2 className="font-medium">{t("onboarding.blocking.blacklist")}</h2>
          {PRESETS.map((preset) => (
            <label key={preset} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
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
                <span className="block text-neutral-500 text-xs">
                  {BLOCK_PRESETS[preset].join(", ")}
                </span>
              </span>
            </label>
          ))}
          <Label htmlFor="custom">{t("onboarding.blocking.custom")}</Label>
          <textarea
            id="custom"
            className={AREA}
            value={synced.custom}
            onChange={(e) => set({ custom: e.target.value })}
          />
        </Card>
        <Card className="flex flex-col gap-3 text-sm">
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-1"
              checked={synced.blockMode === "whitelist"}
              onChange={(e) => set({ blockMode: e.target.checked ? "whitelist" : "blacklist" })}
            />
            <span>
              <span className="font-medium">{t("onboarding.blocking.whitelistMode")}</span>
              <span className="block text-neutral-600">
                {t("onboarding.blocking.whitelistHint")}
              </span>
            </span>
          </label>
          {synced.blockMode === "whitelist" && (
            <>
              <Label htmlFor="whitelist">{t("onboarding.blocking.whitelist")}</Label>
              <textarea
                id="whitelist"
                className={AREA}
                value={synced.whitelist}
                onChange={(e) => set({ whitelist: e.target.value })}
              />
            </>
          )}
        </Card>
        {!changed && view.blockedStudyDomains.length > 0 && (
          <p className="text-amber-800 text-sm">
            {t("onboarding.blocking.study", { domains: view.blockedStudyDomains.join(", ") })}
          </p>
        )}
        {problem !== null && <p className="text-neutral-600 text-sm">{t(errorKey(problem))}</p>}
        {error !== null && (
          <p role="alert" className="text-red-700 text-sm">
            {t(errorKey(error))}
          </p>
        )}
        <Button type="submit" className="self-end" disabled={busy || problem !== null || !changed}>
          {t(changed ? "onboarding.blocking.save" : "onboarding.blocking.saved")}
        </Button>
      </form>
      <Card className="flex flex-col gap-3 text-sm">
        <h2 className="font-medium text-base">{t("onboarding.blocking.extension")}</h2>
        <p role="status">{t(`onboarding.blocking.extension.${view.extension}`)}</p>
        {view.extension === "EXTENSION_REQUIRED" && (
          <>
            <p className="text-neutral-600">{t("onboarding.blocking.install")}</p>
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
        <a className="self-end font-medium underline" href="/onboarding/sign">
          {t("onboarding.blocking.next")}
        </a>
      )}
    </main>
  );
}
