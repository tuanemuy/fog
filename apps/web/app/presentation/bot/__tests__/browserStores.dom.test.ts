import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiKey } from "../apiKey";
import { browserApiKeyStore as keys } from "../apiKeyStore";
import { initialModelChoice } from "../modelChoice";
import { browserModelPreferenceStore as preferences } from "../modelPreferenceStore";
import { botMessage, userMessage } from "./messages";
import { choiceOf, M1, M2 } from "./sessionScreen";

const keyOf = (raw: string) => {
  const key = ApiKey.parse(raw);
  if (key === null) throw new Error("not a key");
  return key;
};

const AT = new Date("2026-06-18T01:24:00.000Z");
const register = (
  userId: string,
  provider: "anthropic" | "openai",
  raw = `sk-${userId}-${provider}`,
) => keys.put(userId, keyOf(raw), { provider, consentedAt: AT });

const read = async (userId: string, provider: "anthropic" | "openai") =>
  (await keys.get(userId, provider))?.reveal() ?? null;

beforeEach(() => window.localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("browserApiKeyStore", () => {
  it("keeps one key and its consent for a user and a provider", async () => {
    await register("u", "anthropic", "k1");
    await register("u", "anthropic", "k2");
    expect(await read("u", "anthropic")).toBe("k2");
    expect(JSON.stringify(window.localStorage)).not.toContain("k1");
    expect(await keys.getConsent("u", "anthropic")).toEqual({
      provider: "anthropic",
      consentedAt: AT,
    });
    expect(await keys.listProviders("u")).toEqual(["anthropic"]);
  });

  it("does not answer with another user's key", async () => {
    await register("u", "anthropic");
    expect(await read("v", "anthropic")).toBeNull();
    expect(await keys.getConsent("v", "anthropic")).toBeNull();
    expect(await keys.listProviders("v")).toEqual([]);
  });

  it("clears every key of one user and of no other", async () => {
    await register("u", "anthropic");
    await register("u", "openai");
    await register("v", "anthropic");
    await keys.clearUser("u");
    expect(await keys.listProviders("u")).toEqual([]);
    expect(await keys.listProviders("v")).toEqual(["anthropic"]);
  });

  it("rejects a key that the browser refuses to store", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    await expect(register("u", "anthropic")).rejects.toThrow();
  });

  it.each([
    "{",
    "null",
    '{"key":"k"}',
    '{"key":" ","consentedAt":"2026-06-18T01:24:00.000Z"}',
    '{"key":"k","consentedAt":"いつか"}',
  ])("holds no key in a record it cannot read: %s", async (record) => {
    window.localStorage.setItem("fog.bot-key.u.anthropic", record);
    expect(await read("u", "anthropic")).toBeNull();
    expect(await keys.listProviders("u")).toEqual([]);
  });

  it("holds no key where reading is refused", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    expect(await read("u", "anthropic")).toBeNull();
  });
});

describe("browserModelPreferenceStore", () => {
  it("keeps the last pick by user and forgets it on clearUser", async () => {
    await preferences.put("u", M1.provider, M1.model);
    await preferences.put("u", M2.provider, M2.model);
    expect(await preferences.get("u")).toEqual(M2);
    expect(await preferences.get("v")).toBeNull();
    await preferences.clearUser("u");
    expect(await preferences.get("u")).toBeNull();
  });

  it.each([
    "{",
    '{"provider":"anthropic"}',
    '{"provider":"unknown","model":"m"}',
    '{"provider":"anthropic","model":""}',
  ])("holds nothing in a record it cannot read: %s", async (record) => {
    window.localStorage.setItem("fog.bot-model.u", record);
    expect(await preferences.get("u")).toBeNull();
  });

  it("goes on where the browser refuses storage", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    await expect(
      preferences.put("u", M1.provider, M1.model),
    ).resolves.toBeUndefined();
  });
});

describe("initialModelChoice", () => {
  const choose = (messages: Parameters<typeof botMessage>[3][] | null) =>
    initialModelChoice({
      userId: "u",
      messages:
        messages === null
          ? []
          : [
              userMessage(1, "質問"),
              ...messages.map((made, index) =>
                botMessage(index + 2, "", [], made),
              ),
            ],
      keys,
      preferences,
    });

  it("takes the last bot message's model, and the last pick without one", async () => {
    await register("u", "anthropic");
    await register("u", "openai");
    await preferences.put("u", M2.provider, M2.model);
    expect(await choose(null)).toEqual(M2);
    expect(await choose([])).toEqual(M2);
    expect(await choose([M2, M1])).toEqual(M1);
    expect(await choose(null)).toEqual(M2);
  });

  it("chooses none without a key of its provider, and does once there is one", async () => {
    await register("u", "openai");
    expect(await choose([M1])).toBeNull();
    await register("u", "anthropic");
    expect(await choose([M1])).toEqual(M1);
    expect(await choose(null)).toBeNull();
  });

  it.each([
    choiceOf("anthropic", "claude-3-opus-20240229"),
    { provider: "retired", model: "model" },
  ])("chooses none for a model off the list: %j", async (made) => {
    await register("u", "anthropic");
    expect(await choose([made])).toBeNull();
  });

  it("forgets the pick and the keys together on logging out", async () => {
    await register("u", "anthropic");
    await preferences.put("u", M1.provider, M1.model);
    await Promise.all([keys.clearUser("u"), preferences.clearUser("u")]);
    await register("v", "anthropic");
    await register("u", "anthropic");
    expect(await preferences.get("v")).toBeNull();
    expect(await choose(null)).toBeNull();
  });
});
