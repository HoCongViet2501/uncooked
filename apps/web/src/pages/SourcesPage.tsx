import { MATERIAL_LIMITS } from "@repo/config";
import { type FormEvent, type ReactNode, useState } from "react";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { useI18n } from "../i18n/I18nProvider";
import type { SourcesView } from "../lib/api";
import { groupWeeks, pageOpen, splitDomains, titleForFile } from "./sourcesView";
import { useAction } from "./useAction";

export type UploadInput = { file: File; title: string; domains: string[] };

/** Handlers throw ApiError; each card explains its own error. */
export type SourcesHandlers = {
  onLeetcodeStart: (username: string) => Promise<void>;
  onLeetcodeVerify: () => Promise<void>;
  onGithubConnect: () => Promise<void>;
  onRepoSave: (repo: string) => Promise<void>;
  onUpload: (input: UploadInput) => Promise<void>;
  onOutline: (materialId: string) => Promise<void>;
  onRemove: (materialId: string) => Promise<void>;
  onRoadmap: () => Promise<void>;
};
type Props = SourcesHandlers & {
  view: SourcesView;
  githubEnabled: boolean;
  /** Set when GitHub sent the user back without linking the account. */
  githubError: "GITHUB_LINK_FAILED" | null;
};
type Connection = SourcesView["connections"][number];

const ERRORS = [
  "INVALID_BODY",
  "LEETCODE_USER_NOT_FOUND",
  "LEETCODE_UNAVAILABLE",
  "CODE_NOT_FOUND",
  "GITHUB_NOT_LINKED",
  "GITHUB_LINK_FAILED",
  "GITHUB_UNAVAILABLE",
  "REPO_NOT_FOUND",
  "MATERIAL_TOO_LARGE",
  "TOO_MANY_MATERIALS",
  "DOMAIN_BLOCKED",
  "MATERIAL_NOT_UPLOADED",
  "MATERIAL_UNREADABLE",
  "MATERIAL_TOO_LONG",
  "MATERIAL_NO_TEXT",
  "SOURCES_INCOMPLETE",
  "DEADLINE_PASSED",
  "DRAFT_CHANGED",
  "AI_LIMIT",
  "AI_UNAVAILABLE",
] as const;
const LIMITS = {
  mb: MATERIAL_LIMITS.MAX_BYTES / (1024 * 1024),
  pages: MATERIAL_LIMITS.MAX_PAGES,
  count: MATERIAL_LIMITS.MAX_PER_DRAFT,
};

function ErrorText({ code }: { code: string | null }) {
  const { t } = useI18n();
  if (code === null) return null;
  const known = ERRORS.find((e) => e === code) ?? "UNKNOWN";
  return (
    <p role="alert" className="text-sm text-red-700">
      {t(`onboarding.sources.error.${known}`, LIMITS)}
    </p>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-medium">{title}</h2>
      {children}
    </Card>
  );
}

function LeetcodeCard({
  connection,
  onStart,
  onVerify,
}: {
  connection: Connection | undefined;
  onStart: SourcesHandlers["onLeetcodeStart"];
  onVerify: SourcesHandlers["onLeetcodeVerify"];
}) {
  const { t } = useI18n();
  const { busy, error, run } = useAction();
  const [username, setUsername] = useState("");
  const [changing, setChanging] = useState(false);
  const asking = connection === undefined || changing;

  async function start(event: FormEvent) {
    event.preventDefault();
    if (await run(() => onStart(username.trim()))) setChanging(false);
  }

  return (
    <Section title={t("onboarding.sources.leetcode.title")}>
      {asking && (
        <form className="flex flex-col gap-2" onSubmit={(e) => void start(e)}>
          <Label htmlFor="leetcode">{t("onboarding.sources.leetcode.username")}</Label>
          <div className="flex gap-2">
            <Input
              id="leetcode"
              required
              maxLength={40}
              autoComplete="off"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
            <Button type="submit" disabled={busy}>
              {t("onboarding.sources.leetcode.start")}
            </Button>
          </div>
        </form>
      )}
      {!asking && connection.verified && (
        <p className="text-sm">
          {t("onboarding.sources.verified", { name: connection.username })}{" "}
          <span className="text-neutral-500">{t("onboarding.sources.leetcode.after")}</span>
        </p>
      )}
      {!asking && !connection.verified && (
        <>
          <p className="text-sm">
            {t("onboarding.sources.leetcode.code", { name: connection.username })}
          </p>
          <code className="select-all rounded bg-neutral-100 p-2 text-sm">{connection.code}</code>
          <div className="flex items-center justify-between gap-2">
            <a
              className="text-sm underline"
              href="https://leetcode.com/profile/"
              target="_blank"
              rel="noreferrer"
            >
              {t("onboarding.sources.leetcode.open")}
            </a>
            <Button disabled={busy} onClick={() => void run(onVerify)}>
              {t("onboarding.sources.leetcode.verify")}
            </Button>
          </div>
        </>
      )}
      <ErrorText code={error} />
      {!asking && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => {
            setUsername("");
            setChanging(true);
          }}
        >
          {t("onboarding.sources.leetcode.change")}
        </Button>
      )}
    </Section>
  );
}

