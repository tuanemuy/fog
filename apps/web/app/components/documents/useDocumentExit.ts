import { useRouter } from "@tanstack/react-router";
import { useOpenChanged } from "@/presentation/useOpenChanged";

/** The ways out of P-09. */
export function useDocumentExit() {
  const router = useRouter();
  const open = useOpenChanged();
  return {
    /** Back to where the form was opened from; from a direct link, to `go`. */
    cancel: (go: () => Promise<void>) => {
      if (router.history.canGoBack()) router.history.back();
      else void go();
    },
    /**
     * To the document just saved, in the form's own place in the history: 戻る
     * from there leads past the form.
     *
     * Never rejects: the document is saved, so a failure on the way must not
     * be told as a failed save.
     */
    openSaved: async (documentId: string) => {
      try {
        await open({
          to: "/documents/$documentId",
          params: { documentId },
          replace: true,
        });
      } catch {
        // The toast has said that it is saved, and キャンセル still leads out.
      }
    },
  };
}
