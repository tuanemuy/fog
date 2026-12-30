"use client";

import { useRef, useState } from "react";
import { StepHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { displayFailure } from "@/presentation/errorDisplay";
import { KeyRegistrationForm } from "./KeyRegistrationForm";
import type { Bot } from "./useBot";

type Stage =
  | Readonly<{ kind: "intro" }>
  | Readonly<{ kind: "key" }>
  | Readonly<{ kind: "enabling" }>
  /** The key is kept; only enabling is left to do again. */
  | Readonly<{ kind: "notEnabled"; message: string }>;

/**
 * 「bot を始める」: what the bot does, a key, and then the bot is enabled. The
 * screen it opened over says where finishing and leaving lead.
 */
export function Onboarding({
  bot,
  leaveLabel,
  onBusy,
  onFinish,
  onLeave,
}: Readonly<{
  bot: Bot;
  leaveLabel: string;
  onBusy: (busy: boolean) => void;
  onFinish: () => void;
  onLeave: () => void;
}>) {
  const [stage, setStage] = useState<Stage>({ kind: "intro" });
  const inFlight = useRef(false);

  const enable = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    onBusy(true);
    setStage({ kind: "enabling" });
    try {
      await bot.enable();
      onFinish();
    } catch (failure) {
      setStage({
        kind: "notEnabled",
        message: displayFailure(
          failure,
          "通信エラーで bot を有効にできませんでした。登録済みのキーでやり直せます。",
        ),
      });
    } finally {
      inFlight.current = false;
      onBusy(false);
    }
  };

  const enabling = stage.kind === "enabling";
  return (
    <>
      <StepHeader
        title="bot を始める"
        disabled={enabling}
        onBack={() =>
          stage.kind === "key" ? setStage({ kind: "intro" }) : onLeave()
        }
      />
      {stage.kind === "intro" ? (
        <Intro
          leaveLabel={leaveLabel}
          onStart={() => setStage({ kind: "key" })}
          onLeave={onLeave}
        />
      ) : null}
      {stage.kind === "key" ? (
        <KeyRegistrationForm
          userId={bot.userId}
          registered={bot.providers ?? []}
          submitLabel="登録して有効化"
          cancel={
            <Button variant="secondary" onClick={onLeave}>
              キャンセル
            </Button>
          }
          onRegistered={() => {
            void bot.refreshProviders();
            void enable();
          }}
        />
      ) : null}
      {stage.kind === "enabling" || stage.kind === "notEnabled" ? (
        <div className="flex flex-1 flex-col gap-xl font-base">
          <Card>
            <p className="text-label font-medium text-ink">
              キーは登録されました
            </p>
          </Card>
          {stage.kind === "notEnabled" ? (
            <InlineAlert>{stage.message}</InlineAlert>
          ) : null}
          <div className="mt-auto flex flex-col gap-md">
            <Button
              variant="primary"
              disabled={enabling}
              busy={enabling}
              onClick={() => void enable()}
            >
              {enabling ? "bot を有効にしています…" : "有効にし直す"}
            </Button>
            <Button variant="text" disabled={enabling} onClick={onLeave}>
              {leaveLabel}
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}

function Intro({
  leaveLabel,
  onStart,
  onLeave,
}: Readonly<{
  leaveLabel: string;
  onStart: () => void;
  onLeave: () => void;
}>) {
  return (
    <div className="flex flex-1 flex-col gap-xl font-base">
      <div>
        <h2 className="text-section font-medium text-ink">メモを一緒に整理</h2>
        <p className="mt-sm text-body font-medium text-muted">
          自分の API キーを使って、メモを探したり、文章にまとめたりできます。
        </p>
      </div>
      <Card>
        <p className="text-meta font-regular text-muted">会話の例</p>
        <p className="mt-md text-body font-medium text-ink">
          朝の散歩コースをまとめて
        </p>
        <p className="mt-sm text-body font-medium text-muted">
          朝のメモが2件あります。しおりにまとめましょうか？
        </p>
      </Card>
      <p className="text-control font-medium text-muted">
        APIキーはこのブラウザにだけ保存されます。登録するとbotが使えるようになります。
      </p>
      <div className="mt-auto flex flex-col gap-md">
        <Button variant="primary" onClick={onStart}>
          使い始める
        </Button>
        <Button variant="text" onClick={onLeave}>
          {leaveLabel}
        </Button>
      </div>
    </div>
  );
}
