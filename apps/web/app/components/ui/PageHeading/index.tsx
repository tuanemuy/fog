"use client";

import { createContext, type ReactNode, useContext } from "react";

/**
 * Who draws the page's `h1` in the frame around a screen: the app shell's
 * header always draws one (`"frame"`), the signed-out frame leaves it to the
 * screen (`"screen"`, `AuthTitle`). A route error or 404 drawn in
 * place of the screen reads it to know whether its sentence has to be that
 * heading. With no frame around it, the answer is `"frame"`.
 */
export type PageHeadingOwner = "frame" | "screen";

const Owner = createContext<PageHeadingOwner>("frame");
const StandInHeader = createContext<ReactNode>(null);

export function PageHeadingOwnerProvider({
  owner,
  standInHeader = null,
  children,
}: Readonly<{
  owner: PageHeadingOwner;
  /**
   * The header row over what is drawn in place of a screen that draws its own
   * (a route error, the 404, the pending skeleton): it has the way back, which
   * the missing screen would have had.
   */
  standInHeader?: ReactNode;
  children: ReactNode;
}>) {
  return (
    <Owner.Provider value={owner}>
      <StandInHeader.Provider value={standInHeader}>
        {children}
      </StandInHeader.Provider>
    </Owner.Provider>
  );
}

export function useStandInHeader(): ReactNode {
  return useContext(StandInHeader);
}

export function usePageHeadingOwner(): PageHeadingOwner {
  return useContext(Owner);
}
