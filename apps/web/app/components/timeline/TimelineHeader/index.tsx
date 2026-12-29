"use client";

import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  HeaderActions,
  HeaderTakeover,
  useHiddenWriteEntry,
} from "@/components/layout/ShellSlots";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { IconButtonLink } from "@/components/ui/IconButtonLink";
import { SearchField } from "@/components/ui/SearchField";
import { DateJump } from "../DateJump";
import { compactSearch, type TimelineSearch, timelineModeOf } from "../search";
import { useTimelineJump } from "../TimelineJump";

/**
 * The timeline's header controls: the way to P-11 on a narrow screen, the
 * filter and the calendar. Opening the
 * filter puts its field where the title was and takes 「メモを書く」 away
 * until it is closed; Enter filters. Under it stands what the list is now, with
 * the way back to the whole of it.
 */
export function TimelineHeader({
  search,
}: Readonly<{ search: TimelineSearch }>) {
  const navigate = useNavigate();
  const jump = useTimelineJump(search);
  const [opened, setOpened] = useState(false);
  const mode = timelineModeOf(search);
  const keyword = mode.kind === "memo" ? null : mode.keyword;
  const filtering = opened || keyword !== null;
  useHiddenWriteEntry(filtering);
  const opener = useRef<HTMLButtonElement>(null);
  const wasFiltering = useRef(filtering);
  useEffect(() => {
    // What closed the filter — its way back, 「絞り込みを解除」 — left with it.
    if (
      wasFiltering.current &&
      !filtering &&
      document.activeElement === document.body
    ) {
      opener.current?.focus({ preventScroll: true });
    }
    wasFiltering.current = filtering;
  }, [filtering]);

  const goto = (next: TimelineSearch) =>
    void navigate({ to: "/", search: compactSearch(next) });
  const leave = () => {
    setOpened(false);
    if (keyword !== null) goto({ date: search.date });
  };

  return (
    <>
      {filtering ? (
        <HeaderTakeover>
          <IconButton
            icon="back"
            label="絞り込みを閉じる"
            placement="round"
            onClick={leave}
          />
          <FilterField
            keyword={keyword ?? ""}
            onFilter={(q) =>
              goto({ q: q === "" ? undefined : q, date: search.date })
            }
          />
        </HeaderTakeover>
      ) : null}
      <HeaderActions>
        {filtering ? null : (
          <>
            {/* The sidebar has P-11 on a wide screen, and the glass is free
                for the filter there. */}
            <span className="flex lg:hidden">
              <IconButtonLink
                to="/search"
                icon="search"
                label="検索"
                placement="round"
              />
            </span>
            <IconButton
              ref={opener}
              icon="settings"
              wideIcon="search"
              label="タイムラインを絞り込む"
              placement="round"
              onClick={() => setOpened(true)}
            />
          </>
        )}
        <DateJump date={search.date} onJump={jump} />
      </HeaderActions>
      {keyword === null ? null : (
        <div className="mb-md flex min-h-step items-center justify-between gap-md font-base lg:mb-xl">
          <p className="text-body font-medium">タイムライン内のメモ</p>
          <Button variant="text-sm-muted" onClick={leave}>
            絞り込みを解除
          </Button>
        </div>
      )}
    </>
  );
}

function FilterField({
  keyword,
  onFilter,
}: Readonly<{ keyword: string; onFilter: (keyword: string) => void }>) {
  const [value, setValue] = useState(keyword);
  // The browser's back changes the keyword under the field.
  const [filtered, setFiltered] = useState(keyword);
  if (filtered !== keyword) {
    setFiltered(keyword);
    setValue(keyword);
  }
  const input = useRef<HTMLInputElement>(null);
  const [openedEmpty] = useState(keyword === "");
  useEffect(() => {
    if (openedEmpty) input.current?.focus({ preventScroll: true });
  }, [openedEmpty]);
  return (
    <SearchField
      ref={input}
      label="タイムラインを絞り込む"
      placeholder="キーワード"
      value={value}
      onChange={setValue}
      onClear={() => {
        setValue("");
        input.current?.focus({ preventScroll: true });
      }}
      onSubmit={() => onFilter(value.trim())}
    />
  );
}
