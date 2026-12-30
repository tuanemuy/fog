/**
 * Conversations just made on `/bot/new`, whose screen takes the first reply
 * up. One that is only opened, or opened again by a reload, never goes on by
 * itself.
 */
export const pendingStarts = new Set<string>();
