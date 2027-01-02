import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";
import { createServerFn } from "@tanstack/react-start";
// Server functions referenced only from client islands inside a streamed RSC
// payload are invisible to the production manifest unless a route module
// imports them ("Server function info not found" at runtime, dev is
// unaffected). These side-effect imports register them.
import "@/components/aiClients/actions";
import "@/components/auth/actions";
import "@/components/documents/actions";
import "@/components/memoHistory/actions";
import "@/components/search/actions";
import "@/components/settings/actions";
import "@/components/timeline/actions";
import "@/components/topics/actions";
import "@/components/trash/actions";
import googleSansCss from "@fontsource-variable/google-sans/index.css?url";
import manropeCss from "@fontsource-variable/manrope/index.css?url";
import notoSansJpCss from "@fontsource-variable/noto-sans-jp/index.css?url";
import { type ReactNode, useEffect } from "react";
import { AuthFrame, AuthFrameRouteError } from "@/components/layout/AuthFrame";
import { useLandingFocus } from "@/components/layout/useLandingFocus";
import { errorResponseMiddleware } from "@/presentation/errorResponseMiddleware";
import { buildHead } from "@/presentation/head";
import appCss from "../styles/index.css?url";

const STYLESHEETS = [manropeCss, notoSansJpCss, googleSansCss, appCss].map(
  (href) => ({ rel: "stylesheet", href }),
);

export const loadAppContext = createServerFn({ method: "GET" })
  .middleware([errorResponseMiddleware])
  .handler(async () => {
    const { getContainer } = await import(
      "@repo/core/application/di/containerStore"
    );
    const container = await getContainer();
    return { config: container.config };
  });

let appContext: Awaited<ReturnType<typeof loadAppContext>> | undefined;

/**
 * The config holds for as long as the page lives, and the document already
 * carries it (`RootComponent`): a navigation in the browser does not ask for
 * it again, so it neither waits on that call nor fails with it.
 */
async function readAppContext() {
  return appContext ?? (await loadAppContext());
}

const SITE_ASSET_LINKS = [
  { rel: "icon", href: "/favicon.ico", sizes: "any" },
  { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
  { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
  { rel: "manifest", href: "/site.webmanifest" },
];

export const Route = createRootRoute({
  staleTime: import.meta.env.DEV ? 0 : Number.POSITIVE_INFINITY,
  beforeLoad: () => readAppContext(),
  head: ({ match }) => {
    const baseLinks = [...SITE_ASSET_LINKS, ...STYLESHEETS];
    const config = match.context?.config;
    if (!config) return { links: baseLinks };
    const { meta, links } = buildHead(config);
    return { meta, links: [...baseLinks, ...links] };
  },
  shellComponent: RootDocument,
  component: RootComponent,
  errorComponent: AuthFrameRouteError,
});

/**
 * A URL no route serves is answered here (`notFoundMode: "root"`), and the
 * root has no frame of its own: the router's default 404 is drawn on the frame
 * of the signed-out screens. The root declares no not-found component — one
 * here would also catch a screen's `notFound()` and pull it out of the app
 * shell (`router.tsx`).
 */
function RootComponent() {
  const config = Route.useRouteContext({ select: (context) => context.config });
  // Effects run in the browser only: the server keeps nothing between requests.
  useEffect(() => {
    appContext = { config };
  }, [config]);
  useLandingFocus();
  const unknownUrl = Route.useMatch({
    select: (match) => match.globalNotFound === true,
  });
  return unknownUrl ? (
    <AuthFrame>
      <Outlet />
    </AuthFrame>
  ) : (
    <Outlet />
  );
}

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="ja">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        {import.meta.env.DEV ? <TanStackRouterDevtools /> : null}
        <Scripts />
      </body>
    </html>
  );
}