function GithubCard({
  connection,
  needsRepo,
  enabled,
  linkError,
  onConnect,
  onRepoSave,
}: {
  connection: Connection | undefined;
  needsRepo: boolean;
  enabled: boolean;
  linkError: Props["githubError"];
  onConnect: SourcesHandlers["onGithubConnect"];
  onRepoSave: SourcesHandlers["onRepoSave"];
}) {
  const { t } = useI18n();
  const { busy, error, run } = useAction();
  const [repo, setRepo] = useState(connection?.repo ?? "");
  const connected = connection?.verified ?? false;

  return (
    <Section title={t("onboarding.sources.github.title")}>
      {connected && (
        <p className="text-sm">
          {t("onboarding.sources.verified", { name: connection?.username ?? "" })}
        </p>
      )}
      {!connected && !enabled && (
        <p className="text-sm text-neutral-600">{t("onboarding.sources.github.disabled")}</p>
      )}
      {!connected && enabled && (
        <Button className="self-start" disabled={busy} onClick={() => void run(onConnect)}>
          {t("onboarding.sources.github.connect")}
        </Button>
      )}
      {connected && needsRepo && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => onRepoSave(repo.trim()));
          }}
        >
          <Label htmlFor="repo">{t("onboarding.sources.github.repo")}</Label>
          <div className="flex gap-2">
            <Input
              id="repo"
              required
              maxLength={200}
              placeholder={`${connection?.username ?? "owner"}/learning-log`}
              value={repo}
              onChange={(e) => setRepo(e.target.value)}
            />
            <Button type="submit" disabled={busy}>
              {t("onboarding.sources.github.saveRepo")}
            </Button>
          </div>
          <p className="text-xs text-neutral-500">{t("onboarding.sources.github.repoHint")}</p>
          {connection?.repo && (
            <p className="text-sm">{t("onboarding.sources.verified", { name: connection.repo })}</p>
          )}
        </form>
      )}
      <ErrorText code={error ?? (connected ? null : linkError)} />
    </Section>
  );
}

function MaterialsCard({
  materials,
  onUpload,
  onOutline,
  onRemove,
}: {
  materials: SourcesView["materials"];
  onUpload: SourcesHandlers["onUpload"];
  onOutline: SourcesHandlers["onOutline"];
  onRemove: SourcesHandlers["onRemove"];
}) {
  const { t } = useI18n();
  const { busy, error, run } = useAction();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [domains, setDomains] = useState("");
  /** Remounts the file input, the only way to clear it. */
  const [formKey, setFormKey] = useState(0);

  async function upload(event: FormEvent) {
    event.preventDefault();
    if (file === null) return;
    const sent = await run(() =>
      onUpload({ file, title: title.trim(), domains: splitDomains(domains) }),
    );
    if (!sent) return;
    setFile(null);
    setTitle("");
    setDomains("");
    setFormKey((n) => n + 1);
  }

  return (
    <Section title={t("onboarding.sources.materials.title")}>
      {materials.map((m) => (
        <div key={m.id} className="flex flex-col gap-1 border-neutral-200 border-b pb-3">
          <div className="flex items-center justify-between gap-2">
            <p className="font-medium text-sm">{m.title}</p>
            <div className="flex gap-1">
              {m.outline === null && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => void run(() => onOutline(m.id))}
                >
                  {t("onboarding.sources.materials.retry")}
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => void run(() => onRemove(m.id))}
              >
                {t("onboarding.sources.materials.remove")}
              </Button>
            </div>
          </div>
          {m.outline === null ? (
            <p className="text-neutral-600 text-sm">{t("onboarding.sources.materials.pending")}</p>
          ) : (
            <details className="text-sm">
              <summary className="cursor-pointer text-neutral-600">
                {t("onboarding.sources.materials.outlined", {
                  chapters: m.outline.chapters.length,
                  pages: m.pageCount ?? 0,
                })}
              </summary>
              <ol className="mt-1 list-decimal pl-5">
                {m.outline.chapters.map((c) => (
                  <li key={c.id}>{c.title}</li>
                ))}
              </ol>
            </details>
          )}
        </div>
      ))}
      {materials.length < MATERIAL_LIMITS.MAX_PER_DRAFT && (
        <form key={formKey} className="flex flex-col gap-2" onSubmit={(e) => void upload(e)}>
          <Label htmlFor="material">{t("onboarding.sources.materials.file")}</Label>
          <Input
            id="material"
            type="file"
            accept="application/pdf"
            required
            className="py-2"
            onChange={(e) => {
              const next = e.target.files?.[0] ?? null;
              setFile(next);
              if (next) setTitle(titleForFile(title, file?.name ?? null, next.name));
            }}
          />
          <p className="text-neutral-500 text-xs">
            {t("onboarding.sources.materials.hint", LIMITS)}
          </p>
          <Label htmlFor="material-title">{t("onboarding.sources.materials.name")}</Label>
          <Input
            id="material-title"
            required
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <Label htmlFor="material-domains">
            {t("onboarding.sources.materials.domains", { count: MATERIAL_LIMITS.MAX_DOMAINS })}
          </Label>
          <Input
            id="material-domains"
            value={domains}
            onChange={(e) => setDomains(e.target.value)}
          />
          <p className="text-neutral-500 text-xs">{t("onboarding.sources.materials.aiNotice")}</p>
          <Button type="submit" className="self-end" disabled={busy || file === null}>
            {t("onboarding.sources.materials.upload")}
          </Button>
        </form>
      )}
      {busy && <p className="text-neutral-600 text-sm">{t("onboarding.sources.materials.busy")}</p>}
      <ErrorText code={error} />
    </Section>
  );
}

