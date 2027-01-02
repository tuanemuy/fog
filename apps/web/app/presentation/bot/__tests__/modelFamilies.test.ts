import { ModelName, type Provider } from "@repo/core/domain/bot/valueObject";
import { describe, expect, it } from "vitest";
import { contextLimitOf, isAllowedModel } from "../modelFamilies";

describe("the models a conversation may use", () => {
  it.each<[Provider, string, number]>([
    ["anthropic", "claude-fable-5", 1_000_000],
    ["anthropic", "claude-fable-5-2", 1_000_000],
    ["anthropic", "claude-opus-4-6", 1_000_000],
    ["anthropic", "claude-opus-5-6", 1_000_000],
    ["anthropic", "claude-sonnet-4-6", 1_000_000],
    ["anthropic", "claude-sonnet-5", 1_000_000],
    ["anthropic", "claude-haiku-5-5", 1_000_000],
    ["anthropic", "claude-haiku-4-5", 200_000],
    ["anthropic", "claude-haiku-4-5-20251001", 200_000],
    ["openai", "gpt-5.5", 272_000],
    ["openai", "gpt-5.5-2026-04-23", 272_000],
    ["openai", "gpt-5.6-luna", 272_000],
    ["openai", "gpt-5.6-sol", 272_000],
    ["openai", "gpt-5.6-terra", 272_000],
    ["openai", "gpt-6-astra", 272_000],
    ["openai", "gpt-6-luna", 272_000],
    ["openai", "gpt-6-sol", 272_000],
    ["openai", "gpt-6.1-sol", 272_000],
    ["openai", "gpt-6.1-terra", 272_000],
    ["openai", "gpt-6.2-astra", 272_000],
    ["openai", "gpt-6.2-sol", 272_000],
    ["openai", "gpt-6.3-astra", 272_000],
    ["google", "gemini-2.5-pro", 1_048_576],
    ["google", "gemini-2.5-flash-lite", 1_048_576],
  ])("%s %s takes %i tokens", (provider, name, limit) => {
    const model = ModelName.create(name);
    expect(contextLimitOf(provider, model)).toBe(limit);
    expect(isAllowedModel(provider, model)).toBe(true);
  });

  it.each<[Provider, string]>([
    ["anthropic", "claude-opus-4-5"],
    ["anthropic", "claude-mythos-5"],
    ["anthropic", "claude-opus-5-6-preview"],
    ["anthropic", "my-claude-opus-5"],
    ["openai", "gpt-4o"],
    ["openai", "gpt-5.4"],
    ["openai", "gpt-5.5-mini"],
    ["openai", "gpt-5.6"],
    ["openai", "gpt-6-terra"],
    ["openai", "gpt-6.3-sol"],
    ["openai", "gpt-image-1"],
    ["openai", "text-embedding-3-large"],
    ["google", "gemini-3-pro-preview"],
    ["google", "gemini-2.5-flash-image"],
    ["google", "models/gemini-2.5-pro"],
    // A model belongs to its own provider alone.
    ["openai", "claude-opus-5"],
    ["anthropic", "gemini-2.5-pro"],
  ])("%s %s is not among them", (provider, name) => {
    const model = ModelName.create(name);
    expect(contextLimitOf(provider, model)).toBeNull();
    expect(isAllowedModel(provider, model)).toBe(false);
  });
});
