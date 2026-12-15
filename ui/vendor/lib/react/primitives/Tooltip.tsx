import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { Tooltip as T } from "radix-ui";
import { Kbd } from "./shortcut";
import "./tooltip.css";

/** Wrap your app (or toolbar) once: tooltips then share one delay, like macOS. */
const HasProvider = createContext(false);

export interface TooltipProviderProps {
  /** Part of the app whose tooltips share one delay. */
  children: ReactNode;
  /** Hover delay before the first tooltip, in ms. */
  delay?: number;
}

export function TooltipProvider({ children, delay = 700 }: TooltipProviderProps) {
  return (
    <T.Provider delayDuration={delay} skipDelayDuration={400}>
      <HasProvider.Provider value={true}>{children}</HasProvider.Provider>
    </T.Provider>
  );
}

export interface TooltipProps {
  /** The element that shows the tooltip on hover and focus. */
  children: ReactNode;
  /** Tooltip text. */
  label: ReactNode;
  /** Keyboard shortcut shown after the text ("Mod+B"). */
  shortcut?: string;
  /** Side it appears on. Default "bottom". */
  side?: "top" | "bottom" | "left" | "right";
}

/**
 * Hover/focus hint. Describes the control (aria-describedby); it is not its name,
 * so icon buttons still need their own aria-label.
 */
export function Tooltip({ children, label, shortcut, side = "bottom" }: TooltipProps) {
  // Works without a TooltipProvider too (it just won't share the delay with others).
  const provided = useContext(HasProvider);
  const root = (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content className="lk-tooltip" side={side} sideOffset={6} collisionPadding={8}>
          {label}
          {shortcut && (
            <span className="lk-tooltip__kbd">
              <Kbd combo={shortcut} />
            </span>
          )}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
  return provided ? root : <T.Provider delayDuration={700} skipDelayDuration={400}>{root}</T.Provider>;
}
