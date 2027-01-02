"use client";

import { useRouter } from "@tanstack/react-router";
import type { MouseEvent, ReactNode, Ref } from "react";
import { BrandLockup } from "@/components/layout/BrandLockup";
import { ReloadNotice } from "@/components/layout/ReloadNotice";
import { IconButton } from "@/components/ui/IconButton";
import { IconButtonLink } from "@/components/ui/IconButtonLink";
import type { FileRouteTypes } from "@/routeTree.gen";

/**
 * A route's header, declared as `staticData.header`.
 *
 * - `top` — a destination of the navigation: its title. With `lockup`, a
 *   narrow screen draws the product's lockup in the title's place, and the
 *   title stays the heading for a screen reader.
 * - `back` — a page under one: its title, and on a narrow screen the way
 *   back. `back` is where that leads when there is no in-app history to
 *   return through; the current route's params fill its `$segments`.
 * - `screen` — the screen draws the header itself (`ScreenHeader`), because
 *   the title is its data (a topic's name) or the row holds more than a title
 *   (the search field).
 */
export type PageHeaderDeclaration =
  | Readonly<{ kind: "top"; title: string; lockup?: true }>
  | Readonly<{ kind: "back"; title: string; back: FileRouteTypes["to"] }>
  | Readonly<{ kind: "screen" }>;

/** What the shell draws for a route that declares no header. */
export const UNDECLARED_HEADER: PageHeaderDeclaration = {
  kind: "top",
  title: "fog",
};

/**
 * The row itself, which stays at the top while the screen scrolls under it, and
 * under it what the shell has to say of the whole screen (`ReloadNotice`). Its
 * last step on a wide screen is a margin, so that it does not paint over a
 * body that starts within it.
 */
export function HeaderBar({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <header className="sticky top-[0] z-10 bg-canvas pt-safe-top pb-header-end lg:mb-sm lg:pt-header-top-lg lg:pb-header-end-lg">
      <div className="flex min-h-action items-center justify-between gap-sm">
        {children}
      </div>
      <ReloadNotice />
    </header>
  );
}

export type ScreenHeaderProps = Readonly<{
  title: string;
  /** The title may run on for sentences: two lines of it are shown. */
  clamped?: boolean | undefined;
  /** The title from `lg` up, where the navigation calls the screen that. */
  wideTitle?: string | undefined;
  /** Where the way back leads, on a page under a destination. */
  back?: FileRouteTypes["to"] | undefined;
  /** The controls at the right end. */
  actions?: ReactNode;
}>;

// The row of a page under a destination stands higher than a destination's on
// a narrow screen, by a different step for the discs and for the title: half of
// a negative margin, because the row centres them.
const DETAIL_DISC_CLASS = "max-lg:-mt-2xs";
const DETAIL_TITLE_CLASS =
  "max-lg:-mt-xs max-lg:font-semibold max-lg:tracking-title";

const TITLE_ROW_CLASS = "flex min-w-[0] items-center gap-back";

type HeaderTitleProps = Pick<
  ScreenHeaderProps,
  "title" | "clamped" | "wideTitle" | "back"
> &
  Readonly<{ lockup?: boolean }>;

/** The words of the title, or what stands for them on a narrow screen. */
function TitleText({
  title,
  wideTitle,
  lockup,
}: Pick<HeaderTitleProps, "title" | "wideTitle" | "lockup">) {
  if (lockup) {
    return (
      <>
        <span
          aria-hidden="true"
          className="-ml-xs flex h-action items-center lg:hidden"
        >
          <BrandLockup smallName />
        </span>
        <span className="max-lg:sr-only">{title}</span>
      </>
    );
  }
  if (wideTitle === undefined) return title;
  return (
    <>
      <span className="lg:hidden">{title}</span>
      <span className="hidden lg:inline">{wideTitle}</span>
    </>
  );
}

function HeaderTitle({
  title,
  clamped = false,
  wideTitle,
  back,
  lockup = false,
}: HeaderTitleProps) {
  return (
    <>
      {back === undefined ? null : (
        <span className={`flex lg:hidden ${DETAIL_DISC_CLASS}`}>
          <BackButton to={back} icon="back-detail" />
        </span>
      )}
      <h1
        className={`min-w-[0] font-base text-headline font-medium text-ink wrap-anywhere lg:text-display ${clamped ? "line-clamp-2" : ""} ${back === undefined ? "" : DETAIL_TITLE_CLASS}`}
      >
        <TitleText title={title} wideTitle={wideTitle} lockup={lockup} />
      </h1>
    </>
  );
}

