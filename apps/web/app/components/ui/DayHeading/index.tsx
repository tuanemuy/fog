import { formatDayHeading } from "@/presentation/time";

/** A day as the text of a `SectionHeading`: two items of its row, which the gap sets apart. */
export function DayHeading({
  day,
  today,
}: Readonly<{ day: string; today: string }>) {
  const { near, label } = formatDayHeading(day, today);
  return (
    <>
      {near === null ? null : <span className="shrink-0">{near}</span>}
      <span>{label}</span>
    </>
  );
}
