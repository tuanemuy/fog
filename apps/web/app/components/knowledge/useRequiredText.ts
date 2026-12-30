import { type KeyboardEvent, useState } from "react";

/**
 * The one field a form cannot do without. While it is blank the form's button
 * is disabled, so nothing the user presses would say why; the message shows as
 * soon as the blank is a mistake rather than a start: the text was deleted,
 * Enter was pressed on it, or another field was filled in first (`ask`).
 */
export function useRequiredText(initial: string) {
  const [value, setValue] = useState(initial);
  const [asked, setAsked] = useState(false);
  const missing = value.trim() === "";
  const ask = () => setAsked(true);
  return {
    value,
    missing,
    refused: asked && missing,
    ask,
    change: (next: string) => {
      setValue(next);
      if (next.trim() === "") ask();
    },
    // A disabled submit button keeps Enter from submitting the form at all.
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter" && !event.nativeEvent.isComposing && missing) {
        event.preventDefault();
        ask();
      }
    },
  };
}
