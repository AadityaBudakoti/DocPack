import type { ReactNode } from "react";
import { Popover as P } from "radix-ui";
import { cx } from "../utils";
import "./menu.css";

export interface PopoverProps {
  /** Trigger element (receives aria-expanded / aria-controls automatically). */
  children: ReactNode;
  /** What the popover shows. */
  content: ReactNode;
  /** Whether it is shown (controlled). */
  open?: boolean;
  /** Called with the new open state; `false` when it is dismissed (close button, Escape, backdrop). */
  onOpenChange?: (open: boolean) => void;
  /** Side of the trigger it opens on (flips when there is no room). Default "bottom". */
  side?: "top" | "bottom" | "left" | "right";
  /** Alignment against the trigger. Default "center". */
  align?: "start" | "center" | "end";
  /** Accessible name for the panel when it has no visible heading. */
  label?: string;
  /** Extra class on the root element. */
  className?: string;
  /** Keep focus on the trigger when opening (for pickers driven from a text field). */
  preventAutoFocus?: boolean;
}

/** Floating glass panel anchored to a trigger. Flips and shifts to stay on screen. */
export function Popover({ children, content, open, onOpenChange, side = "bottom", align = "center", label, className, preventAutoFocus }: PopoverProps) {
  return (
    <P.Root open={open} onOpenChange={onOpenChange}>
      <P.Trigger asChild>{children}</P.Trigger>
      <P.Portal>
        <P.Content
          className={cx("lk-popover lk-glass", className)}
          side={side}
          align={align}
          sideOffset={8}
          collisionPadding={10}
          aria-label={label}
          onOpenAutoFocus={preventAutoFocus ? (e) => e.preventDefault() : undefined}
        >
          {content}
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}

export interface AnchoredPopoverProps {
  /** Viewport rectangle to anchor to (a text selection); null hides it. */
  rect: { x: number; y: number; width: number; height: number } | null;
  /** Whether it is shown (controlled). */
  open: boolean;
  /** Called with the new open state; `false` when it is dismissed (close button, Escape, backdrop). */
  onOpenChange?: (open: boolean) => void;
  /** Popover content. */
  children: ReactNode;
  /** Above or below the rectangle. Default "bottom". */
  side?: "top" | "bottom";
  /** Alignment against the rectangle. Default "center". */
  align?: "start" | "center" | "end";
  /** Extra class on the root element. */
  className?: string;
  /** Accessible name of the popover. */
  label?: string;
}

/** Popover positioned against an arbitrary rectangle (a text selection, a caret). */
export function AnchoredPopover({
  rect,
  open,
  onOpenChange,
  children,
  side = "top",
  align = "center",
  className,
  label,
}: AnchoredPopoverProps) {
  return (
    <P.Root open={open && !!rect} onOpenChange={onOpenChange}>
      <P.Anchor
        virtualRef={{
          current: {
            getBoundingClientRect: () => DOMRect.fromRect(rect ?? { x: 0, y: 0, width: 0, height: 0 }),
          },
        }}
      />
      <P.Portal>
        <P.Content
          className={cx("lk-popover lk-glass", className)}
          side={side}
          align={align}
          sideOffset={8}
          collisionPadding={10}
          aria-label={label}
          // Never steal focus from the document being edited.
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
        >
          {children}
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}
