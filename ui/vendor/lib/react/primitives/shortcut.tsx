import { Fragment, useSyncExternalStore } from "react";
import { isApplePlatform } from "../command/CommandPalette";

const MAC: Record<string, string> = { mod: "⌘", cmd: "⌘", ctrl: "⌃", alt: "⌥", option: "⌥", shift: "⇧", enter: "↩", backspace: "⌫", delete: "⌦", escape: "esc", tab: "⇥", up: "↑", down: "↓", left: "←", right: "→" };
const PC: Record<string, string> = { mod: "Ctrl", cmd: "Ctrl", ctrl: "Ctrl", alt: "Alt", option: "Alt", shift: "Shift", enter: "Enter", backspace: "Backspace", delete: "Del", escape: "Esc", tab: "Tab", up: "↑", down: "↓", left: "←", right: "→" };

/**
 * "Mod+Shift+K" → ["⌘", "⇧", "K"] on Apple platforms, ["Ctrl", "Shift", "K"] elsewhere.
 * Write shortcuts once with "Mod" and they render correctly for every user.
 */
export function formatShortcut(combo: string, apple = isApplePlatform()): string[] {
  const map = apple ? MAC : PC;
  const keys = combo.split("+").map((k) => k.trim()).filter(Boolean);
  // macOS convention orders modifiers ⌃⌥⇧⌘.
  if (apple) {
    const order = ["ctrl", "alt", "option", "shift", "mod", "cmd"];
    keys.sort((a, b) => {
      const ia = order.indexOf(a.toLowerCase());
      const ib = order.indexOf(b.toLowerCase());
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
  }
  return keys.map((k) => map[k.toLowerCase()] ?? (k.length === 1 ? k.toUpperCase() : k));
}

/** Spoken form for screen readers: "Command Shift K". */
export function speakShortcut(combo: string, apple = isApplePlatform()): string {
  const names: Record<string, string> = apple
    ? { mod: "Command", cmd: "Command", ctrl: "Control", alt: "Option", option: "Option", shift: "Shift" }
    : { mod: "Control", cmd: "Control", ctrl: "Control", alt: "Alt", option: "Alt", shift: "Shift" };
  return combo.split("+").map((k) => names[k.trim().toLowerCase()] ?? k.trim()).join(" ");
}

const noop = () => () => {};
/**
 * Platform check that is safe with server rendering: the server and the first client
 * render both say "not Apple", then it updates. Avoids a hydration mismatch on Macs.
 */
export function useIsApple(): boolean {
  return useSyncExternalStore(noop, isApplePlatform, () => false);
}

export interface KbdProps {
  /** e.g. "Mod+B" */
  combo: string;
  /** Extra class on the root element. */
  className?: string;
}

/** Renders a shortcut. Apple style joins symbols tightly (⌘B); others use separate keys. */
export function Kbd({ combo, className }: KbdProps) {
  const apple = useIsApple();
  const keys = formatShortcut(combo, apple);
  return (
    <>
      <kbd className={["lk-kbd", className].filter(Boolean).join(" ")} aria-hidden="true">
        {apple
          ? keys.join("")
          : keys.map((k, i) => (
              <Fragment key={i}>
                {i > 0 && "+"}
                {k}
              </Fragment>
            ))}
      </kbd>
      <span className="lk-sr-only">{speakShortcut(combo, apple)}</span>
    </>
  );
}
