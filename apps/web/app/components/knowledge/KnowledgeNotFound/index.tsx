import { EmptyState } from "@/components/ui/EmptyState";
import { FormLink } from "@/components/ui/FormLink";

import { KnowledgeBody } from "../KnowledgeBody";

export type KnowledgeNotFoundProps = Readonly<{
  subject: "トピック" | "ドキュメント" | "作成先トピック";
  /** The sentence is the page's `h1`, under a header that draws none. */
  asPageHeading?: boolean;
}>;

/**
 * What stands in for a topic or a document that is not there — never was, or
 * in the trash — with the way back to the topics.
 */
export function KnowledgeNotFound({
  subject,
  asPageHeading = false,
}: KnowledgeNotFoundProps) {
  return (
    <KnowledgeBody>
      <EmptyState
        title={`${subject}が見つかりません`}
        description="すでに削除されたか、URLが間違っています。"
        asPageHeading={asPageHeading}
        action={
          <p className="text-control">
            <FormLink to="/topics">
              トピック一覧へ <span aria-hidden="true">→</span>
            </FormLink>
          </p>
        }
      />
    </KnowledgeBody>
  );
}
