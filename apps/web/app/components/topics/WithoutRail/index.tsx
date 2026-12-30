"use client";

import { useHiddenRail } from "@/components/layout/ShellSlots";

/** `useHiddenRail` for a server component to place. */
export function WithoutRail() {
  useHiddenRail(true);
  return null;
}
