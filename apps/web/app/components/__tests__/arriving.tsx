import { act } from "@testing-library/react";
import { type ReactNode, useState } from "react";
import { LoadProvider } from "@/components/ui/Loaded";

/** A load that began before anything the test does, and is not the first. */
const LONG_AGO = 1;

/** The first load has the time of the server, whose clock is another. */
const SERVER_AHEAD = Number.MAX_SAFE_INTEGER;

/**
 * A screen over a value that loads hand to it: `arrive` is the next load that
 * comes. Unless told when it began, it did before what was done on the screen.
 */
export function arriving<T>(first: T, draw: (value: T) => ReactNode) {
  let hand: (load: { value: T; loadId: number }) => void = () => {};
  function Arriving() {
    const [{ value, loadId }, setLoad] = useState({
      value: first,
      loadId: SERVER_AHEAD,
    });
    hand = setLoad;
    return <LoadProvider value={loadId}>{draw(value)}</LoadProvider>;
  }
  return {
    element: <Arriving />,
    arrive: (value: T, loadId = LONG_AGO) => act(() => hand({ value, loadId })),
  };
}
