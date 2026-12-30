"use client";

import type { ReactNode } from "react";
import { BrandLockup } from "@/components/layout/BrandLockup";
import { ReloadNotice } from "@/components/layout/ReloadNotice";
import { PageHeadingOwnerProvider } from "@/components/ui/PageHeading";
import { RouteError } from "@/components/ui/RouteError";
import { ToastProvider, ToastRegion } from "@/components/ui/Toast";

/**
 * The frame of the screens drawn without the app's navigation: one narrow
 * column on the canvas with the lockup at its head, in the middle of a wide
 * screen and at the top of a narrow one. The `_auth` layout draws it around
 * login, signup, the password reset and its done page, and AI client
 * authorization; the screen draws only what comes after the lockup.
 *
 * On a narrow screen a screen marked `data-auth-low` starts further down, with
 * the lockup: the password reset, which has less to fit.
 *
 * It hosts the toasts, at the foot of the screen. It draws no heading: the
 * screen's `AuthTitle` is the page's `h1`, and a route error or 404 standing
 * in for the screen makes its sentence the `h1` instead
 * (`PageHeadingOwnerProvider`).
 */
export function AuthFrame({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <ToastProvider>
      <main className="mx-auto flex min-h-dvh w-floating max-w-auth flex-col pt-safe-top pb-screen-end font-base text-ink max-lg:has-[[data-auth-low]]:pt-safe-top-low lg:justify-center lg:pt-screen-end">
        <div className="-ml-xs flex">
          <BrandLockup />
        </div>
        <ReloadNotice />
        <PageHeadingOwnerProvider owner="screen">
          <div className="mt-xl pt-2xl lg:pt-md">{children}</div>
        </PageHeadingOwnerProvider>
      </main>
      <div className="pointer-events-none fixed inset-x-[0] bottom-safe-bottom z-20 flex justify-center px-gutter lg:bottom-toast-end">
        <ToastRegion />
      </div>
    </ToastProvider>
  );
}

export type AuthTitleProps = Readonly<{
  id?: string;
  children: ReactNode;
  /** The sentence under the title. */
  lead?: ReactNode;
  /**
   * Draws the title closer to the lockup on a narrow screen and the sentence
   * closer under it: a screen with more to fit (a failure, lists to go over).
   */
  dense?: boolean;
}>;

/** The screen's `h1` and the sentence under it. */
export function AuthTitle({
  id,
  children,
  lead,
  dense = false,
}: AuthTitleProps) {
  return (
    <>
      <h1
        id={id}
        className={`${dense ? "max-lg:-mt-xl " : ""}text-display font-medium text-balance break-keep supports-[word-break:auto-phrase]:[word-break:auto-phrase] wrap-anywhere`}
      >
        {children}
      </h1>
      {lead === undefined ? null : (
        <p
          className={`${dense ? "mt-md" : "mt-xl"} text-body font-medium text-muted wrap-anywhere`}
        >
          {lead}
        </p>
      )}
    </>
  );
}

/**
 * The error component of the root and of the two layouts under it, `_app`
 * and `_auth`: their failure takes the frame down with it, so the route error
 * is drawn on this one instead of bare.
 */
export function AuthFrameRouteError() {
  return (
    <AuthFrame>
      <RouteError />
    </AuthFrame>
  );
}
