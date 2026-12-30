"use client";

import { useMatches, useRouterState } from "@tanstack/react-router";
import { type ReactNode, type RefObject, useRef, useState } from "react";
import { Dock } from "@/components/layout/Dock";
import { isDockScreen } from "@/components/layout/navigation";
import {
  PageHeader,
  type PageHeaderDeclaration,
  StandInHeader,
  UNDECLARED_HEADER,
} from "@/components/layout/PageHeader";
import { ShellSlotsProvider } from "@/components/layout/ShellSlots";
import { type ShellAccount, Sidebar } from "@/components/layout/Sidebar";
import { SCREEN_SCROLL_ID } from "@/components/layout/screen";
import {
  MemoComposerProvider,
  useMemoComposer,
} from "@/components/timeline/MemoComposer";
import { MemoOpenerProvider } from "@/components/timeline/MemoOpener";
import { PageHeadingOwnerProvider } from "@/components/ui/PageHeading";
import { ToastProvider, ToastRegion } from "@/components/ui/Toast";
import { TodayProvider } from "@/components/ui/Today";

/** The deepest match's declaration wins: a leaf route over its layouts. */
function useHeaderDeclaration(): PageHeaderDeclaration {
  return useMatches({
    select: (matches) => {
      for (let i = matches.length - 1; i >= 0; i -= 1) {
        const header = matches[i]?.staticData.header;
        if (header !== undefined) return header;
      }
      return UNDECLARED_HEADER;
    },
  });
}

const useHasRail = (): boolean =>
  useMatches({
    select: (matches) =>
      matches.some((match) => match.staticData.rail === true),
  });

export type AppShellProps = Readonly<{
  /** `null` when it could not be read: the shell stands without it. */
  account: ShellAccount | null;
  /** The server's calendar date (`useToday`). */
  today: string;
  children: ReactNode;
}>;

/**
 * The frame of every signed-in screen, on the canvas: the sidebar card on a
 * wide screen, the dock on the tabs of a narrow one, and one column for the
 * screen with its header at the top. A route that declares `staticData.rail`
 * gets a second column beside it from `xl`; without one the column is centred
 * between the sidebar and the edge of the frame.
 * The main landmark is a column at least as high as the screen, so a screen can
 * send its last control to the foot (`mt-auto`, on a root that is `flex-1`).
 *
 * The frame itself is the scroll container: the sidebar and the rail stay,
 * and the header stays at the top of its column. The header is drawn from the
 * deepest route's `staticData.header`; a route that declares it as `screen`
 * draws its own, so whatever stands in for that screen — a route error, a
 * 404 — is told that the heading is its to draw (`usePageHeadingOwner`).
 *
 * The shell also hosts what outlives a screen or its data: the toasts, and the
 * memo editor, which opens over any screen for a new memo (`useMemoComposer`)
 * and for one the screen names (`useOpenMemo`).
 */
export function AppShell({ account, today, children }: AppShellProps) {
  const scroller = useRef<HTMLDivElement>(null);
  return (
    <TodayProvider today={today}>
      <ToastProvider>
        <MemoComposerProvider
          draftOwner={account?.userId ?? null}
          scroller={scroller}
        >
          <MemoOpenerProvider>
            <Frame account={account} scroller={scroller}>
              {children}
            </Frame>
          </MemoOpenerProvider>
        </MemoComposerProvider>
      </ToastProvider>
    </TodayProvider>
  );
}

function Frame({
  account,
  scroller,
  children,
}: Omit<AppShellProps, "today"> &
  Readonly<{ scroller: RefObject<HTMLDivElement | null> }>) {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const declaration = useHeaderDeclaration();
  const railDeclared = useHasRail();
  const composer = useMemoComposer();
  const [actionsSlot, setActionsSlot] = useState<HTMLElement | null>(null);
  const [takeoverSlot, setTakeoverSlot] = useState<HTMLElement | null>(null);
  const [takenOver, setTakenOver] = useState(false);
  const [railSlot, setRailSlot] = useState<HTMLElement | null>(null);
  const [railHidden, setRailHidden] = useState(false);
  const hasRail = railDeclared && !railHidden;
  const [writeEntryHidden, setWriteEntryHidden] = useState(false);
  const write = () => composer.open();
  const dockShown = isDockScreen(pathname) && !writeEntryHidden;
  const canWrite = pathname !== "/search" && !writeEntryHidden;

  return (
    <div
      ref={scroller}
      data-scroll-restoration-id={SCREEN_SCROLL_ID}
      className="h-dvh overflow-y-auto scroll-pt-landing lg:scroll-pt-landing-lg has-[header_input:focus]:scroll-pt-[0] lg:has-[header_input:focus]:scroll-pt-[0]"
    >
      <div className="fixed top-md left-md z-20">
        <a
          href="#main"
          className="sr-only rounded-md bg-surface p-sm font-base text-body text-ink focus:not-sr-only"
        >
          本文へ移動
        </a>
      </div>
      <div className="mx-auto flex max-w-frame lg:gap-column lg:px-edge">
        <aside className="sticky top-[0] hidden h-dvh w-sidebar shrink-0 py-edge lg:block">
          <Sidebar
            pathname={pathname}
            account={account}
            onWrite={canWrite ? write : null}
          />
        </aside>
        <div
          className={`flex min-w-[0] flex-1 justify-center ${hasRail ? "lg:max-xl:-mr-edge lg:max-xl:-ml-column xl:justify-between" : "lg:-mr-edge lg:-ml-column"}`}
        >
          <div className="flex min-h-dvh w-full max-w-main flex-col px-gutter lg:px-[0]">
            <ShellSlotsProvider
              headerActions={actionsSlot}
              headerTakeover={takeoverSlot}
              onHeaderTakeover={setTakenOver}
              rail={railSlot}
              scroller={scroller}
              onHideWriteEntry={setWriteEntryHidden}
              onHideRail={setRailHidden}
            >
              <main
                id="main"
                className={`flex flex-1 flex-col ${dockShown ? "pb-dock-end lg:pb-screen-end" : "pb-screen-end"}`}
              >
                <PageHeader
                  declaration={declaration}
                  takenOver={takenOver}
                  takeoverRef={setTakeoverSlot}
                  actionsRef={setActionsSlot}
                />
                <PageHeadingOwnerProvider
                  owner={declaration.kind === "screen" ? "screen" : "frame"}
                  standInHeader={
                    declaration.kind === "screen" ? <StandInHeader /> : null
                  }
                >
                  {children}
                </PageHeadingOwnerProvider>
              </main>
            </ShellSlotsProvider>
            <div
              className={`pointer-events-none sticky z-20 flex h-[0] items-end justify-center ${dockShown ? "bottom-safe-dock" : "bottom-safe-bottom"} lg:bottom-toast-end`}
            >
              <ToastRegion />
            </div>
          </div>
          {hasRail ? (
            <aside
              ref={setRailSlot}
              aria-label="関連情報"
              className="sticky top-[0] hidden max-h-dvh w-rail shrink-0 flex-col gap-lg self-start overflow-y-auto pt-rail-top pb-edge xl:flex"
            />
          ) : null}
        </div>
      </div>
      {dockShown ? (
        <div className="pointer-events-none fixed inset-x-[0] bottom-safe-bottom z-20 flex justify-center lg:hidden">
          <Dock pathname={pathname} onWrite={write} />
        </div>
      ) : null}
    </div>
  );
}
