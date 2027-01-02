import type { ServerEnv } from "@repo/core/application/di/serverCloudflare";
import { describe, expect, it, vi } from "vitest";
import server from "../server.cloudflare";

const PAGE_HEADERS = { "content-type": "text/html; charset=utf-8" };

vi.mock("@tanstack/react-start/server-entry", () => ({
  default: {
    fetch: async (request: Request) =>
      new Response(new URL(request.url).pathname, { headers: PAGE_HEADERS }),
  },
}));
vi.mock("@repo/core/application/di/serverCloudflare", () => ({
  readRequestServerConfig: () => ({ appUrl: "https://fog.example" }),
  createRequestContainer: () => ({}),
  createAiRuntime: () => ({}),
}));

describe("the request Worker", () => {
  it.each(["/", "/bot", "/bot/c1", "/login", "/settings"])(
    "holds the page at %s to the connect policy",
    async (path) => {
      const response = await server.fetch(
        new Request(`https://fog.example${path}`),
        {} as ServerEnv,
      );
      expect(await response.text()).toBe(path);
      expect(response.headers.get("content-security-policy")).toMatch(
        /^connect-src 'self' https:/,
      );
    },
  );
});
