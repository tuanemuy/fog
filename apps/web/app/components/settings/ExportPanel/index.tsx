"use client";

import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useState,
  useTransition,
} from "react";
import { formFailure } from "@/components/auth/failure";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { FormLink } from "@/components/ui/FormLink";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { useFocusKept } from "@/components/ui/useFocusKept";
import type { SerializedError } from "@/presentation/errorResponse";
import { isRecord } from "@/presentation/serverFnResult";

export const EXPORT_ACTION = "/export";
export const EXPORT_DESCRIPTION =
  "メモ、トピック、ドキュメントを ZIP にまとめます。ゴミ箱と変更履歴は含みません。";
export const EXPORT_FAILED_MESSAGE =
  "エクスポート用のファイルを作成できませんでした。";
export const UNAUTHENTICATED_MESSAGE =
  "セッションが切れています。ログインし直してください。";

type Phase =
  | Readonly<{ kind: "idle" }>
  | Readonly<{ kind: "generating" }>
  | Readonly<{ kind: "done"; url: string; filename: string }>
  | Readonly<{
      kind: "error";
      message: ReactNode;
      /** A lost session needs the login, not another run. */
      recovery: "retry" | "login" | "none";
    }>;

/** The browser's own zone; `UTC` on the server so the markup hydrates unchanged. */
function browserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function filenameOf(response: Response, fallback: string): string {
  const header = response.headers.get("content-disposition") ?? "";
  const match = /filename="([^"]+)"/.exec(header);
  return match?.[1] ?? fallback;
}

async function failureOf(response: Response): Promise<SerializedError> {
  try {
    const body: unknown = await response.json();
    if (isRecord(body) && isRecord(body.error)) {
      const error = body.error;
      if (typeof error.kind === "string" && typeof error.message === "string") {
        return {
          kind: error.kind,
          code: typeof error.code === "string" ? error.code : null,
          message: error.message,
          retryable: false,
        } as SerializedError;
      }
    }
  } catch {
    // not JSON: fall through to the generic wording
  }
  return {
    kind: "system",
    code: null,
    message: "System error",
    retryable: false,
  };
}

/** Hands the zip to the browser's own save through a throwaway `<a download>`. */
function save(url: string, filename: string): void {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  anchor.click();
}

/**
 * P-13's export (S-ST-02): what it holds, then 「エクスポートを開始」, and
 * once the zip is made its name and 「ダウンロード」, offered while the screen
 * is open. The form posts to `/export` on its own with scripting off; with
 * it, the submit is a `fetch` so the screen can say what is going on. A
 * failure can be retried; a lost session instead names the login that brings
 * the user back here. The zone travels as a hidden input.
 */
export function ExportPanel() {
  const [timezone, setTimezone] = useState("UTC");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const form = useFocusKept<HTMLFormElement>(phase.kind === "generating");
  const [, startTransition] = useTransition();

  useEffect(() => {
    setTimezone(browserTimezone());
  }, []);

  useEffect(() => {
    if (phase.kind !== "done") return;
    const { url } = phase;
    return () => URL.revokeObjectURL(url);
  }, [phase]);

  const run = (target: HTMLFormElement) => {
    setPhase({ kind: "generating" });
    startTransition(async () => {
      try {
        const response = await fetch(target.action, {
          method: "POST",
          body: new FormData(target),
          credentials: "same-origin",
        });
        if (!response.ok) {
          if (response.status === 401) {
            setPhase({
              kind: "error",
              message: UNAUTHENTICATED_MESSAGE,
              recovery: "login",
            });
            return;
          }
          const { message, retryable } = formFailure(
            await failureOf(response),
            EXPORT_FAILED_MESSAGE,
          );
          setPhase({
            kind: "error",
            message,
            recovery: retryable ? "retry" : "none",
          });
          return;
        }
        const blob = await response.blob();
        const filename = filenameOf(response, "fog-export.zip");
        const url = URL.createObjectURL(blob);
        setPhase({ kind: "done", url, filename });
      } catch {
        setPhase({
          kind: "error",
          message: EXPORT_FAILED_MESSAGE,
          recovery: "retry",
        });
      }
    });
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    run(event.currentTarget);
  };

  return (
    <form
      ref={form}
      tabIndex={-1}
      method="post"
      action={EXPORT_ACTION}
      onSubmit={onSubmit}
      aria-label="データのエクスポート"
      aria-busy={phase.kind === "generating"}
      className="flex flex-col gap-lg font-base outline-none"
    >
      <input type="hidden" name="timezone" value={timezone} />
      <Card>
        <p className="text-label font-medium">Markdown で書き出す</p>
        <p className="mt-md text-body font-medium text-muted">
          {EXPORT_DESCRIPTION}
        </p>
      </Card>
      {phase.kind === "generating" ? (
        <div
          role="progressbar"
          aria-label="エクスポートの進行状況"
          className="h-sm w-full max-w-auth"
        >
          <div className="h-full w-4/9 rounded-full bg-dock" />
        </div>
      ) : null}
      {phase.kind === "error" ? (
        <InlineAlert
          retry={
            phase.recovery === "retry"
              ? {
                  label: "再試行",
                  onRetry: () => {
                    if (form.current !== null) run(form.current);
                  },
                }
              : undefined
          }
          action={
            phase.recovery === "login" ? (
              <FormLink to="/login" search={{ redirect: "/settings/export" }}>
                ログイン
              </FormLink>
            ) : undefined
          }
        >
          {phase.message}
        </InlineAlert>
      ) : null}
      {phase.kind === "done" ? (
        <>
          <p
            role="status"
            className="flex items-center justify-between gap-sm font-medium"
          >
            <span className="min-w-[0] text-body wrap-anywhere">
              {phase.filename}
            </span>
            <span className="shrink-0 text-control text-muted">準備完了</span>
          </p>
          <Button
            variant="primary"
            onClick={() => save(phase.url, phase.filename)}
          >
            ダウンロード
          </Button>
        </>
      ) : (
        <Button
          variant="primary"
          type="submit"
          disabled={phase.kind === "generating"}
          busy={phase.kind === "generating"}
        >
          {phase.kind === "generating"
            ? "ファイルを準備中…"
            : "エクスポートを開始"}
        </Button>
      )}
    </form>
  );
}
