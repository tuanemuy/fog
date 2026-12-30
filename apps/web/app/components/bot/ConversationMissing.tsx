import { ScreenHeader } from "@/components/layout/PageHeader";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { ResultCard } from "@/components/ui/ResultCard";

export function ConversationMissing() {
  return (
    <>
      <ScreenHeader title="会話" back="/bot" />
      <ResultCard
        wide
        title="会話が見つかりません"
        description="すでに削除されたか、URLが間違っています。"
        action={
          <ButtonLink variant="primary-lg" to="/bot">
            会話一覧へ
          </ButtonLink>
        }
      />
    </>
  );
}
