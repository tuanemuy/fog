"use client";

import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { logoutFn } from "@/components/auth/actions";
import { type FormFailure, formFailure } from "@/components/auth/failure";
import { isSessionEndedResult } from "@/components/auth/schema";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { browserApiKeyStore } from "@/presentation/bot/apiKeyStore";
import { browserModelPreferenceStore } from "@/presentation/bot/modelPreferenceStore";
import { readServerFnResult } from "@/presentation/serverFnResult";

const DESCRIPTION =
  "このブラウザに登録したbotのAPIキーと、前回選んだモデルも消えます。もう一度使うには、ログインが必要です。";

/**
 * S-AC-04, confirmed before it runs. What this browser keeps for the bot goes
 * first and stays gone whatever the server answers: whoever pressed this wants
 * it off the browser. A full navigation afterwards, so no
 * cached protected screen survives; a failure stays in the question it was
 * answered from.
 */
export function LogoutButton({ userId }: Readonly<{ userId: string }>) {
  const logout = useServerFn(logoutFn);
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<FormFailure | null>(null);
  const notice = useFocusKept<HTMLDivElement>(pending);
  const run = async () => {
    setPending(true);
    setFailure(null);
    await Promise.all([
      browserApiKeyStore.clearUser(userId),
      browserModelPreferenceStore.clearUser(userId),
    ]);
    try {
      readServerFnResult(await logout({}), isSessionEndedResult, "logoutFn");
    } catch (error) {
      setFailure(formFailure(error, "ログアウトできませんでした。"));
      setPending(false);
      return;
    }
    window.location.assign("/login");
  };
  return (
    <div className="flex flex-col">
      <Button
        variant="secondary"
        onClick={() => {
          setFailure(null);
          setAsking(true);
        }}
      >
        ログアウト
      </Button>
      <ConfirmDialog
        open={asking}
        title="ログアウトしますか？"
        description={DESCRIPTION}
        confirmLabel="ログアウト"
        pendingLabel="ログアウト中"
        pending={pending}
        onConfirm={() => void run()}
        onCancel={() => setAsking(false)}
      >
        {failure === null ? undefined : (
          <div ref={notice} tabIndex={-1} className="outline-none">
            <InlineAlert
              retry={
                failure.retryable
                  ? { label: "再試行", onRetry: () => void run() }
                  : undefined
              }
            >
              {failure.message}
            </InlineAlert>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
