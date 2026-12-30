/**
 * Options of every bot route. A conversation is changed from its screen, and
 * the server refuses a change to one it knows to be older, so a screen starts
 * from what is stored now: nothing is loaded ahead or kept for a second visit.
 */
export const botRouteOptions = {
  staleTime: 0,
  gcTime: 0,
  preload: false,
} as const;
