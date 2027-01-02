"use client";

import { Provider } from "@repo/core/domain/bot/valueObject";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { LoadingRow } from "@/components/ui/LoadingRow";
import { OptionList } from "@/components/ui/OptionList";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { browserApiKeyStore } from "@/presentation/bot/apiKeyStore";
import { listUsableModels } from "@/presentation/bot/keyRegistration";
import type { ProviderError } from "@/presentation/bot/llmProviderClient";
import type { ModelChoice } from "@/presentation/bot/modelPreferenceStore";
import { LLM_PROVIDER_CLIENTS } from "@/presentation/bot/providers";
import { ArrowText } from "./ArrowText";
import { providerErrorMessage } from "./labels";

type Listing = Readonly<{
  choices: readonly ModelChoice[];
  failures: readonly Readonly<{ provider: Provider; error: ProviderError }>[];
}>;

async function listChoices(
  userId: string,
  providers: readonly Provider[],
  signal: AbortSignal,
): Promise<Listing> {
  const results = await Promise.all(
    providers.map(async (provider) => {
      const key = await browserApiKeyStore.get(userId, provider);
      return {
        provider,
        listed:
          key === null
            ? null
            : await listUsableModels(
                LLM_PROVIDER_CLIENTS[provider],
                key,
                signal,
              ),
      };
    }),
  );
  return {
    choices: results.flatMap(({ provider, listed }) =>
      listed?.ok ? listed.models.map((model) => ({ provider, model })) : [],
    ),
    failures: results.flatMap(({ provider, listed }) =>
      listed === null || listed.ok ? [] : [{ provider, error: listed.error }],
    ),
  };
}

const optionOf = ({ provider, model }: ModelChoice) => `${provider}/${model}`;

/**
 * 「モデルを選択」: what each provider with a key here offers now. A provider
 * that does not answer leaves the chosen model as it is.
 */
export function ModelSheet({
  userId,
  providers,
  choice,
  onPick,
  onManageKeys,
  onClose,
}: Readonly<{
  userId: string;
  providers: readonly Provider[];
  choice: ModelChoice | null;
  onPick: (choice: ModelChoice) => void;
  /** Leads to the keys; to one provider's when that key was refused. */
  onManageKeys: (provider?: Provider) => void;
  onClose: () => void;
}>) {
  const [listing, setListing] = useState<Listing | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [chosen, setChosen] = useState(choice);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `attempt` asks again
  useEffect(() => {
    const controller = new AbortController();
    setListing(null);
    void listChoices(userId, providers, controller.signal).then((listed) => {
      if (!controller.signal.aborted) setListing(listed);
    });
    return () => controller.abort();
  }, [userId, providers, attempt]);

  return (
    <SheetDialog title="モデルを選択" onClose={onClose}>
      <div className="flex flex-col gap-md">
        {listing === null ? (
          <LoadingRow label="モデルを読み込んでいます…" />
        ) : (
          <>
            {listing.failures.map(({ provider, error }) => (
              <InlineAlert
                key={provider}
                retry={
                  error.kind === "invalidKey"
                    ? {
                        label: "キーを再登録",
                        onRetry: () => onManageKeys(provider),
                      }
                    : {
                        label: "再試行",
                        onRetry: () => setAttempt((count) => count + 1),
                      }
                }
              >
                {error.kind === "invalidResponse"
                  ? `${Provider.displayName(provider)}のモデルを読み取れませんでした。`
                  : providerErrorMessage(provider, error)}
              </InlineAlert>
            ))}
            {listing.choices.length === 0 && listing.failures.length === 0 ? (
              <p className="text-body font-medium text-muted">
                会話に使えるモデルがありません。
              </p>
            ) : null}
            <OptionList
              label="モデル"
              options={listing.choices.map((option) => ({
                value: optionOf(option),
                label: `${Provider.displayName(option.provider)} / ${option.model}`,
                icon: "chat",
              }))}
              value={chosen === null ? null : optionOf(chosen)}
              checked
              onChange={(value) => {
                const picked = listing.choices.find(
                  (option) => optionOf(option) === value,
                );
                if (picked !== undefined) setChosen(picked);
              }}
            />
            <Button
              variant="primary"
              disabled={chosen === null || listing.choices.length === 0}
              onClick={() => {
                if (chosen !== null) onPick(chosen);
              }}
            >
              適用する
            </Button>
          </>
        )}
        <div>
          <Button variant="text-sm" onClick={() => onManageKeys()}>
            <ArrowText>このブラウザの API キーを管理</ArrowText>
          </Button>
        </div>
      </div>
    </SheetDialog>
  );
}