/** The page's `h1` with its way back and its controls. */
export function ScreenHeader({
  title,
  clamped,
  wideTitle,
  back,
  actions,
}: ScreenHeaderProps) {
  return (
    <HeaderBar>
      <div className={TITLE_ROW_CLASS}>
        <HeaderTitle
          title={title}
          clamped={clamped}
          wideTitle={wideTitle}
          back={back}
        />
      </div>
      {actions === undefined ? null : (
        <div
          className={`flex shrink-0 items-center gap-sm ${back === undefined ? "" : DETAIL_DISC_CLASS}`}
        >
          {actions}
        </div>
      )}
    </HeaderBar>
  );
}

/**
 * The header of a step a screen takes without a route of its own. The way back
 * leads to the screen it opened over, so it stands at every width.
 */
export function StepHeader({
  title,
  onBack,
  disabled = false,
}: Readonly<{ title: string; onBack: () => void; disabled?: boolean }>) {
  return (
    <HeaderBar>
      <div className={TITLE_ROW_CLASS}>
        <span className={`flex ${DETAIL_DISC_CLASS}`}>
          <IconButton
            icon="back-detail"
            label="戻る"
            placement="round"
            disabled={disabled}
            onClick={onBack}
          />
        </span>
        <h1
          className={`min-w-[0] font-base text-headline font-medium text-ink wrap-anywhere lg:text-display ${DETAIL_TITLE_CLASS}`}
        >
          {title}
        </h1>
      </div>
    </HeaderBar>
  );
}

/**
 * The row of a `screen` route while something stands in for the screen
 * (`PageHeadingOwnerProvider`). The heading is the stand-in's own sentence.
 */
export function StandInHeader() {
  return (
    <HeaderBar>
      <span className={`flex lg:hidden ${DETAIL_DISC_CLASS}`}>
        <BackButton to="/" icon="back-detail" />
      </span>
    </HeaderBar>
  );
}

export type PageHeaderProps = Readonly<{
  declaration: PageHeaderDeclaration;
  /** A screen has put something else in the title's place (`HeaderTakeover`). */
  takenOver: boolean;
  takeoverRef: Ref<HTMLDivElement>;
  /** Receives the slot `HeaderActions` portals a screen's controls into. */
  actionsRef: Ref<HTMLDivElement>;
}>;

/**
 * The header the shell draws from a route's declaration. While a screen has
 * taken the title's place, the title stays the page's heading for a screen
 * reader.
 */
export function PageHeader({
  declaration,
  takenOver,
  takeoverRef,
  actionsRef,
}: PageHeaderProps) {
  if (declaration.kind === "screen") return null;
  return (
    <HeaderBar>
      <div className={takenOver ? "sr-only" : TITLE_ROW_CLASS}>
        <HeaderTitle
          title={declaration.title}
          lockup={declaration.kind === "top" && declaration.lockup === true}
          back={
            declaration.kind === "back" && !takenOver
              ? declaration.back
              : undefined
          }
        />
      </div>
      <div
        ref={takeoverRef}
        className="flex min-w-[0] flex-1 items-center gap-sm empty:hidden lg:h-action"
      />
      <div
        ref={actionsRef}
        className={`flex shrink-0 items-center gap-sm empty:hidden ${declaration.kind === "back" ? DETAIL_DISC_CLASS : ""}`}
      />
    </HeaderBar>
  );
}

const isPlainClick = (event: MouseEvent) =>
  event.button === 0 &&
  !event.metaKey &&
  !event.ctrlKey &&
  !event.shiftKey &&
  !event.altKey;

/**
 * Back through the in-app history when there is one; otherwise —
 * a page opened from a direct link — to the declared place. It is a link to
 * that place, so it works before hydration and in a new tab too.
 */
export function BackButton({
  to,
  icon = "back",
}: Readonly<{
  to: FileRouteTypes["to"];
  icon?: "back" | "back-detail";
}>) {
  const router = useRouter();
  return (
    <IconButtonLink
      to={to}
      icon={icon}
      label="戻る"
      placement="round"
      onClick={(event) => {
        if (!isPlainClick(event) || !router.history.canGoBack()) return;
        event.preventDefault();
        router.history.back();
      }}
    />
  );
}
