import { act, fireEvent, screen, within } from "@testing-library/react";

/** As it is read: runs of white space are one space. */
export const textOf = (element: Element) =>
  (element.textContent ?? "").replace(/\s+/g, " ").trim();

/** In the page itself: the wide layout's rail repeats some of its actions. */
export const button = (name: string | RegExp) =>
  within(screen.getByRole("main")).getByRole<HTMLButtonElement>("button", {
    name,
  });
export const press = (name: string | RegExp) => fireEvent.click(button(name));

export const composer = () =>
  screen.getByRole<HTMLTextAreaElement>("textbox", { name: "メッセージ" });
export const write = (text: string) =>
  fireEvent.change(composer(), { target: { value: text } });

export const inDialog = async (name: string) => {
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name }));
};

/** The browser's keys and the model are read after the first draw. */
export const browserRead = () =>
  act(() => new Promise<void>((next) => setTimeout(next, 0)));
