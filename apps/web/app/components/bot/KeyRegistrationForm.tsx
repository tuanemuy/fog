"use client";

import { Provider } from "@repo/core/domain/bot/valueObject";
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { InlineAlert } from "@/components/ui/InlineAlert";
import { PasswordField } from "@/components/ui/PasswordField";
import { useFocusKept } from "@/components/ui/useFocusKept";
import { browserApiKeyStore } from "@/presentation/bot/apiKeyStore";
import {
  type KeyRegistration,
  registerApiKey,
} from "@/presentation/bot/keyRegistration";
import { LLM_PROVIDER_CLIENTS } from "@/presentation/bot/providers";
import { providerErrorMessage, providerName } from "./labels";

export const KEY_STORAGE_NOTE =
  "キーはこのブラウザだけに保存されます。共用端末では使い終わったらログアウトしてください。";

type Refusal = Extract<KeyRegistration, { ok: false }>["reason"];

/** Whether another key is what helps, and so belongs to the field. */
const isOfKey = (reason: Refusal) =>
  reason.kind === "invalidInput" ||
  (reason.kind === "provider" && reason.error.kind === "invalidKey");

function refusalMessage(provider: Provider, reason: Refusal): string {
  switch (reason.kind) {
    case "invalidInput":
      return "APIキーに空白や改行が入っています。入力し直してください。";
    case "notConsented":
      return "APIキーは登録されていません。";
    case "noUsableModel":
      return "会話に使えるモデルがありません。";
    case "notStored":
      return "このブラウザにAPIキーを保存できませんでした。";
    case "provider":
      switch (reason.error.kind) {
        case "network":
          return "通信エラーでモデルを取得できませんでした。";
        case "invalidResponse":
          return `${providerName(provider)}の応答を読み取れませんでした。`;
        default:
          return providerErrorMessage(provider, reason.error);
      }
  }
}

export type KeyRegistrationFormProps = Readonly<{
  userId: string;
  initialProvider?: Provider | undefined;
  /** The providers that have a key here already. */
  registered: readonly Provider[];
  submitLabel: string;
  /** Beside the submit, for a form with a way out of its own. */
  cancel?: ReactNode;
  onRegistered: (provider: Provider) => void;
}>;

/**
 * A provider and its key. The provider answers for the key before it is kept,
 * and before the first request to a provider the user agrees to what is sent
 * there. The key goes to that provider and this browser's storage only.
 */
export function KeyRegistrationForm({
  userId,
  initialProvider = "anthropic",
  registered,
  submitLabel,
  cancel,
  onRegistered,
}: KeyRegistrationFormProps) {
  const [provider, setProvider] = useState<Provider>(initialProvider);
  const [rawKey, setRawKey] = useState("");
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [pending, setPending] = useState(false);
  const [asking, setAsking] = useState<Provider | null>(null);
  const answer = useRef<((agreed: boolean) => void) | null>(null);
  const leaving = useRef<AbortController | null>(null);
  const form = useFocusKept<HTMLFormElement>(pending);

  useEffect(() => {
    const controller = new AbortController();
    leaving.current = controller;
    return () => controller.abort();
  }, []);

  const settle = (agreed: boolean) => {
    setAsking(null);
    answer.current?.(agreed);
    answer.current = null;
  };

  const submit = async () => {
    const signal = leaving.current?.signal;
    if (pending || rawKey.trim() === "" || signal === undefined) return;
    setPending(true);
    setRefusal(null);
    const registration = await registerApiKey({
      userId,
      rawKey,
      client: LLM_PROVIDER_CLIENTS[provider],
      store: browserApiKeyStore,
      askConsent: (asked) =>
        new Promise((resolve) => {
          setAsking(asked);
          answer.current = (agreed) =>
            resolve(
              agreed ? { provider: asked, consentedAt: new Date() } : null,
            );
        }),
      signal,
    });
    if (signal.aborted) return;
    setPending(false);
    if (registration.ok) {
      setRawKey("");
      onRegistered(provider);
    } else {
      setRefusal(registration.reason);
    }
  };

  const message = refusal === null ? null : refusalMessage(provider, refusal);
  const ofKey = refusal !== null && isOfKey(refusal);

  return (
    <form
      ref={form}
      tabIndex={-1}
      noValidate
      aria-label="API キーの登録"
      aria-busy={pending}
      className="flex flex-1 flex-col gap-xl font-base outline-none"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        void submit();
      }}
    >
      <fieldset className="min-w-[0]" disabled={pending}>
        <legend className="text-section font-medium text-ink">
          プロバイダ
        </legend>
        <div className="mt-md flex flex-wrap gap-sm">
          {Provider.names.map((name) => (
            <Button
              key={name}
              variant={name === provider ? "chip-current" : "chip"}
              aria-pressed={name === provider}
              onClick={() => {
                setProvider(name);
                setRefusal(null);
              }}
            >
              {Provider.displayName(name)}
            </Button>
          ))}
        </div>
      </fieldset>
      <PasswordField
        label="API キー"
        secretName="API キー"
        name="api-key"
        autoComplete="off"
        helper={
          registered.includes(provider)
            ? `${Provider.displayName(provider)}のキーは登録済みです。新しいキーを登録すると置き換わります。`
            : KEY_STORAGE_NOTE
        }
        error={ofKey ? message : null}
        value={rawKey}
        readOnly={pending}
        onChange={(event) => {
          setRawKey(event.target.value);
          setRefusal(null);
        }}
      />
      {message === null || ofKey ? null : <InlineAlert>{message}</InlineAlert>}
      <div
        className={`mt-auto grid gap-sm ${cancel === undefined ? "" : "grid-cols-2"}`}
      >
        {cancel}
        <Button
          variant="primary"
          type="submit"
          disabled={pending || rawKey.trim() === ""}
          busy={pending}
        >
          {pending ? "確認しています…" : submitLabel}
        </Button>
      </div>
      <ConfirmDialog
        open={asking !== null}
        title="外部送信への同意"
        description={
          asking === null
            ? ""
            : `会話の内容と、回答に必要なメモやドキュメントを${Provider.displayName(asking)}に送信します。`
        }
        cancelLabel="同意しない"
        confirmLabel="同意して続ける"
        pendingLabel="確認しています…"
        onConfirm={() => settle(true)}
        onCancel={() => settle(false)}
      >
        <p className="text-control font-regular text-muted">
          このブラウザで初めて使うプロバイダごとに確認します。
        </p>
      </ConfirmDialog>
    </form>
  );
}
