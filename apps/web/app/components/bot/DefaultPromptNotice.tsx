import { Button } from "@/components/ui/Button";
import { ArrowText } from "./ArrowText";
import { NoticeCard } from "./NoticeCard";
import type { Bot } from "./useBot";
import type { BotOverlays } from "./useBotOverlays";

/** The user's own prompt was written on a default that has changed since. */
export function DefaultPromptNotice({
  bot,
  overlays,
}: Readonly<{ bot: Bot; overlays: Pick<BotOverlays, "openSettings"> }>) {
  return bot.status.settings.defaultUpdated ? (
    <NoticeCard
      title="標準の指示が更新されました"
      action={
        <Button variant="text-sm" onClick={overlays.openSettings}>
          <ArrowText>bot の設定</ArrowText>
        </Button>
      }
    >
      今の指示は更新前の内容をもとにしています。
    </NoticeCard>
  ) : null;
}
