const keyOf = (owner: string) => `fog.memo-draft.${owner}`;

/**
 * The one unposted memo this browser keeps for an account. A browser that
 * refuses storage (private mode, full quota) only loses the keeping.
 */
export function readMemoDraft(owner: string): string | null {
  try {
    return window.localStorage.getItem(keyOf(owner));
  } catch {
    return null;
  }
}

export function writeMemoDraft(owner: string, body: string | null): void {
  try {
    if (body === null) window.localStorage.removeItem(keyOf(owner));
    else window.localStorage.setItem(keyOf(owner), body);
  } catch {
    return;
  }
}
