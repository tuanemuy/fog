"use client";

import type { BotSettingsView } from "@repo/core/application/bot/view";
import {
  type ApprovalMode,
  SYSTEM_PROMPT_MAX_CODE_POINTS,
} from "@repo/core/domain/bot/valueObject";
import { codePointLength } from "@repo/core/domain/common/text";
import { useServerFn } from "@tanstack/react-start";
import {
  type FormEvent,
  type Ref,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { StepHeader } from "@/components/layout/PageHeader";
import { DiffView } from "@/components/memoHistory/DiffView";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FieldError } from "@/components/ui/FieldError";
import { Icon } from "@/components/ui/Icon";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { LoadingRow } from "@/components/ui/LoadingRow";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { useToast } from "@/components/ui/Toast";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { displayFailure } from "@/presentation/errorDisplay";
import { extractSerializedError } from "@/presentation/errorResponse";
import { readServerFnResult } from "@/presentation/serverFnResult";
import { ArrowText } from "./ArrowText";
import {
  changeApprovalModeFn,
  changeSystemPromptFn,
  resetSystemPromptFn,
} from "./actions";
import { isChangedBotSettingsResult } from "./schema";
import type { Bot } from "./useBot";

const APPROVAL_MODES: readonly Readonly<{
  mode: ApprovalMode;
  label: string;
}>[] = [
  { mode: "askEveryWrite", label: "毎回確認" },
  { mode: "askDeletesOnly", label: "削除時のみ確認" },
  { mode: "neverAsk", label: "確認しない" },
];

const PROMPT_LIMIT_TEXT = `${SYSTEM_PROMPT_MAX_CODE_POINTS.toLocaleString("ja-JP")}文字`;

const ELSEWHERE = "別の画面で設定が更新されました。";
const EDIT_AGAIN = "最新の設定から編集し直してください。";
const NOT_READ = "最新の設定を読み込めませんでした。";
const READING = "設定を読み込んでいます…";
const NOT_SAVED = "設定を保存できませんでした。";
const NOT_KNOWN = "設定を保存できたか確かめられませんでした。";

type Failure =
  /** Another screen saved first. */
  | Readonly<{ kind: "elsewhere" }>
  /** So it did, and its settings could not be read. */
  | Readonly<{ kind: "elsewhereUnread"; error: unknown }>
  | Readonly<{ kind: "save"; error: unknown; keepsPrompt: boolean }>;

/** `null` is the default prompt. */
type PromptDraft = string | null;

const promptOf = ({ systemPrompt }: BotSettingsView): PromptDraft =>
  systemPrompt.kind === "custom" ? systemPrompt.text : null;

/** One of the two parts of the settings, which are saved one after the other. */
type Change =
  | Readonly<{ kind: "mode"; approvalMode: ApprovalMode }>
  | Readonly<{ kind: "prompt"; prompt: PromptDraft }>;

/** Whether the prompt was saved when the default was already `guidance`. */
const isSavedOn = (
  { systemPrompt }: BotSettingsView,
  guidance: BotSettingsView["guidance"],
) =>
  systemPrompt.kind === "default" ||
  systemPrompt.basedOnGuidanceRevision >= guidance.revision;

/** Whether `latest` says what `over` says with that change made. */
const isMadeBy = (
  latest: BotSettingsView,
  over: BotSettingsView,
  change: Change,
) =>
  latest.approvalMode ===
    (change.kind === "mode" ? change.approvalMode : over.approvalMode) &&
  (change.kind === "prompt"
    ? promptOf(latest) === change.prompt && isSavedOn(latest, over.guidance)
    : promptOf(latest) === promptOf(over));

function failureText(failure: Failure, unanswered: boolean): string {
  switch (failure.kind) {
    case "elsewhere":
      return `${ELSEWHERE}${EDIT_AGAIN}`;
    case "elsewhereUnread":
      return `${ELSEWHERE}${displayFailure(failure.error, NOT_READ)}`;
    case "save":
      return displayFailure(failure.error, unanswered ? NOT_KNOWN : NOT_SAVED);
  }
}

