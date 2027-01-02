"use client";

/** The line the first memo will take on a timeline without one: it opens 「メモを書く」. */
export function WriteRow({ onPress }: Readonly<{ onPress: () => void }>) {
  return (
    <button
      type="button"
      onClick={onPress}
      className="w-full cursor-pointer border-b border-line pt-xs pb-lg text-left font-base text-body font-medium text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      メモを書く
    </button>
  );
}
