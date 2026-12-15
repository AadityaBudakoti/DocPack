import { forwardRef, useEffect, useRef, useState } from "react";
import { Kbd, formatShortcut } from "../../primitives/shortcut";
import { cx } from "../../utils";
import { Icons } from "../shared/icons";
import { TextInput, type TextInputProps } from "../text-input/TextInput";
import "./search-input.css";

export interface SearchInputProps extends Omit<TextInputProps, "type" | "leadingIcon" | "clearable"> {
  /** Global shortcut that focuses the box, e.g. "Mod+K" (⌘K on Apple, Ctrl+K elsewhere). Shown as a hint while empty. Pass null for none. Default "Mod+K". */
  shortcut?: string | null;
  /** Called on Enter with the current text. */
  onSearch?: (query: string) => void;
}

/**
 * Generic search box: magnifier, clear button, ⌘K / Ctrl+K hint and shortcut, Esc
 * clears then leaves. (Social's SearchField is the iOS variant with a Cancel button.)
 */
export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput({ shortcut = "Mod+K", onSearch, value: valueProp, defaultValue = "", onValueChange, placeholder = "Search", className, onKeyDown, ...rest }, ref) {
  const [inner, setInner] = useState(defaultValue);
  const value = valueProp ?? inner;
  const el = useRef<HTMLInputElement | null>(null);
  const [focused, setFocused] = useState(false);
  const set = (v: string) => {
    if (valueProp === undefined) setInner(v);
    onValueChange?.(v);
  };
  useEffect(() => {
    if (!shortcut) return;
    const keys = shortcut.toLowerCase().split("+");
    const key = keys[keys.length - 1]!;
    const onKey = (e: KeyboardEvent) => {
      const mod = keys.includes("mod") ? (/(Mac|iPhone|iPad)/.test(navigator.platform) ? e.metaKey : e.ctrlKey) : true;
      if (mod && e.key.toLowerCase() === key && !e.altKey) {
        e.preventDefault();
        el.current?.focus();
        el.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcut]);
  return (
    <TextInput
      {...rest}
      ref={(n) => {
        el.current = n;
        if (typeof ref === "function") ref(n);
        else if (ref) ref.current = n;
      }}
      type="search"
      role="searchbox"
      enterKeyHint="search"
      autoComplete="off"
      className={cx("lk-search", className)}
      leadingIcon={Icons.search}
      clearable
      clearLabel="Clear search"
      placeholder={placeholder}
      aria-keyshortcuts={shortcut ? formatShortcut(shortcut, false).join("+").replace("Ctrl", "Control") : undefined}
      value={value}
      onValueChange={set}
      onFocus={(e) => {
        setFocused(true);
        rest.onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        rest.onBlur?.(e);
      }}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.key === "Escape") {
          if (value) {
            e.preventDefault();
            set("");
          } else e.currentTarget.blur();
        } else if (e.key === "Enter") onSearch?.(value);
      }}
      endSlot={shortcut && !value && !focused ? <span className="lk-search__kbd"><Kbd combo={shortcut} /></span> : undefined}
    />
  );
});
