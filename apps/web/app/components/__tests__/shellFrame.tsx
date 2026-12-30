import { type ReactElement, type ReactNode, useRef, useState } from "react";
import { withToasts } from "@/components/__tests__/toastFrame";
import { ShellSlotsProvider } from "@/components/layout/ShellSlots";
import { MemoOpenerProvider } from "@/components/timeline/MemoOpener";
import { TodayProvider } from "@/components/ui/Today";

function Shell({ children }: Readonly<{ children: ReactNode }>) {
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const [takeover, setTakeover] = useState<HTMLElement | null>(null);
  const [rail, setRail] = useState<HTMLElement | null>(null);
  const [writeHidden, setWriteHidden] = useState(false);
  const [railHidden, setRailHidden] = useState(false);
  const scroller = useRef<HTMLElement>(null);
  return (
    <ShellSlotsProvider
      headerActions={actions}
      headerTakeover={takeover}
      onHeaderTakeover={() => {}}
      rail={rail}
      scroller={scroller}
      onHideWriteEntry={setWriteHidden}
      onHideRail={setRailHidden}
    >
      <header>
        <div ref={setTakeover} />
        <div ref={setActions} />
      </header>
      <main
        ref={scroller}
        data-write-hidden={writeHidden}
        data-rail-hidden={railHidden}
      >
        {children}
      </main>
      <aside aria-label="補足" ref={setRail} />
    </ShellSlotsProvider>
  );
}

/**
 * The shell's half of a screen under test: the header slots, the right rail
 * (`complementary` 補足), the toasts and the editor of a memo it opens, on a
 * fixed `today`. For a screen that uses `HeaderActions`, `HeaderTakeover`,
 * `Rail` or `useOpenMemo`, without drawing the whole `AppShell`.
 */
export function withShell(
  element: ReactElement,
  today = "2026-06-20",
): ReactElement {
  return withToasts(
    <TodayProvider today={today}>
      <MemoOpenerProvider>
        <Shell>{element}</Shell>
      </MemoOpenerProvider>
    </TodayProvider>,
  );
}
