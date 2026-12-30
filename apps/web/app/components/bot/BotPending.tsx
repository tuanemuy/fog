import { ScreenHeader } from "@/components/layout/PageHeader";
import { SkeletonCards } from "@/components/ui/SkeletonCards";

/** A bot screen while what it starts from loads. */
export function BotPending({
  title,
  wideTitle = title,
  back,
}: Readonly<{ title: string; wideTitle?: string; back?: "/bot" }>) {
  return (
    <>
      <ScreenHeader
        title={title}
        wideTitle={wideTitle}
        {...(back && { back })}
      />
      <SkeletonCards />
    </>
  );
}
