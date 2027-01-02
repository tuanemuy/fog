import type { ModelName, Provider } from "@repo/core/domain/bot/valueObject";

type ModelFamily = Readonly<{
  provider: Provider;
  pattern: RegExp;
  /** Tokens of input a request may hold. */
  contextLimit: number;
}>;

/**
 * The models a conversation may use: families that take tools, each with its
 * context limit. The sources are in `docs/runtime_cloudflare.md` 13.1.
 *
 * A Gemini 3 function call has a thought signature to be sent back with it,
 * which a conversation does not store, so Gemini 3 and later are left out.
 */
const MODEL_FAMILIES: readonly ModelFamily[] = [
  {
    provider: "anthropic",
    pattern: /^claude-(fable-5(-[12])?|opus-(4-[678]|5(-[56])?))$/,
    contextLimit: 1_000_000,
  },
  {
    provider: "anthropic",
    pattern: /^claude-(sonnet-(4-6|5(-[56])?)|haiku-5-5)$/,
    contextLimit: 1_000_000,
  },
  {
    provider: "anthropic",
    pattern: /^claude-haiku-4-5(-\d{8})?$/,
    contextLimit: 200_000,
  },
  {
    provider: "openai",
    pattern:
      /^gpt-(5\.5|5\.6-(luna|sol|terra)|6-(astra|luna|sol)|6\.1-(sol|terra)|6\.2-(astra|sol)|6\.3-astra)(-\d{4}-\d{2}-\d{2})?$/,
    contextLimit: 272_000,
  },
  {
    provider: "google",
    pattern: /^gemini-2\.5-(pro|flash|flash-lite)$/,
    contextLimit: 1_048_576,
  },
];

/** `null` for a model that is not on the list. */
export function contextLimitOf(
  provider: Provider,
  model: ModelName,
): number | null {
  return (
    MODEL_FAMILIES.find(
      (family) => family.provider === provider && family.pattern.test(model),
    )?.contextLimit ?? null
  );
}

export function isAllowedModel(provider: Provider, model: ModelName): boolean {
  return contextLimitOf(provider, model) !== null;
}
