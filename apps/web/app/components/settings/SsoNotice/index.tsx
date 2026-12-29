"use client";

import { useRouter } from "@tanstack/react-router";
import { createContext, type ReactNode, useContext, useEffect } from "react";
import type { SsoErrorCode } from "@/components/auth/schema";
import { useToast } from "@/components/ui/Toast";

export const SSO_LINKED_MESSAGE = "連携しました";

/** The wording of a `?sso_error=` the link callback redirected to P-13 with. */
export function ssoLinkErrorMessage(ssoError: SsoErrorCode): string {
  switch (ssoError) {
    case "already_used":
      return "このアカウントは既に使われています。";
    case "email_registered":
    case "unverified":
    case "failed":
      return "外部サービスとの連携に失敗しました。";
  }
}

export type SsoLinkFailure = Readonly<{
  message: string;
  /** The provider to try again with; absent when trying again cannot help. */
  retryWith: string | undefined;
}>;

const LinkFailure = createContext<SsoLinkFailure | null>(null);

/**
 * The outcome of the SSO link the callback redirected to P-13 with. A link
 * that went through is a success, so it is a toast; one that did not belongs
 * to the link entry it was started from, so it is handed down to
 * `CredentialList`, which draws it over that entry (`useSsoLinkFailure`). The
 * list is inside the streamed fragment, which never sees the URL — hence the
 * context rather than a prop.
 */
export function SsoNotice({
  sso,
  ssoError,
  ssoProvider,
  children,
}: Readonly<{
  sso: "linked" | undefined;
  ssoError: SsoErrorCode | undefined;
  /** The provider the failed link was started with. */
  ssoProvider: string | undefined;
  children: ReactNode;
}>) {
  const router = useRouter();
  const toast = useToast();
  useEffect(() => {
    if (sso !== "linked") return;
    toast(SSO_LINKED_MESSAGE);
    // Said once: the URL would say it again on a reload.
    void router.navigate({
      to: "/settings/login-methods",
      search: {},
      replace: true,
    });
  }, [sso, toast, router]);
  return (
    <LinkFailure.Provider
      value={
        ssoError === undefined
          ? null
          : {
              message: ssoLinkErrorMessage(ssoError),
              retryWith: ssoError === "already_used" ? undefined : ssoProvider,
            }
      }
    >
      {children}
    </LinkFailure.Provider>
  );
}

/** The failed SSO link to show with the link entry; `null` outside P-13. */
export function useSsoLinkFailure(): SsoLinkFailure | null {
  return useContext(LinkFailure);
}
