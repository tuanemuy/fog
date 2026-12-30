import { type NavigateOptions, useRouter } from "@tanstack/react-router";

/**
 * The move to the screen of what has just been changed. That screen may be in
 * the router's cache as it was before the change, and a copy in the cache is
 * shown until its reload comes, and kept if it does not (`withKeptScreens`):
 * right after 「保存しました」, the text from before. It is dropped, so that the
 * screen shows what was saved or says that it could not be loaded.
 */
export function useOpenChanged(): (to: NavigateOptions) => Promise<void> {
  const router = useRouter();
  return async (to) => {
    await router.invalidate();
    const { pathname } = router.buildLocation(to);
    router.clearCache({ filter: (match) => match.pathname === pathname });
    await router.navigate(to);
  };
}
