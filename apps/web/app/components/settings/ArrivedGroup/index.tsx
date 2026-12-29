"use client";

import { useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";

/**
 * Brings the group the URL's hash names into view. The router looks for it
 * when the location changes, before the streamed list that holds it is there.
 */
export function ArrivedGroup() {
  const hash = useRouterState({ select: (state) => state.location.hash });
  useEffect(() => {
    if (hash !== "") document.getElementById(hash)?.scrollIntoView();
  }, [hash]);
  return null;
}
