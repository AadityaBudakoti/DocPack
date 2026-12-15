import { createContext, useContext } from "react";

export interface ShellContextValue {
  /** The shell is narrower than its breakpoint: sidebar becomes a drawer, header shows menu buttons. */
  compact: boolean;
  /** Mobile navigation drawer state. */
  navOpen: boolean;
  setNavOpen: (open: boolean) => void;
  /** A sidebar was passed to the shell (so the header offers a button to open it on small screens). */
  hasSidebar: boolean;
  /** The element that scrolls the main content (fill mode), or null when the page itself scrolls. */
  getScrollElement: () => HTMLElement | null;
  /** Id of the sidebar drawer, for aria-controls. */
  navId: string;
}

export const ShellContext = createContext<ShellContextValue | null>(null);
export const useShell = () => useContext(ShellContext);
