import { describe, expect, it } from "vitest";
import { ApiKey } from "../apiKey";

const parsed = (raw: string) => {
  const key = ApiKey.parse(raw);
  if (key === null) throw new Error("not a key");
  return key;
};

describe("ApiKey", () => {
  it("takes a key without the white space around it", () => {
    expect(parsed(" sk-ant-secret\n").reveal()).toBe("sk-ant-secret");
  });

  it.each(["", " \n", "sk ant", "sk\tant"])("refuses %j", (raw) => {
    expect(ApiKey.parse(raw)).toBeNull();
  });

  it("gives its characters to nothing but reveal", () => {
    const key = parsed("sk-ant-secret");
    expect([
      `${key}`,
      String(key),
      JSON.stringify({ key }),
      JSON.stringify(Object.entries(key)),
    ]).toEqual(["[ApiKey]", "[ApiKey]", '{"key":"[ApiKey]"}', "[]"]);
  });
});
