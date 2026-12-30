import type { AiClientConnectionView } from "@repo/core/application/identity/view";

/** What P-03 and P-13 call each kind of connection. */
export const CONNECTION_KIND_LABELS: Readonly<
  Record<AiClientConnectionView["kind"], string>
> = {
  oauth: "外部クライアント",
  bot: "bot",
};
