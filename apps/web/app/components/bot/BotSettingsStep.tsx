"use client";

import type { BotSettingsView } from "@repo/core/application/bot/view";
import {
  type ApprovalMode,
  SYSTEM_PROMPT_MAX_CODE_POINTS,
} from "@repo/core/domain/bot/valueObject";
import { codePointLength } from "@repo/core/domain/common/text";
import { useServerFn } from "@tanstack/react-start";
import { type FormEvent, useId, useRef, useState } from "react";
import { StepHeader } from "@/components/layout/PageHeader";
import { DiffView } from "@/components/memoHistory/DiffView";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FieldError } from "@/components/ui/FieldError";
import { Icon } from "@/components/ui/Icon";
import { InlineAlert } from "@/components/ui/InlineAlert";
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

/** `null` is the default prompt. */
type PromptDraft = string | null;

const promptOf = ({ systemPrompt }: BotSettingsView): PromptDraft =>
  systemPrompt.kind === "custom" ? systemPrompt.text : null;

function refusalOf(prompt: PromptDraft): string | null {
  if (prompt === null) return null;
  if (prompt.trim() === "") {
    return "空欄にはできません。標準の指示を使う場合は「標準の指示に戻す」を選んでください。";
  }
  return codePointLength(prompt) > SYSTEM_PROMPT_MAX_CODE_POINTS
    ? `${PROMPT_LIMIT_TEXT}以内に短くしてください。`
    : null;
}

/**
 * 「bot の設定」: what the bot asks before, and the instructions it works on.
 * Nothing changes until 「保存する」. A save that lost to another screen reads
 * the settings again and leaves the input as it is.
 */
export function BotSettingsStep({
  bot,
  onClose,
}: Readonly<{ bot: Bot; onClose: () => void }>) {
  const { settings } = bot.status;
  const changeMode = useServerFn(changeApprovalModeFn);
  const changePrompt = useServerFn(changeSystemPromptFn);
  const resetPrompt = useServerFn(resetSystemPromptFn);
  const toast = useToast();
  const [mode, setMode] = useState(settings.approvalMode);
  const [prompt, setPrompt] = useState(() => promptOf(settings));
  const [editing, setEditing] = useState(false);
  const [comparing, setComparing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const form = useFocusKept<HTMLFormElement>(pending);
  const modeName = useId();
  const promptId = useId();
  const promptErrorId = `${promptId}-error`;

  const saved = promptOf(settings);
  const refusal = refusalOf(prompt);
  const changed = mode !== settings.approvalMode || prompt !== saved;

  /** `keepsPrompt` saves the user's own words again, on the new default. */
  const save = async (keepsPrompt: boolean) => {
    if (inFlight.current || refusal !== null) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    let latest = settings;
    try {
      if (mode !== latest.approvalMode) {
        latest = readServerFnResult(
          await changeMode({
            data: { expectedVersion: latest.version, approvalMode: mode },
          }),
          isChangedBotSettingsResult,
          "changeApprovalModeFn",
        ).settings;
        bot.settingsChanged(latest);
      }
      if (prompt !== saved || keepsPrompt) {
        const expectedVersion = latest.version;
        latest = readServerFnResult(
          prompt === null
            ? await resetPrompt({ data: { expectedVersion } })
            : await changePrompt({ data: { expectedVersion, text: prompt } }),
          isChangedBotSettingsResult,
          "changeSystemPromptFn",
        ).settings;
        bot.settingsChanged(latest);
      }
      toast("bot の設定を保存しました");
      onClose();
    } catch (failure) {
      if (extractSerializedError(failure).code === "OPTIMISTIC_LOCK_FAILURE") {
        const reread = await bot.refreshStatus().then(
          () => true,
          () => false,
        );
        setError(
          reread
            ? "別の画面で設定が更新されました。入力した内容は残っています。もう一度保存すると、この内容に変わります。"
            : "別の画面で設定が更新されました。最新の設定を読み込めませんでした。",
        );
      } else {
        setError(displayFailure(failure, "設定を保存できませんでした。"));
      }
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  };

  return (
    <>
      <StepHeader title="bot の設定" onBack={onClose} disabled={pending} />
      <form
        ref={form}
        tabIndex={-1}
        noValidate
        aria-label="bot の設定"
        aria-busy={pending}
        className="flex flex-1 flex-col gap-2xl font-base outline-none"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          void save(false);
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
                  onClick={() => void save(true)}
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
                  aria-describedby={promptErrorId}
                  onChange={(event) => setPrompt(event.target.value)}
                  className="mt-sm block min-h-editor-body w-full resize-none bg-transparent text-body font-medium text-ink outline-none field-sizing-content"
                />
                <p
                  id={promptErrorId}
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
            <FieldError id={`${promptId}-refusal`}>{refusal}</FieldError>
          )}
        </section>
        {error === null ? null : (
          <InlineAlert
            retry={{ label: "再試行", onRetry: () => void save(false) }}
          >
            {error}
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
            busy={pending}
          >
            {pending ? "保存しています…" : "保存する"}
          </Button>
        </div>
      </form>
    </>
  );
}
