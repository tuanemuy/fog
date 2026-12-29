"use client";

import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { logoutFn } from "@/components/auth/actions";
import { isSessionEndedResult } from "@/components/auth/schema";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { displayFailure } from "@/presentation/errorDisplay";
import { readServerFnResult } from "@/presentation/serverFnResult";

/**
 * S-AC-04, confirmed before it runs. A full navigation afterwards, so no
 * cached protected screen survives; a failure stays in the question it was
 * answered from.
 */
export function LogoutButton() {
  const logout = useServerFn(logoutFn);
  const [asking, setAsking] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setPending(true);
    setError(null);
    try {
      readServerFnResult(await logout({}), isSessionEndedResult, "logoutFn");
    } catch (failure) {
      setError(displayFailure(failure, "ログアウトできませんでした。"));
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
          setError(null);
          setAsking(true);
        }}
      >
        ログアウト
      </Button>
      <ConfirmDialog
        open={asking}
        title="ログアウトしますか？"
        description="もう一度使うには、ログインが必要です。"
        confirmLabel="ログアウト"
        pendingLabel="ログアウト中"
        pending={pending}
        onConfirm={() => void run()}
        onCancel={() => setAsking(false)}
      >
        {error === null ? undefined : <InlineAlert>{error}</InlineAlert>}
      </ConfirmDialog>
    </div>
  );
}
