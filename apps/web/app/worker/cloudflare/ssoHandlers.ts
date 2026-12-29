import {
  decodeDevCode,
  encodeDevCode,
} from "@repo/core/adapters/sso/devStubSsoProvider";
import type { SsoStatePayload } from "@repo/core/adapters/webcrypto/ssoStateCodec";
import {
  createRequestContainer,
  createSsoRuntime,
  readRequestServerConfig,
  type ServerEnv,
  type SsoRuntime,
} from "@repo/core/application/di/serverCloudflare";
import type { RequestContainer } from "@repo/core/application/di/types";
import {
  isConflictError,
  isValidationError,
} from "@repo/core/application/errors";
import {
  DEFAULT_REDIRECT_PATH,
  toSafeRedirect,
  withAccountCreated,
} from "@/presentation/redirectSearch";
import { readCookie, readSessionUserId } from "@/presentation/requestSession";
import { buildSessionCookie } from "@/presentation/sessionCookie";

export const SSO_STATE_COOKIE_NAME = "fog_sso_state";
const SSO_STATE_COOKIE_MAX_AGE_SECONDS = 600;
const SSO_PATH = /^\/auth\/sso\/([a-z]+)\/(start|callback)$/;
const DEV_PATH = /^\/__dev\/sso\/([a-z]+)\/authorize$/;

/** `sso_error` values the screens render (P-01 / P-02 / P-13). */
export type SsoErrorCode =
  | "email_registered"
  | "already_used"
  | "unverified"
  | "failed";

export function isSsoRoute(pathname: string): boolean {
  return SSO_PATH.test(pathname) || DEV_PATH.test(pathname);
}

/**
 * The bare SSO handlers (design D-07). They run outside TanStack, so
 * every outcome travels as a redirect with a query parameter (△-6):
 * `start` signs the state, pins it in a cookie and bounces to the
 * provider; `callback` checks cookie and signature, exchanges the code,
 * runs the usecase and starts the session; the `__dev` page is the stub
 * provider's consent screen and exists only with `SSO_DEV_STUB="true"`.
 */
export async function handleSso(
  request: Request,
  env: ServerEnv,
): Promise<Response> {
  const url = new URL(request.url);
  const config = readRequestServerConfig(env);
  const container = createRequestContainer(config);
  const runtime = createSsoRuntime(env, config);
  const secure = new URL(config.appUrl).protocol === "https:";

  const dev = DEV_PATH.exec(url.pathname);
  if (dev !== null) {
    if (!runtime.devStubEnabled) return notFound();
    return handleDevAuthorize(request, url, dev[1] ?? "");
  }
  const match = SSO_PATH.exec(url.pathname);
  if (match === null) return notFound();
  const provider = match[1] ?? "";
  // A name with no adapter behind it is not a route, whatever the intent.
  if (!(runtime.providers as readonly string[]).includes(provider)) {
    return notFound();
  }
  if (match[2] === "start") {
    return handleStart(request, url, provider, container, runtime, secure);
  }
  return handleCallback(request, url, provider, container, runtime, secure);
}

function notFound(): Response {
  return new Response("Not found", { status: 404 });
}

function redirectTo(
  location: string,
  cookies: readonly string[] = [],
): Response {
  const headers = new Headers({ location });
  for (const cookie of cookies) headers.append("set-cookie", cookie);
  return new Response(null, { status: 302, headers });
}

/** The screen a link is started from and returns to (P-13). */
const LINK_PAGE = "/settings/login-methods";
const LINK_LOGIN = `/login?redirect=${encodeURIComponent(LINK_PAGE)}`;

/** A flow whose state is gone: neither its page nor its redirect is known. */
const LOST_FLOW = "/login?sso_error=failed";

/**
 * Where a flow that did not go through returns to: the page it started from,
 * with the redirect it carried, so another attempt still ends where the user
 * was going (P-14, a protected URL). With `error` the page says so — and a
 * link names its provider, for the retry — and without one it is the
 * provider-side cancel, which is not an error (P-01 「SSO中断: 初期状態に
 * 戻る」).
 */
function returnTarget(payload: SsoStatePayload, error?: SsoErrorCode): string {
  const url = new URL(payload.origin, "http://placeholder");
  if (payload.intent === "login" && payload.redirect !== null) {
    url.searchParams.set("redirect", payload.redirect);
  }
  if (error !== undefined) {
    url.searchParams.set("sso_error", error);
    if (payload.intent === "link") {
      url.searchParams.set("sso_provider", payload.provider);
    }
  }
  return `${url.pathname}${url.search}`;
}

