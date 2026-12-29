import type { DocumentDetailView } from "@repo/core/application/knowledge/view";
import { NOW, revisionMeta } from "@/components/topics/__tests__/fixtures";

export const DOCUMENT: DocumentDetailView = {
  id: "d1",
  topicId: "t1",
  title: "サイト構成の方針",
  body: "トップは姿勢を見せる。\n\n## 構成\n\n- トップ\n- 事例",
  latestRevision: 2,
  version: 3,
  createdAt: NOW,
  updatedAt: NOW,
  lastRevision: revisionMeta(),
};
