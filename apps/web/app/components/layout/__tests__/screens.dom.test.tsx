import { type AnyRoute, createRouter } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";
import { STUB_PATHS } from "@/components/__tests__/renderWithRouter";
import { DOCK_TABS, NAV_ITEMS } from "@/components/layout/navigation";
import type { PageHeaderDeclaration } from "@/components/layout/PageHeader";
import { requireSessionBeforeLoad } from "@/presentation/authGuard";
import { routeTree } from "@/routeTree.gen";

// What the production route tree declares: which frame each screen stands in,
// the header it names, and the check before it.

const router = createRouter({ routeTree });
const byPath = new Map<string, AnyRoute>(Object.entries(router.routesByPath));
const routes: readonly AnyRoute[] = Object.values(router.routesById);

/** The screens drawn inside the shell: every route under `_app`. */
const inTheShell = routes.filter((route) => route.id.startsWith("/_app/"));

/** The innermost that declares one wins, as in `AppShell`. */
const headerOf = (
  route: AnyRoute | undefined,
): PageHeaderDeclaration | undefined =>
  route &&
  (route.options.staticData?.header ?? headerOf(route.parentRoute as AnyRoute));

/** `spec/pages/index.md`: every signed-in screen, by its path. */
const HEADERS: Readonly<Record<string, PageHeaderDeclaration>> = {
  "/": { kind: "top", title: "タイムライン", lockup: true },
  "/topics": { kind: "top", title: "トピック" },
  "/search": { kind: "top", title: "検索" },
  "/settings": { kind: "top", title: "設定" },
  "/trash": { kind: "back", title: "ゴミ箱", back: "/settings" },
  "/memos/$memoId/history": {
    kind: "back",
    title: "メモの履歴",
    back: "/",
  },
  "/documents/$documentId": {
    kind: "back",
    title: "ドキュメント",
    back: "/topics",
  },
  "/documents/$documentId/edit": {
    kind: "back",
    title: "編集",
    back: "/documents/$documentId",
  },
  "/documents/$documentId/history": {
    kind: "back",
    title: "変更履歴",
    back: "/documents/$documentId",
  },
  "/settings/login-methods": {
    kind: "back",
    title: "ログイン方法",
    back: "/settings",
  },
  "/settings/password": {
    kind: "back",
    title: "パスワード変更",
    back: "/settings/login-methods",
  },
  "/settings/ai-clients": {
    kind: "back",
    title: "AI クライアント",
    back: "/settings",
  },
  "/settings/retention": {
    kind: "back",
    title: "保持期間",
    back: "/settings",
  },
  "/settings/export": {
    kind: "back",
    title: "エクスポート",
    back: "/settings",
  },
};

describe("the navigation", () => {
  it("leads only to destinations the route tree serves", () => {
    const tabs = [...DOCK_TABS.before, ...DOCK_TABS.after];
    for (const { to } of [...NAV_ITEMS, ...tabs]) {
      expect(byPath.has(to), `${to} is not a route`).toBe(true);
    }
  });

  // The stub tree stands in for these paths in every other test.
  it("is tested over stubs of routes that exist, all of them", () => {
    expect([...STUB_PATHS].sort()).toEqual(
      [...byPath.keys()].filter((path) => path !== "").sort(),
    );
  });
});

describe("the screens in the shell", () => {
  it("each declare the header they stand under", () => {
    expect(inTheShell.length).toBeGreaterThan(0);
    for (const route of inTheShell) {
      expect(headerOf(route), route.id).toBeDefined();
    }
    for (const [path, header] of Object.entries(HEADERS)) {
      // The document editor draws the row itself once it has the document.
      if (headerOf(byPath.get(path))?.kind === "screen") continue;
      expect(headerOf(byPath.get(path)), path).toEqual(header);
    }
  });

  it("lead back only to routes that are served", () => {
    for (const route of inTheShell) {
      const header = headerOf(route);
      if (header?.kind !== "back") continue;
      expect(byPath.has(header.back), route.id).toBe(true);
    }
  });
});

/** The screens outside the shell, and whether each needs a session. */
const AUTH_SCREENS: Readonly<Record<string, boolean>> = {
  "/login": false,
  "/signup": false,
  "/password-reset": false,
  "/password-reset/done": true,
  "/ai-clients/authorize": true,
};

/** The route and every layout above it, innermost first. */
function ancestry(route: AnyRoute): AnyRoute[] {
  const chain: AnyRoute[] = [];
  for (let at: AnyRoute | undefined = route; at; at = at.parentRoute) {
    chain.push(at);
  }
  return chain;
}

const passesTheSessionCheck = (route: AnyRoute) =>
  ancestry(route).some(
    (at) => at.options.beforeLoad === requireSessionBeforeLoad,
  );

describe("the screens outside the shell", () => {
  it("are served at their own URLs under _auth, and declare no header", () => {
    for (const path of Object.keys(AUTH_SCREENS)) {
      const route = byPath.get(path);
      if (route === undefined) throw new Error(`${path} is not a route`);
      const ids = ancestry(route).map((at) => at.id);
      expect(ids, path).toContain("/_auth");
      expect(ids, path).not.toContain("/_app");
      expect(headerOf(route), path).toBeUndefined();
    }
  });

  it("have the session check, and the no-store it reads through, before exactly the ones that need a session", () => {
    for (const [path, needsSession] of Object.entries(AUTH_SCREENS)) {
      expect(passesTheSessionCheck(byPath.get(path) as AnyRoute), path).toBe(
        needsSession,
      );
    }
  });
});

describe("the session check", () => {
  it("stands before every screen of the shell, held by two layouts only", () => {
    for (const route of inTheShell) {
      expect(passesTheSessionCheck(route), route.id).toBe(true);
    }
    expect(
      routes
        .filter(
          (route) => route.options.beforeLoad === requireSessionBeforeLoad,
        )
        .map((route) => route.id)
        .sort(),
    ).toEqual(["/_app", "/_auth/_authenticated"]);
  });
});
