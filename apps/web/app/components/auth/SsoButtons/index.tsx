import { ButtonAnchor } from "@/components/ui/ButtonAnchor";
import type { SsoErrorCode } from "../schema";

const PROVIDER_NAMES: Readonly<Record<string, string>> = {
  google: "Google",
  apple: "Apple",
};

/** The provider as the screens name it: 「Google」 for `google`. */
export function providerName(provider: string): string {
  return PROVIDER_NAMES[provider] ?? provider;
}

/** 「Google で続行」 on login, 「Google で登録」 on signup. */
export function ssoButtonLabel(
  provider: string,
  mode: "login" | "signup",
): string {
  return `${providerName(provider)} で${mode === "signup" ? "登録" : "続行"}`;
}

/** `/auth/sso/:provider/start` with the page it started from and the return path. */
export function ssoStartHref(
  provider: string,
  from: "login" | "signup",
  redirectTo: string | undefined,
): string {
  const params = new URLSearchParams();
  if (from === "signup") params.set("from", "signup");
  if (redirectTo !== undefined) params.set("redirect", redirectTo);
  const query = params.toString();
  return `/auth/sso/${provider}/start${query.length > 0 ? `?${query}` : ""}`;
}

/** The wording of a `?sso_error=` the bare handler redirected with (P-01 / P-02). */
export function renderSsoError(code: SsoErrorCode): string {
  switch (code) {
    case "email_registered":
    case "already_used":
      return "このアカウントまたはメールアドレスはすでに登録されています。パスワードでログインしてください。";
    case "unverified":
      return "外部アカウントのメールアドレスが確認されていません。";
    case "failed":
      return "外部サービスでの認証に失敗しました。";
  }
}

/**
 * The SSO half of P-01 / P-02: a white button per provider under 「または」.
 * They are `ButtonAnchor`s, because the round trip is a redirect chain the
 * bare handler owns — neither a server function nor a route the router
 * serves. Drawn from `AppConfig.ssoProviders` — only a provider with an
 * adapter is offered — and absent altogether when none is configured.
 */
export function SsoButtons({
  mode,
  redirectTo,
  providers,
  dense,
}: {
  mode: "login" | "signup";
  redirectTo: string | undefined;
  providers: readonly string[];
  /** Closes up on a narrow screen, with the form above it. */
  dense: boolean;
}) {
  if (providers.length === 0) return null;
  return (
    <>
      <p
        className={`flex items-center gap-md text-caption font-medium text-muted lg:my-xl ${dense ? "my-lg" : "my-xl"}`}
        aria-hidden="true"
      >
        <span className="flex-1 border-t border-line" />
        または
        <span className="flex-1 border-t border-line" />
      </p>
      <nav
        className="grid auto-cols-fr grid-flow-col gap-md"
        aria-label="外部アカウント"
      >
        {providers.map((provider) => (
          <ButtonAnchor
            key={provider}
            variant="secondary"
            href={ssoStartHref(provider, mode, redirectTo)}
          >
            {ssoButtonLabel(provider, mode)}
          </ButtonAnchor>
        ))}
      </nav>
    </>
  );
}
