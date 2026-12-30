"use client";

import type { ToolCallView } from "@repo/core/application/bot/view";
import { Link } from "@tanstack/react-router";
import { DiffView } from "@/components/memoHistory/DiffView";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Icon } from "@/components/ui/Icon";
import { Markdown } from "@/components/ui/Markdown";
import { SheetDialog } from "@/components/ui/SheetDialog";
import { operationOf, operationWords } from "./labels";
import { type Proposal, readProposal } from "./proposal";
import { RejectSheet } from "./RejectSheet";

/** What is opened over the card. */
export type ApprovalSheet = "detail" | "reject" | "always";

/** One write waiting for its answer, and the four answers it takes. */
export function ApprovalCard({
  call,
  waiting,
  alike,
  disabled,
  open,
  onOpen,
  onApprove,
  onReject,
}: Readonly<{
  call: ToolCallView;
  /** How many wait, this one first among them. */
  waiting: number;
  /** Those after this one that ask for the same operation. */
  alike: number;
  disabled: boolean;
  open: ApprovalSheet | null;
  onOpen: (sheet: ApprovalSheet | null) => void;
  onApprove: (alwaysAllow: boolean) => void;
  onReject: (reason: string | null) => void;
}>) {
  const proposal = readProposal(call);
  if (proposal === null) return null;
  const { noun, act, kind } = operationWords(call.tool);
  const close = () => onOpen(null);
  const excerpt =
    proposal.body?.text ??
    proposal.changes[0]?.after.body ??
    proposal.facts.map(({ label, value }) => `${label}: ${value}`).join("\n");
  const answers = (
    <div className="grid grid-cols-2 gap-sm">
      <Button
        variant="quiet"
        disabled={disabled}
        onClick={() => onOpen("reject")}
      >
        {`${kind}しない`}
      </Button>
      <Button
        variant="primary"
        disabled={disabled}
        onClick={() => {
          close();
          onApprove(false);
        }}
      >
        今回だけ許可
      </Button>
    </div>
  );
  return (
    <section aria-label="確認待ちの操作" className="flex flex-col gap-md">
      <Card>
        <div className="flex flex-col gap-md">
          <p className="flex items-center gap-sm text-control font-medium text-muted">
            <Icon name="star" size="sm" />
            確認待ち{waiting > 1 ? `　1 / ${waiting}` : ""}
          </p>
          <div className="flex flex-col gap-sm">
            <p className="line-clamp-2 text-control font-medium text-muted wrap-anywhere">
              {act}
              {proposal.target === null ? "" : `　·　${proposal.target}`}
            </p>
            {proposal.title === null ? null : (
              <h2 className="text-section font-medium text-ink wrap-anywhere">
                {proposal.title}
              </h2>
            )}
            {excerpt === "" ? null : (
              <p className="line-clamp-4 whitespace-pre-wrap text-body font-medium text-ink wrap-anywhere">
                {excerpt}
              </p>
            )}
          </div>
          <Button variant="text-sm" onClick={() => onOpen("detail")}>
            {proposal.detailLabel}
          </Button>
          {answers}
          <div className="flex justify-center">
            <Button
              variant="text-sm-muted"
              disabled={disabled}
              onClick={() => onOpen("always")}
            >
              <span className="whitespace-normal wrap-anywhere">
                {`この会話では${noun}を常に許可`}
              </span>
            </Button>
          </div>
        </div>
      </Card>
      <p className="text-control font-medium text-muted">
        新しいメッセージを送ると、確認待ちの操作は取り消されます。
      </p>
      {open === "detail" ? (
        <SheetDialog title="操作の詳細" onClose={close}>
          <div className="flex flex-col gap-md">
            <ProposalDetail act={act} proposal={proposal} />
            {answers}
          </div>
        </SheetDialog>
      ) : null}
      {open === "reject" ? (
        <RejectSheet
          onClose={close}
          onReject={(reason) => {
            close();
            onReject(reason);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={open === "always"}
        title="常に許可しますか？"
        description={`${
          operationOf(call.tool) === "create_document"
            ? "この提案を保存します。"
            : "この提案を実行します。"
        }この会話では、次回から確認なしで${act}します。${
          alike === 0 ? "" : `確認待ちの${kind}依頼${alike}件も順に実行します。`
        }`}
        confirmLabel="常に許可"
        pendingLabel="許可しています…"
        onConfirm={() => {
          close();
          onApprove(true);
        }}
        onCancel={close}
      />
    </section>
  );
}

function ProposalDetail({
  act,
  proposal: { target, title, body, changes, facts, sources },
}: Readonly<{ act: string; proposal: Proposal }>) {
  return (
    <>
      <Card>
        <div className="flex flex-col gap-sm text-body font-medium wrap-anywhere">
          <p className="text-control text-muted">{act}</p>
          {title === null ? null : (
            <h3 className="text-section font-medium text-ink">{title}</h3>
          )}
          {target === null ||
          facts.some(({ value }) => value === target) ? null : (
            <p className="whitespace-pre-wrap text-muted">対象　{target}</p>
          )}
          {facts.map(({ label, value }) => (
            <p key={label} className="whitespace-pre-wrap text-muted">
              {label}　{value}
            </p>
          ))}
          {sources === null ? null : <Sources sources={sources} />}
        </div>
      </Card>
      {changes.map(({ label, before, after }) => (
        <Card key={label}>
          <h3 className="mb-sm text-label font-medium text-ink">{label}</h3>
          <DiffView base={before} target={after} />
        </Card>
      ))}
      {body === null || body.text === "" ? null : (
        <Card>
          <h3 className="mb-sm text-label font-medium text-ink">
            {body.format === "plain" ? "説明文" : "本文"}
          </h3>
          {body.format === "plain" ? (
            <p className="whitespace-pre-wrap text-body font-medium wrap-anywhere">
              {body.text}
            </p>
          ) : (
            <Markdown body={body.text} variant={body.format} />
          )}
        </Card>
      )}
    </>
  );
}

function Sources({
  sources,
}: Readonly<{ sources: NonNullable<Proposal["sources"]> }>) {
  if (sources.length === 0) {
    return <p className="text-muted">元のメモ　なし</p>;
  }
  return (
    <div className="text-muted">
      <p>元のメモ</p>
      <ul className="mt-xs flex flex-col gap-xs">
        {sources.map(({ id, bodyHead }) => (
          <li key={id}>
            {bodyHead === null ? (
              "見つからないメモ"
            ) : (
              <Link
                to="/"
                search={{ memo: id }}
                className="line-clamp-2 rounded-sm text-ink underline focus-visible:outline-2 focus-visible:outline-focus"
              >
                {bodyHead}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
