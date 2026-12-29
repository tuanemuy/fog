"use client";

import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { useToast } from "@/components/ui/Toast";

export const ACCOUNT_CREATED_MESSAGE = "アカウントを作成しました";

/** Says on the timeline a registration landed on that it went through (P-02). */
export function AccountNotice({
  account,
}: Readonly<{ account: "created" | undefined }>) {
  const router = useRouter();
  const toast = useToast();
  useEffect(() => {
    if (account !== "created") return;
    toast(ACCOUNT_CREATED_MESSAGE);
    // Said once: the URL would say it again on a reload.
    void router.navigate({
      to: "/",
      search: ({ account: _said, ...rest }) => rest,
      replace: true,
    });
  }, [account, toast, router]);
  return null;
}