function refusalOf(prompt: PromptDraft): string | null {
  if (prompt === null) return null;
  if (prompt.trim() === "") {
    return "空欄にはできません。標準の指示を使う場合は「標準の指示に戻す」を選んでください。";
  }
  return codePointLength(prompt) > SYSTEM_PROMPT_MAX_CODE_POINTS
    ? `${PROMPT_LIMIT_TEXT}以内に短くしてください。`
    : null;
}

/** What the form waits for: a save, or only a read. */
type Waiting = "saving" | "reading" | null;

/** The settings are being read before they are shown, or could not be. */
type Unread = "reading" | Readonly<{ error: unknown }>;

/**
 * 「bot の設定」: what the bot asks before, and the instructions it works on.
 * When it was left before it was known what became of a save, the settings are
 * read before any is shown.
 */
export function BotSettingsStep({
  bot,
  onBusy,
  onClose,
}: Readonly<{
  bot: Bot;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}>) {
  const [unread, setUnread] = useState<Unread | null>(
    bot.settingsInDoubt ? "reading" : null,
  );
  const [waiting, setWaiting] = useState<Waiting>(null);
  const kept = useFocusKept<HTMLFormElement & HTMLDivElement>(
    waiting !== null || unread === "reading",
  );

  const read = async () => {
    setUnread("reading");
    try {
      await bot.refreshStatus();
      setUnread(null);
    } catch (error) {
      setUnread({ error });
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: only as it opens
  useEffect(() => {
    if (unread !== null) void read();
  }, []);

  return unread === null ? (
    <SettingsForm
      bot={bot}
      waiting={waiting}
      onWaiting={(next) => {
        setWaiting(next);
        onBusy(next !== null);
      }}
      onClose={onClose}
      ref={kept}
    />
  ) : (
    <>
      <StepHeader title="bot の設定" onBack={onClose} />
      <div ref={kept} tabIndex={-1} className="outline-none">
        {unread === "reading" ? (
          <LoadingRow label={READING} />
        ) : (
          <InlineAlert
            retry={{ label: "再読み込み", onRetry: () => void read() }}
          >
            {displayFailure(unread.error, NOT_READ)}
          </InlineAlert>
        )}
      </div>
    </>
  );
}

/**
 * Nothing changes until 「保存する」. What is shown, compared and saved over is
 * one version of the settings, the one the step opened on: when another screen
 * saved since, the save loses, and the settings read again are shown, to be
 * edited from there.
 */
function SettingsForm({
  bot,
  waiting,
  onWaiting,
  onClose,
  ref,
}: Readonly<{
  bot: Bot;
  waiting: Waiting;
  onWaiting: (waiting: Waiting) => void;
  onClose: () => void;
  ref: Ref<HTMLFormElement>;
}>) {
  const changeMode = useServerFn(changeApprovalModeFn);
  const changePrompt = useServerFn(changeSystemPromptFn);
  const resetPrompt = useServerFn(resetSystemPromptFn);
  const toast = useToast();
  const [settings, setSettings] = useState(bot.status.settings);
  const [mode, setMode] = useState(settings.approvalMode);
  const [prompt, setPrompt] = useState(() => promptOf(settings));
  const [editing, setEditing] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  /** Sent, and neither its answer nor the settings since could be read. */
  const [unanswered, setUnanswered] = useState<Change | null>(null);
  const inFlight = useRef(false);
  const modeName = useId();
  const promptId = useId();
  const promptLimitId = `${promptId}-limit`;
  const promptErrorId = `${promptId}-error`;

  const pending = waiting !== null;
  const refusal = refusalOf(prompt);
  const changed =
    mode !== settings.approvalMode ||
    prompt !== promptOf(settings) ||
    unanswered !== null;

  const run = async (waits: NonNullable<Waiting>, act: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    onWaiting(waits);
    setFailure(null);
    await act();
    inFlight.current = false;
    onWaiting(null);
  };

  const take = (latest: BotSettingsView) => {
    setSettings(latest);
    setUnanswered(null);
    setMode(latest.approvalMode);
    setPrompt(promptOf(latest));
    setEditing(false);
  };

  const showElsewhere = (latest: BotSettingsView) => {
    take(latest);
    setFailure({ kind: "elsewhere" });
  };

  const reread = async () => {
    try {
      showElsewhere((await bot.refreshStatus()).settings);
    } catch (error) {
      bot.doubtSettings();
      setFailure({ kind: "elsewhereUnread", error });
    }
  };

  const request = ({ version }: BotSettingsView, change: Change) => {
    if (change.kind === "mode") {
      return changeMode({
        data: { expectedVersion: version, approvalMode: change.approvalMode },
      });
    }
    return change.prompt === null
      ? resetPrompt({ data: { expectedVersion: version } })
      : changePrompt({
          data: { expectedVersion: version, text: change.prompt },
        });
  };

  /**
   * Reads what became of a change whose answer did not come: the settings with
   * it, or those it was sent over. `null` when another screen saved, which is
   * shown.
   */
  const settle = async (over: BotSettingsView, change: Change) => {
    const { settings: latest } = await bot.refreshStatus();
    if (latest.version !== over.version && !isMadeBy(latest, over, change)) {
      showElsewhere(latest);
      return null;
    }
    setUnanswered(null);
    setSettings(latest);
    return latest;
  };

  /** `null` when another screen saved first, which is shown. */
  const send = async (over: BotSettingsView, change: Change) => {
    try {
      const { settings: latest } = readServerFnResult(
        await request(over, change),
        isChangedBotSettingsResult,
        change.kind === "mode"
          ? "changeApprovalModeFn"
          : "changeSystemPromptFn",
      );
      setSettings(latest);
      bot.settingsChanged(latest);
      return latest;
    } catch (error) {
      if (extractSerializedError(error).code === "OPTIMISTIC_LOCK_FAILURE") {
        await reread();
        return null;
      }
      let settled: BotSettingsView | null;
      try {
        settled = await settle(over, change);
      } catch {
        setUnanswered(change);
        bot.doubtSettings();
        throw error;
      }
      if (settled?.version === over.version) throw error;
      return settled;
    }
  };

  /** `keepsPrompt` saves the user's own words again, on the new default. */
  const save = async (keepsPrompt: boolean) => {
    try {
      let latest: BotSettingsView | null = settings;
      if (unanswered !== null) latest = await settle(latest, unanswered);
      if (latest !== null && mode !== latest.approvalMode) {
        latest = await send(latest, { kind: "mode", approvalMode: mode });
      }
      if (
        latest !== null &&
        (prompt !== promptOf(latest) ||
          (keepsPrompt && !isSavedOn(latest, settings.guidance)))
      ) {
        latest = await send(latest, { kind: "prompt", prompt });
      }
      if (latest === null) return;
      toast("bot の設定を保存しました");
      onClose();
    } catch (error) {
      setFailure({ kind: "save", error, keepsPrompt });
    }
  };

  const startSaving = (keepsPrompt: boolean) =>
    void run("saving", () => save(keepsPrompt));

  const retryOf = (failure: Failure) => {
    if (failure.kind === "elsewhere") return undefined;
    if (failure.kind === "elsewhereUnread") {
      return {
        label: "再読み込み",
        onRetry: () => void run("reading", reread),
      };
    }
    const { keepsPrompt } = failure;
    return refusal === null && (changed || keepsPrompt)
      ? { label: "再試行", onRetry: () => startSaving(keepsPrompt) }
      : undefined;
  };

  return (
    <>
      <StepHeader title="bot の設定" onBack={onClose} disabled={pending} />
      <form
        ref={ref}
        tabIndex={-1}
        noValidate
        aria-label="bot の設定"
        aria-busy={pending}
        className="flex flex-1 flex-col gap-2xl font-base outline-none"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          const keepsPrompt = failure?.kind === "save" && failure.keepsPrompt;
          if (refusal === null) startSaving(keepsPrompt);
        }}
      >
        <section aria-labelledby={modeName}>
          <SectionHeading id={modeName}>botが変更する前の確認</SectionHeading>
          <fieldset
            className="mt-sm min-w-[0]"
            disabled={pending}
            aria-labelledby={modeName}
          >
            {APPROVAL_MODES.map((option) => (
              <label
                key={option.mode}
                className="flex min-h-item cursor-pointer items-center gap-lg border-b border-line py-md text-body font-medium text-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-focus"
              >
                <input
                  type="radio"
                  name={modeName}
                  className="sr-only"
                  checked={mode === option.mode}
                  onChange={() => setMode(option.mode)}
                />
                <span
                  className={`flex size-icon-lg shrink-0 items-center justify-center rounded-full ${mode === option.mode ? "bg-done" : "border border-line bg-surface"}`}
                >
                  {mode === option.mode ? (
                    <Icon name="check" size="sm" />
                  ) : null}
                </span>
                {option.label}
              </label>
            ))}
          </fieldset>
          <p
            role="status"
            className="mt-md text-control font-medium text-muted empty:hidden"
          >
            {mode === "neverAsk"
              ? "削除を含む書き込みを確認せずに実行します。"
              : ""}
          </p>
        </section>
        <section className="flex flex-col gap-md">
          <SectionHeading>システムプロンプト</SectionHeading>
          {settings.defaultUpdated ? (
            <Card>
              <p className="text-label font-medium text-ink">
                標準の指示が更新されました
              </p>
              <p className="mt-sm mb-sm text-body font-medium text-muted">
                今の指示は更新前の内容をもとにしています。
              </p>
              <Button
                variant="text-sm"
                aria-expanded={comparing}
                onClick={() => setComparing(!comparing)}
              >
                {comparing ? (
                  "変更点を閉じる"
                ) : (
                  <ArrowText>変更点を見る</ArrowText>
                )}
              </Button>
            </Card>
          ) : null}
          {settings.defaultUpdated && comparing ? (
            <>
              <p className="text-control font-medium text-muted">
                標準の指示の、更新前から更新後への変更点
              </p>
              <DiffView
                base={{ body: settings.previousGuidance.text }}
                target={{ body: settings.guidance.text }}
              />
              <div className="flex flex-col">
                <Button
                  variant="secondary"
                  disabled={pending || prompt === null || refusal !== null}
                  onClick={() => startSaving(true)}
                >
                  自分の文のまま保存
                </Button>
              </div>
            </>
          ) : null}
          <Card field={editing}>
            <label
              htmlFor={editing ? promptId : undefined}
              className="text-label font-medium text-ink"
            >
              {editing
                ? "プロンプトを編集"
                : prompt === null
                  ? "標準の指示"
                  : "現在の設定"}
            </label>
            {editing ? (
              <>
                <textarea
                  id={promptId}
                  // The button that opened it is gone.
                  // biome-ignore lint/a11y/noAutofocus: see above
                  autoFocus
                  value={prompt ?? settings.guidance.text}
                  readOnly={pending}
                  aria-invalid={refusal !== null || undefined}
                  aria-describedby={
                    refusal === null
                      ? promptLimitId
                      : `${promptErrorId} ${promptLimitId}`
                  }
                  onChange={(event) => setPrompt(event.target.value)}
                  className="mt-sm block min-h-editor-body w-full resize-none bg-transparent text-body font-medium text-ink outline-none field-sizing-content"
                />
                <p
                  id={promptLimitId}
                  className="mt-sm text-control font-medium text-ink"
                >
                  {PROMPT_LIMIT_TEXT}まで
                </p>
              </>
            ) : (
              <>
                <p className="mt-sm mb-sm line-clamp-4 text-body font-medium whitespace-pre-wrap text-muted wrap-anywhere">
                  {prompt ?? settings.guidance.text}
                </p>
                <Button variant="text-sm" onClick={() => setEditing(true)}>
                  <ArrowText>全文を編集</ArrowText>
                </Button>
              </>
            )}
          </Card>
          {refusal === null ? null : (
            <FieldError id={promptErrorId}>{refusal}</FieldError>
          )}
        </section>
        {waiting === "reading" ? <LoadingRow label={READING} /> : null}
        {failure === null ? null : (
          <InlineAlert retry={retryOf(failure)}>
            {failureText(failure, unanswered !== null)}
          </InlineAlert>
        )}
        <div className="mt-auto grid grid-cols-2 gap-sm">
          <Button
            variant="secondary"
            disabled={pending || prompt === null}
            onClick={() => {
              setPrompt(null);
              setEditing(false);
            }}
          >
            標準の指示に戻す
          </Button>
          <Button
            variant="primary"
            type="submit"
            disabled={pending || refusal !== null || !changed}
            busy={waiting === "saving"}
          >
            {waiting === "saving" ? "保存しています…" : "保存する"}
          </Button>
        </div>
      </form>
    </>
  );
}