function RoadmapCard({
  view,
  onRoadmap,
}: {
  view: SourcesView;
  onRoadmap: SourcesHandlers["onRoadmap"];
}) {
  const { t } = useI18n();
  const { busy, error, run } = useAction();
  const built = view.roadmap.length > 0;
  return (
    <Section title={t("onboarding.sources.roadmap.title")}>
      {view.missing.length > 0 && (
        <p className="text-neutral-600 text-sm">
          {t("onboarding.sources.roadmap.missing", {
            items: view.missing.map((m) => t(`onboarding.sources.need.${m}`)).join(", "),
          })}
        </p>
      )}
      <ol className="flex flex-col gap-3">
        {groupWeeks(view.roadmap).map((g) => (
          <li key={g.from}>
            <p className="font-medium text-sm">
              {g.from === g.to
                ? t("onboarding.sources.roadmap.week", { from: g.from })
                : t("onboarding.sources.roadmap.weeks", { from: g.from, to: g.to })}
              : {g.title}
            </p>
            <ul className="list-disc pl-5 text-neutral-700 text-sm">
              {g.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <Button
        className="self-end"
        variant={built ? "outline" : "default"}
        disabled={busy || view.missing.length > 0}
        onClick={() => void run(onRoadmap)}
      >
        {t(built ? "onboarding.sources.roadmap.rebuild" : "onboarding.sources.roadmap.build")}
      </Button>
      {busy && <p className="text-neutral-600 text-sm">{t("onboarding.sources.roadmap.busy")}</p>}
      <ErrorText code={error} />
      {pageOpen(view.step, "/onboarding/placement") && (
        <a className="self-end font-medium text-sm underline" href="/onboarding/placement">
          {t(view.step === "placement" ? "onboarding.sources.next" : "onboarding.sources.result")}
        </a>
      )}
    </Section>
  );
}

/** Plan §7 step 3: accounts, study material and the weekly roadmap (ONB-04 to ONB-06). */
export function SourcesPage({ view, githubEnabled, githubError, ...on }: Props) {
  const { t } = useI18n();
  const find = (provider: Connection["provider"]) =>
    view.connections.find((c) => c.provider === provider);
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-4 p-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-semibold text-xl">{t("onboarding.sources.title")}</h1>
          <p className="text-neutral-600 text-sm">{t("onboarding.sources.hint")}</p>
        </div>
        <a className="text-neutral-600 text-sm underline" href="/onboarding/goal">
          {t("onboarding.sources.editGoal")}
        </a>
      </header>
      {view.needs.connections.includes("leetcode") && (
        <LeetcodeCard
          connection={find("leetcode")}
          onStart={on.onLeetcodeStart}
          onVerify={on.onLeetcodeVerify}
        />
      )}
      {view.needs.connections.includes("github") && (
        <GithubCard
          connection={find("github")}
          needsRepo={view.needs.repo}
          enabled={githubEnabled}
          linkError={githubError}
          onConnect={on.onGithubConnect}
          onRepoSave={on.onRepoSave}
        />
      )}
      {view.needs.materials && (
        <MaterialsCard
          materials={view.materials}
          onUpload={on.onUpload}
          onOutline={on.onOutline}
          onRemove={on.onRemove}
        />
      )}
      <RoadmapCard view={view} onRoadmap={on.onRoadmap} />
    </main>
  );
}
