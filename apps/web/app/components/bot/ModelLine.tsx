import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { providerName } from "./labels";
import type { Bot } from "./useBot";

/** The model in use beside the composer, which opens the others. */
export function ModelLine({
  bot,
  onOpen,
}: Readonly<{ bot: Bot; onOpen: () => void }>) {
  if (bot.access !== "ready" || bot.choice === undefined) return null;
  const { choice } = bot;
  return (
    <div className="flex min-h-line items-center lg:min-h-item lg:max-w-model">
      <Button
        variant="text-sm"
        aria-label={
          choice === null
            ? "モデルを選ぶ"
            : `モデルを変更（使用中: ${providerName(choice.provider)} / ${choice.model}）`
        }
        onClick={onOpen}
      >
        <span className="flex items-center gap-sm text-left">
          <span className="min-w-[0] wrap-anywhere">
            {choice === null ? (
              "モデルを選ぶ"
            ) : (
              <>
                {`${providerName(choice.provider)}　`}
                <span className="text-muted">{choice.model}</span>
              </>
            )}
          </span>
          <Icon name="chevron-down" size="sm" />
        </span>
      </Button>
    </div>
  );
}
