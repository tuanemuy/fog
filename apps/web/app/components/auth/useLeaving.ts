"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * Whether the page is on its way to another document. A submit that ends in a
 * full navigation settles before the browser leaves, so the button would come
 * back to life in between; a page the back/forward cache brings back has not
 * left after all.
 */
export function useLeaving(): readonly [
  leaving: boolean,
  leave: (url: string) => void,
] {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const onPageShow = () => setLeaving(false);
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);
  const leave = useCallback((url: string) => {
    setLeaving(true);
    window.location.assign(url);
  }, []);
  return [leaving, leave];
}
