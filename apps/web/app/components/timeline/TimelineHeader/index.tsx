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
import { SearchField } from "@/components/ui/SearchField";
import { DateJump } from "../DateJump";
import { compactSearch, type TimelineSearch } from "../search";

/**
 * The timeline's header controls: the filter and the calendar. Opening the
 * filter puts its field where the title was and takes 「メモを書く」 away
 * until it is closed; Enter filters. Under it stands what the list is now, with
 * the way back to the whole of it.
 */
export function TimelineHeader({
  search,
}: Readonly<{ search: TimelineSearch }>) {
  const navigate = useNavigate();
  const [opened, setOpened] = useState(false);
  const filtering = opened || search.q !== undefined;
  useHiddenWriteEntry(filtering);

  const goto = (next: TimelineSearch) =>
    void navigate({ to: "/", search: compactSearch(next) });
  const leave = () => {
    setOpened(false);
    if (search.q !== undefined) goto({ date: search.date });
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
            key={search.q ?? ""}
            keyword={search.q ?? ""}
            onFilter={(q) =>
              goto({ q: q === "" ? undefined : q, date: search.date })
            }
          />
        </HeaderTakeover>
      ) : null}
      <HeaderActions>
        {filtering ? null : (
          <IconButton
            icon="search"
            label="タイムラインを絞り込む"
            placement="round"
            onClick={() => setOpened(true)}
          />
        )}
        <DateJump
          date={search.date}
          onJump={(date) => goto({ date, q: search.q })}
        />
      </HeaderActions>
      {search.q === undefined ? null : (
        <div className="flex items-center justify-between gap-md pb-xl font-base">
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
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (keyword === "") input.current?.focus();
  }, [keyword]);
  return (
    <SearchField
      ref={input}
      label="タイムラインを絞り込む"
      placeholder="キーワード"
      value={value}
      onChange={setValue}
      onClear={() => {
        setValue("");
        input.current?.focus();
      }}
      onSubmit={() => onFilter(value.trim())}
    />
  );
}
