import { ModelName, type Provider } from "@repo/core/domain/bot/valueObject";
import { describe, expect, it } from "vitest";
import type { ApiKey } from "../apiKey";
import type { ApiKeyStore, ProviderDataConsent } from "../apiKeyStore";
import { listUsableModels, registerApiKey } from "../keyRegistration";
import type { ListModelsResult } from "../llmProviderClient";
import { ScriptedProviders } from "./sessionScreen";

const AT = new Date("2026-06-18T01:24:00.000Z");

const memoryStore = () => {
  const kept = new Map<
    Provider,
    { key: ApiKey; consent: ProviderDataConsent }
  >();
  const store: ApiKeyStore = {
    get: async (_, provider) => kept.get(provider)?.key ?? null,
    listProviders: async () => [...kept.keys()],
    getConsent: async (_, provider) => kept.get(provider)?.consent ?? null,
    put: async (_, key, consent) => {
      kept.set(consent.provider, { key, consent });
    },
    clearUser: async () => kept.clear(),
  };
  return store;
};

const models = (...names: readonly string[]): ListModelsResult => ({
  ok: true,
  models: names.map(ModelName.create),
});

const setUp = (listed: ListModelsResult, consents = true) => {
  const providers = new ScriptedProviders();
  providers.models = listed;
  const store = memoryStore();
  const asked: Provider[] = [];
  return {
    providers,
    store,
    asked,
    register: (rawKey: string, provider: Provider = "anthropic") =>
      registerApiKey({
        userId: "u",
        rawKey,
        client: providers.client(provider),
        store,
        askConsent: async (which) => {
          asked.push(which);
          return consents ? { provider: which, consentedAt: AT } : null;
        },
        signal: new AbortController().signal,
      }),
  };
};

const USABLE = models("claude-sonnet-5", "claude-3-opus-20240229");

describe("registerApiKey", () => {
  it("stores nothing without consent, and asks the provider nothing", async () => {
    const { providers, store, register } = setUp(USABLE, false);
    expect(await register("sk")).toEqual({
      ok: false,
      reason: { kind: "notConsented" },
    });
    expect(await store.get("u", "anthropic")).toBeNull();
    expect(providers.listed).toBe(0);
  });

  it.each(["", "  \n"])("refuses a blank key: %j", async (rawKey) => {
    const { providers, asked, register } = setUp(USABLE);
    expect(await register(rawKey)).toEqual({
      ok: false,
      reason: { kind: "invalidInput" },
    });
    expect(asked).toEqual([]);
    expect(providers.listed).toBe(0);
    expect(await register("sk")).toEqual({ ok: true });
  });

  it("stores the key with the consent, and does not ask again for the next one", async () => {
    const { store, asked, register } = setUp(USABLE);
    expect(await register("k1")).toEqual({ ok: true });
    expect(await register("k2")).toEqual({ ok: true });
    expect((await store.get("u", "anthropic"))?.reveal()).toBe("k2");
    expect(await store.getConsent("u", "anthropic")).toEqual({
      provider: "anthropic",
      consentedAt: AT,
    });
    expect(asked).toEqual(["anthropic"]);
  });

  it.each([
    [
      { ok: false, error: { kind: "invalidKey" } },
      { kind: "provider", error: { kind: "invalidKey" } },
    ],
    [models("claude-3-opus-20240229"), { kind: "noUsableModel" }],
  ] satisfies [ListModelsResult, unknown][])(
    "stores nothing when the provider answers %j",
    async (listed, reason) => {
      const { store, register } = setUp(listed);
      expect(await register("sk")).toEqual({ ok: false, reason });
      expect(await store.listProviders("u")).toEqual([]);
    },
  );

  it("tells when the browser does not store it", async () => {
    const { store, register } = setUp(USABLE);
    store.put = async () => {
      throw new Error("full");
    };
    expect(await register("sk")).toEqual({
      ok: false,
      reason: { kind: "notStored" },
    });
  });
});

describe("listUsableModels", () => {
  it("offers only the models on the list", async () => {
    const { providers, store, register } = setUp(USABLE);
    await register("sk");
    const key = await store.get("u", "anthropic");
    if (key === null) throw new Error("no key");
    expect(
      await listUsableModels(
        providers.client("anthropic"),
        key,
        new AbortController().signal,
      ),
    ).toEqual(models("claude-sonnet-5"));
  });
});