function stateCookie(value: string | null, secure: boolean): string {
  const parts = [
    `${SSO_STATE_COOKIE_NAME}=${value === null ? "" : encodeURIComponent(value)}`,
    "Path=/auth/sso",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${value === null ? 0 : SSO_STATE_COOKIE_MAX_AGE_SECONDS}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

async function handleStart(
  request: Request,
  url: URL,
  provider: string,
  container: RequestContainer,
  runtime: SsoRuntime,
  secure: boolean,
): Promise<Response> {
  const intent = url.searchParams.get("intent") === "link" ? "link" : "login";
  const origin =
    intent === "link"
      ? LINK_PAGE
      : url.searchParams.get("from") === "signup"
        ? "/signup"
        : "/login";
  let userId: string | null = null;
  if (intent === "link") {
    userId = await readSessionUserId(request, container);
    if (userId === null) {
      return redirectTo(LINK_LOGIN);
    }
  }
  const payload: SsoStatePayload = {
    provider,
    intent,
    redirect:
      toSafeRedirect(url.searchParams.get("redirect") ?? undefined) ?? null,
    origin,
    userId,
  };
  let location: string;
  try {
    const state = await runtime.stateCodec.issue(
      payload,
      container.clock.now(),
    );
    location = runtime.provider.buildAuthorizationUrl(
      // The value object is rebuilt by the usecase; here the name only
      // selects the adapter, and an unknown one is refused by it.
      provider as Parameters<typeof runtime.provider.buildAuthorizationUrl>[0],
      state,
    );
    return redirectTo(location, [stateCookie(state, secure)]);
  } catch (error) {
    container.logger.error("SSO start failed", {
      provider,
      cause: error instanceof Error ? error.name : "unknown",
    });
    return redirectTo(returnTarget(payload, "failed"));
  }
}

async function handleCallback(
  request: Request,
  url: URL,
  provider: string,
  container: RequestContainer,
  runtime: SsoRuntime,
  secure: boolean,
): Promise<Response> {
  const clear = stateCookie(null, secure);
  const presented = url.searchParams.get("state") ?? "";
  const pinned = readCookie(request, SSO_STATE_COOKIE_NAME);
  const payload =
    pinned !== null && pinned === presented
      ? await runtime.stateCodec.verify(presented, container.clock.now())
      : null;
  if (payload === null || payload.provider !== provider) {
    return redirectTo(LOST_FLOW, [clear]);
  }
  const providerError = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  if (providerError !== null || code === null) {
    return redirectTo(returnTarget(payload), [clear]);
  }
  try {
    const assertion = await runtime.provider.exchangeCode(
      provider as Parameters<typeof runtime.provider.exchangeCode>[0],
      code,
    );
    if (assertion === "cancelled") {
      return redirectTo(returnTarget(payload), [clear]);
    }
    if (payload.intent === "link") {
      const userId = await readSessionUserId(request, container);
      if (userId === null || userId !== payload.userId) {
        return redirectTo(LINK_LOGIN, [clear]);
      }
      const { linkSsoCredential } = await import(
        "@repo/core/application/identity/linkSsoCredential"
      );
      await linkSsoCredential({
        container,
        input: {
          userId,
          provider,
          providerSubject: assertion.providerSubject,
        },
      });
      return redirectTo(`${LINK_PAGE}?sso=linked`, [clear]);
    }
    const { registerOrLoginWithSso } = await import(
      "@repo/core/application/identity/registerOrLoginWithSso"
    );
    const { userId, isNewUser } = await registerOrLoginWithSso({
      container,
      input: {
        provider,
        providerSubject: assertion.providerSubject,
        email: assertion.email,
      },
    });
    const account = await container.identityGateway.readAccountState(userId);
    if (account === null) {
      return redirectTo(returnTarget(payload, "failed"), [clear]);
    }
    const token = await container.sessionCodec.issue(
      userId,
      account.sessionEpoch,
      container.clock.now(),
    );
    const target = payload.redirect ?? DEFAULT_REDIRECT_PATH;
    return redirectTo(isNewUser ? withAccountCreated(target) : target, [
      clear,
      buildSessionCookie(token, { secure }),
    ]);
  } catch (error) {
    return redirectTo(returnTarget(payload, classifyFailure(error)), [clear]);
  }
}

function classifyFailure(error: unknown): SsoErrorCode {
  if (isConflictError(error)) {
    if (error.code === "EMAIL_ALREADY_REGISTERED") return "email_registered";
    return "already_used";
  }
  if (isValidationError(error) && error.code === "SSO_EMAIL_UNVERIFIED") {
    return "unverified";
  }
  return "failed";
}

/** The stub provider's consent page: a subject and an address, 許可 or キャンセル. */
async function handleDevAuthorize(
  request: Request,
  url: URL,
  provider: string,
): Promise<Response> {
  const state = url.searchParams.get("state") ?? "";
  const callback = new URL(`/auth/sso/${provider}/callback`, url.origin);
  callback.searchParams.set("state", state);
  if (request.method === "POST") {
    const form = await request.formData();
    if (form.get("decision") !== "allow") {
      callback.searchParams.set("error", "access_denied");
      return redirectTo(callback.toString());
    }
    const providerSubject = String(form.get("subject") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    if (providerSubject.length === 0 || email.length === 0) {
      return new Response(
        devPage(provider, state, "subject と email を入力してください"),
        {
          status: 400,
          headers: { "content-type": "text/html; charset=utf-8" },
        },
      );
    }
    const decoded = decodeDevCode(encodeDevCode({ providerSubject, email }));
    callback.searchParams.set(
      "code",
      encodeDevCode(decoded ?? { providerSubject, email }),
    );
    return redirectTo(callback.toString());
  }
  return new Response(devPage(provider, state, null), {
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function devPage(
  provider: string,
  state: string,
  error: string | null,
): string {
  return `<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><title>Dev SSO (${escapeHtml(provider)})</title>
<style>body{font-family:system-ui;max-width:28rem;margin:4rem auto;padding:0 1rem}label{display:block;margin:.75rem 0 .25rem}input{width:100%;padding:.5rem}button{margin:1rem .5rem 0 0;padding:.5rem 1rem}.err{color:#b00}</style>
</head><body>
<h1>開発用 SSO スタブ（${escapeHtml(provider)}）</h1>
<p>本物の IdP の代わりです。subject と email を入力して「許可」を押すと、その主体としてコールバックされます。</p>
${error === null ? "" : `<p class="err" role="alert">${escapeHtml(error)}</p>`}
<form method="post">
<input type="hidden" name="state" value="${escapeHtml(state)}">
<label for="subject">subject</label><input id="subject" name="subject" value="dev-subject-1" required>
<label for="email">email</label><input id="email" name="email" type="email" value="sso-user@example.com" required>
<button type="submit" name="decision" value="allow">許可</button>
<button type="submit" name="decision" value="deny">キャンセル</button>
</form></body></html>`;
}
