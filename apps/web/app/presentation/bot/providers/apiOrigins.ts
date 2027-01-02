import type { Provider } from "@repo/core/domain/bot/valueObject";

export const ANTHROPIC_API_ORIGIN = "https://api.anthropic.com";
export const OPENAI_API_ORIGIN = "https://api.openai.com";
export const GOOGLE_API_ORIGIN = "https://generativelanguage.googleapis.com";

/** Where a page may connect besides its own origin; the CSP is built from this. */
export const PROVIDER_API_ORIGINS: Readonly<Record<Provider, string>> = {
  anthropic: ANTHROPIC_API_ORIGIN,
  openai: OPENAI_API_ORIGIN,
  google: GOOGLE_API_ORIGIN,
};
