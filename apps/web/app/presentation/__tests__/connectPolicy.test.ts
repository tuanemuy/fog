import { describe, expect, it } from "vitest";
import { LLM_PROVIDER_CLIENTS } from "../bot/providers";
import { withConnectPolicy } from "../connectPolicy";

const html = (init: ResponseInit = {}) =>
  new Response("<!doctype html>", {
    ...init,
    headers: { "content-type": "text/html; charset=utf-8", ...init.headers },
  });

const policyOf = (response: Response) =>
  response.headers.get("content-security-policy");

describe("withConnectPolicy", () => {
  it("lets a page connect to fog and every registered provider, and nowhere else", () => {
    const origins = Object.values(LLM_PROVIDER_CLIENTS).map(
      ({ apiOrigin }) => apiOrigin,
    );

    expect(origins).toHaveLength(3);
    expect(policyOf(withConnectPolicy(html()))).toBe(
      `connect-src 'self' ${origins.join(" ")}`,
    );
  });

  it("keeps the page's status, headers and body", async () => {
    const response = withConnectPolicy(
      html({ status: 404, headers: { "set-cookie": "a=b" } }),
    );

    expect(response.status).toBe(404);
    expect(response.headers.get("set-cookie")).toBe("a=b");
    expect(await response.text()).toBe("<!doctype html>");
  });

  it("adds to a policy the page already has", () => {
    const response = withConnectPolicy(
      html({ headers: { "content-security-policy": "default-src 'none'" } }),
    );

    expect(policyOf(response)).toMatch(/^default-src 'none', connect-src /);
  });

  it("leaves a response that is no page as it is", () => {
    const response = Response.json({});

    expect(withConnectPolicy(response)).toBe(response);
    expect(policyOf(response)).toBeNull();
    expect(withConnectPolicy(new Response(null, { status: 304 })).status).toBe(
      304,
    );
  });
});
