"use client";

import { Provider } from "@repo/core/domain/bot/valueObject";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { KeyRegistrationForm } from "./KeyRegistrationForm";

/** 「API キーを管理」: which providers have a key in this browser, and a new one. */
export function KeySheet({
  userId,
  registered,
  provider,
  onRegistered,
  onClose,
}: Readonly<{
  userId: string;
  registered: readonly Provider[];
  /** The provider whose key has to be entered again. */
  provider?: Provider | undefined;
  onRegistered: (provider: Provider) => void;
  onClose: () => void;
}>) {
  return (
    <SheetDialog title="API キーを管理" onClose={onClose}>
      <dl className="mb-xl flex flex-col gap-sm font-base text-body">
        {Provider.names.map((name) => (
          <div key={name} className="flex items-center justify-between">
            <dt className="font-medium text-ink">
              {Provider.displayName(name)}
            </dt>
            <dd className="font-regular text-muted">
              {registered.includes(name) ? "登録済み" : "未登録"}
            </dd>
          </div>
        ))}
      </dl>
      <KeyRegistrationForm
        userId={userId}
        initialProvider={provider}
        registered={registered}
        submitLabel="確認して登録"
        onRegistered={onRegistered}
      />
    </SheetDialog>
  );
}
