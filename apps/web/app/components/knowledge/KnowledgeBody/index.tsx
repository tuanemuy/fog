import type { ReactNode } from "react";
import { SkeletonCards } from "@/components/ui/SkeletonCards";

/** Where the body of P-07 to P-09 starts under the header, whatever it shows. */
export function KnowledgeBody({ children }: Readonly<{ children: ReactNode }>) {
  return <div className="mt-xs flex flex-1 flex-col lg:-mt-xs">{children}</div>;
}

/** That body while it loads. */
export function KnowledgeSkeleton() {
  return (
    <KnowledgeBody>
      <SkeletonCards even />
    </KnowledgeBody>
  );
}
