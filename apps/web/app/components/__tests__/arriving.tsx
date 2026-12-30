import { act } from "@testing-library/react";
import { type ReactNode, useState } from "react";

/**
 * A screen over a value that loads hand to it: `arrive` is the next load that
 * comes, whenever it was read.
 */
export function arriving<T>(first: T, draw: (value: T) => ReactNode) {
  let hand: (value: T) => void = () => {};
  function Arriving() {
    const [value, setValue] = useState(first);
    hand = (next) => setValue(() => next);
    return draw(value);
  }
  return {
    element: <Arriving />,
    arrive: (next: T) => act(() => hand(next)),
  };
}
