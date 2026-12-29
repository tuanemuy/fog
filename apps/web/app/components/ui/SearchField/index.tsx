import type { ChangeEvent, FormEvent, KeyboardEvent, Ref } from "react";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/IconButton";

/** The ceiling a keyword is typed against, the same wherever one is typed. */
const KEYWORD_MAX = 500;

const BOX_CLASS =
  "flex items-center gap-md rounded-control bg-surface p-(--pad-search) has-[input:focus-visible]:inset-ring-(length:--border-field) has-[input:focus-visible]:inset-ring-dock has-[input:focus-visible]:outline-hidden";

const INPUT_CLASS =
  "min-w-[0] flex-1 bg-transparent font-base text-field font-medium text-ink outline-none placeholder:text-muted";

export type SearchFieldProps = Readonly<{
  /** The input's accessible name: what typing here searches. */
  label: string;
  placeholder?: string | undefined;
  value: string;
  onChange: (value: string) => void;
  /** Empties the input; the × is drawn while there is something to empty. */
  onClear: () => void;
  ref?: Ref<HTMLInputElement> | undefined;
  onKeyDown?: ((event: KeyboardEvent<HTMLInputElement>) => void) | undefined;
  /**
   * Enter submits the field as a form of its own. A field inside another form
   * takes none — a form may not nest one — and answers Enter on `onKeyDown`.
   */
  onSubmit?: (() => void) | undefined;
}>;

/**
 * The keyword field every screen searches from: the search screen, the
 * timeline's filter and the memo picker. The box has the text field's focus
 * line while the input has the focus; the × keeps a ring of its own.
 */
export function SearchField({
  label,
  placeholder,
  value,
  onChange,
  onClear,
  ref,
  onKeyDown,
  onSubmit,
}: SearchFieldProps) {
  const field = (
    <>
      <span className="flex shrink-0 text-muted">
        <Icon name="keyword" size="lg" />
      </span>
      <input
        ref={ref}
        type="text"
        value={value}
        placeholder={placeholder}
        aria-label={label}
        onChange={(event: ChangeEvent<HTMLInputElement>) =>
          onChange(event.target.value)
        }
        onKeyDown={onKeyDown}
        maxLength={KEYWORD_MAX}
        autoComplete="off"
        enterKeyHint="search"
        className={INPUT_CLASS}
      />
      {value === "" ? null : (
        <IconButton
          icon="close"
          label="検索語を消す"
          placement="bare"
          onClick={onClear}
        />
      )}
    </>
  );
  return (
    <search className="min-w-[0] flex-1">
      {onSubmit === undefined ? (
        <div className={BOX_CLASS}>{field}</div>
      ) : (
        <form
          className={BOX_CLASS}
          onSubmit={(event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          {field}
        </form>
      )}
    </search>
  );
}
