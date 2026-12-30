import type { AnyRouteMatch } from "@tanstack/react-router";

/** What `withKeptScreens` writes on a match, beside the router's own fields. */
export type ReloadState = Readonly<{
  /** A reload of what is on the screen has not come to an end. */
  reloading?: boolean;
  /** What is on the screen is older than it should be: its reload failed. */
  reloadFailed?: boolean;
}>;

export const reloadStateOf = (match: object): ReloadState =>
  match as AnyRouteMatch & ReloadState;
