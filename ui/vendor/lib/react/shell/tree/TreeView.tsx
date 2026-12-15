import { useCallback, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { useReducedMotion } from "../../provider";
import { useControllableState } from "../../hooks";
import { cx } from "../../utils";
import { Icon, type Size } from "../internal";
import { Spinner } from "../spinner/Spinner";
import "./tree.css";

export interface TreeNode {
  /** Unique id across the whole tree. */
  id: string;
  /** Visible text; also used for type-ahead. */
  label: string;
  /** Icon, or a function of the expanded state (open/closed folder). */
  icon?: ReactNode | ((expanded: boolean) => ReactNode);
  /** Child nodes. Leave undefined and set `hasChildren` to load them on first expand. */
  children?: TreeNode[];
  /** Has children that are loaded lazily with `loadChildren`. */
  hasChildren?: boolean;
  /** Can be focused but not selected, checked or expanded. */
  disabled?: boolean;
  /** Small trailing text (a count, a size). */
  meta?: string;
}

export interface TreeViewProps {
  /** Top-level nodes. */
  data: TreeNode[];
  /** Required accessible name of the tree ("Files"). */
  label: string;
  /** Ids of expanded nodes (controlled). */
  expanded?: string[];
  /** Initially expanded nodes when uncontrolled. */
  defaultExpanded?: string[];
  /** Called when a node expands or collapses. */
  onExpandedChange?: (ids: string[]) => void;
  /**
   * Selected ids (or, with `checkboxes`, checked ids: every fully checked node including parents).
   * Controlled.
   */
  value?: string[];
  /** Initial selection when uncontrolled. */
  defaultValue?: string[];
  /** Called with the new selection / checked set. */
  onValueChange?: (ids: string[]) => void;
  /** single (default): one selected node. multiple: Ctrl/⌘-click, Shift-click, Space and Shift+arrows. none: focus only. */
  selectionMode?: "single" | "multiple" | "none";
  /** Single mode: selection moves with the arrow keys (like Finder). Default false: Enter/Space/click selects. */
  selectionFollowsFocus?: boolean;
  /** Show tri-state checkboxes: checking a parent checks everything under it; a partly checked parent shows a dash. */
  checkboxes?: boolean;
  /** Loads children of a node with `hasChildren` the first time it expands. Rejecting shows a retry message. */
  loadChildren?: (node: TreeNode) => Promise<TreeNode[]>;
  /** Called on Enter or double-click (open the file). */
  onAction?: (node: TreeNode) => void;
  /** sm 26px rows, md 30px (default), lg 38px. 44px on touch screens. */
  size?: Size;
  className?: string;
}

interface Flat {
  node: TreeNode;
  level: number;
  parent: string | null;
}

type Check = true | false | "mixed";

/**
 * WAI-ARIA tree view: ↑ ↓ move, → expands or goes to the first child, ← collapses or goes to the parent,
 * Home / End, * expands siblings, typing jumps to a matching label. Optional multi-select, lazy children
 * with a spinner, and tri-state checkboxes.
 */
export function TreeView({
  data,
  label,
  expanded,
  defaultExpanded = [],
  onExpandedChange,
  value,
  defaultValue = [],
  onValueChange,
  selectionMode = "single",
  selectionFollowsFocus = false,
  checkboxes = false,
  loadChildren,
  onAction,
  size = "md",
  className,
}: TreeViewProps) {
  const reduced = useReducedMotion();
  const [open, setOpen] = useControllableState(expanded, defaultExpanded, onExpandedChange, "TreeView");
  const [sel, setSel] = useControllableState(value, defaultValue, onValueChange, "TreeView");
  const [loaded, setLoaded] = useState<Record<string, TreeNode[]>>({});
  const [loading, setLoading] = useState<Record<string, boolean>>({});
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const [focusId, setFocusId] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const root = useRef<HTMLUListElement>(null);
  const anchor = useRef<string | null>(null);
  const typed = useRef({ text: "", t: 0 });

  const openSet = useMemo(() => new Set(open), [open]);
  const selSet = useMemo(() => new Set(sel), [sel]);
  const kids = useCallback((n: TreeNode) => n.children ?? loaded[n.id], [loaded]);
  const isParent = useCallback((n: TreeNode) => !!kids(n)?.length || (!!n.hasChildren && !(n.id in loaded)), [kids, loaded]);

  // Every node we know of (for parents and tri-state), and the visible order.
  const { byId, parentOf, visible } = useMemo(() => {
    const byId = new Map<string, TreeNode>();
    const parentOf = new Map<string, string | null>();
    const visible: Flat[] = [];
    const walk = (nodes: TreeNode[], level: number, parent: string | null, show: boolean) => {
      for (const n of nodes) {
        byId.set(n.id, n);
        parentOf.set(n.id, parent);
        if (show) visible.push({ node: n, level, parent });
        const c = kids(n);
        if (c) walk(c, level + 1, n.id, show && openSet.has(n.id));
      }
    };
    walk(data, 1, null, true);
    return { byId, parentOf, visible };
  }, [data, kids, openSet]);

  const checkState = useCallback(
    (n: TreeNode): Check => {
      const c = kids(n);
      if (!c?.length) return selSet.has(n.id);
      let all = true;
      let any = false;
      for (const k of c) {
        const s = checkState(k);
        if (s !== true) all = false;
        if (s !== false) any = true;
      }
      return all ? true : any ? "mixed" : false;
    },
    [kids, selSet],
  );

  const current = focusId && visible.some((v) => v.node.id === focusId) ? focusId : (visible.find((v) => selSet.has(v.node.id))?.node.id ?? visible[0]?.node.id ?? null);

  const focusNode = (id: string) => {
    setFocusId(id);
    root.current?.querySelector<HTMLElement>(`[data-tree-id="${CSS.escape(id)}"]`)?.focus();
  };

  const expand = async (n: TreeNode, on: boolean) => {
    if (n.disabled || !isParent(n)) return;
    if (!on) {
      setOpen(open.filter((x) => x !== n.id));
      return;
    }
    if (!openSet.has(n.id)) setOpen([...open, n.id]);
    if (!n.children && !(n.id in loaded) && loadChildren && !loading[n.id]) {
      setLoading((l) => ({ ...l, [n.id]: true }));
      setFailed((f) => ({ ...f, [n.id]: false }));
      try {
        const c = await loadChildren(n);
        setLoaded((l) => ({ ...l, [n.id]: c }));
        setStatus(`${n.label}: ${c.length === 0 ? "empty" : `${c.length} item${c.length === 1 ? "" : "s"} loaded`}`);
        // A checked parent stays checked: its new children come in checked.
        if (checkboxes && selSet.has(n.id) && c.length) setSel([...sel, ...c.map((k) => k.id).filter((id) => !selSet.has(id))]);
      } catch {
        setFailed((f) => ({ ...f, [n.id]: true }));
        setStatus(`Couldn’t load ${n.label}`);
      } finally {
        setLoading((l) => ({ ...l, [n.id]: false }));
      }
    }
  };

  const toggleCheck = (n: TreeNode) => {
    if (n.disabled) return;
    const next = new Set(sel);
    const on = checkState(n) !== true;
    const apply = (x: TreeNode) => {
      if (x.disabled && x !== n) return;
      if (on) next.add(x.id);
      else next.delete(x.id);
      kids(x)?.forEach(apply);
    };
    apply(n);
    // Re-derive ancestors: fully checked parents are in the set, others are not.
    let p = parentOf.get(n.id) ?? null;
    while (p) {
      const pn = byId.get(p)!;
      const c = kids(pn) ?? [];
      if (c.length && c.every((k) => next.has(k.id))) next.add(p);
      else next.delete(p);
      p = parentOf.get(p) ?? null;
    }
    setSel([...next]);
  };

  const select = (n: TreeNode, how: "replace" | "toggle" | "range") => {
    if (n.disabled || selectionMode === "none") return;
    if (checkboxes) return toggleCheck(n);
    if (selectionMode === "single" || how === "replace") {
      setSel([n.id]);
      anchor.current = n.id;
      return;
    }
    if (how === "toggle") {
      setSel(selSet.has(n.id) ? sel.filter((x) => x !== n.id) : [...sel, n.id]);
      anchor.current = n.id;
      return;
    }
    const a = visible.findIndex((v) => v.node.id === (anchor.current ?? n.id));
    const b = visible.findIndex((v) => v.node.id === n.id);
    const [lo, hi] = a < b ? [a, b] : [b, a];
    setSel(visible.slice(Math.max(0, lo), hi + 1).filter((v) => !v.node.disabled).map((v) => v.node.id));
  };

  const onKey = (e: KeyboardEvent<HTMLUListElement>) => {
    if (!current) return;
    const i = visible.findIndex((v) => v.node.id === current);
    const it = visible[i];
    if (!it) return;
    const n = it.node;
    const move = (j: number) => {
      const t = visible[Math.max(0, Math.min(visible.length - 1, j))];
      if (!t) return;
      focusNode(t.node.id);
      if (e.shiftKey && selectionMode === "multiple" && !checkboxes) select(t.node, "range");
      else if (selectionFollowsFocus && selectionMode === "single" && !checkboxes) select(t.node, "replace");
    };
    if (e.key.length > 1) typed.current.text = ""; // navigation keys end a type-ahead run
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const inKey = rtl ? "ArrowLeft" : "ArrowRight";
    const outKey = rtl ? "ArrowRight" : "ArrowLeft";
    switch (e.key) {
      case "ArrowDown":
        move(i + 1);
        break;
      case "ArrowUp":
        move(i - 1);
        break;
      case "Home":
        move(0);
        break;
      case "End":
        move(visible.length - 1);
        break;
      case inKey:
        if (isParent(n) && !n.disabled) {
          if (!openSet.has(n.id) || failed[n.id]) void expand(n, true);
          else {
            const first = visible[i + 1];
            if (first && first.parent === n.id) focusNode(first.node.id);
          }
        }
        break;
      case outKey:
        if (isParent(n) && openSet.has(n.id)) void expand(n, false);
        else if (it.parent) focusNode(it.parent);
        break;
      case "Enter":
        if (selectionMode !== "none" && !checkboxes) select(n, "replace");
        if (failed[n.id]) void expand(n, true);
        onAction?.(n);
        break;
      case " ":
        select(n, selectionMode === "multiple" ? "toggle" : "replace");
        break;
      case "*": {
        const sibs = visible.filter((v) => v.parent === it.parent && isParent(v.node) && !v.node.disabled);
        setOpen([...new Set([...open, ...sibs.map((v) => v.node.id)])]);
        sibs.filter((v) => !kids(v.node)).forEach((v) => void expand(v.node, true));
        break;
      }
      case "a":
      case "A":
        if ((e.ctrlKey || e.metaKey) && selectionMode === "multiple" && !checkboxes) {
          setSel(visible.filter((v) => !v.node.disabled).map((v) => v.node.id));
          break;
        }
        return typeahead(e, i);
      default:
        return typeahead(e, i);
    }
    e.preventDefault();
  };

  const typeahead = (e: KeyboardEvent, i: number) => {
    if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey || e.key === " ") return;
    const now = Date.now();
    const t = typed.current;
    t.text = now - t.t > 600 ? e.key.toLowerCase() : t.text + e.key.toLowerCase();
    t.t = now;
    // Repeating one letter cycles through matches; a longer prefix searches from the current item.
    const same = t.text.split("").every((c) => c === t.text[0]);
    const q = same ? t.text[0]! : t.text;
    const start = same || t.text.length === 1 ? i + 1 : i;
    for (let k = 0; k < visible.length; k++) {
      const v = visible[(start + k) % visible.length]!;
      if (v.node.label.toLowerCase().startsWith(q)) {
        focusNode(v.node.id);
        break;
      }
    }
    e.preventDefault();
  };

  const onRowClick = (n: TreeNode, e: MouseEvent) => {
    setFocusId(n.id);
    if ((e.target as HTMLElement).closest(".lk-tree__twisty")) return;
    if (checkboxes) return toggleCheck(n);
    if (selectionMode === "multiple" && (e.metaKey || e.ctrlKey)) select(n, "toggle");
    else if (selectionMode === "multiple" && e.shiftKey) select(n, "range");
    else select(n, "replace");
  };

  // Rendered flat (one list, hierarchy in aria-level / setsize / posinset): each item's accessible
  // name is then exactly its own row, never the text of the items nested under it.
  const renderFlat = (): ReactNode =>
    visible.flatMap(({ node: n, level, parent: pid }) => {
      const sibs = pid === null ? data : (kids(byId.get(pid)!) ?? []);
      const idx = sibs.indexOf(n);
      const parent = isParent(n);
      const isOpen = parent && openSet.has(n.id);
      const c = kids(n);
      const ck = checkboxes ? checkState(n) : undefined;
      const icon = typeof n.icon === "function" ? n.icon(isOpen) : n.icon;
      const notePad = { paddingInlineStart: `calc(${level} * var(--_indent) + 26px)` };
      // Status rows are inert tree items one level down, so the tree only ever contains tree items.
      const note = { role: "treeitem" as const, "aria-disabled": true, "aria-level": level + 1, "aria-setsize": 1, "aria-posinset": 1 };
      const out: ReactNode[] = [
        <li
          key={n.id}
          role="treeitem"
          className="lk-tree__item"
          data-tree-id={n.id}
          tabIndex={current === n.id ? 0 : -1}
          aria-level={level}
          aria-setsize={sibs.length}
          aria-posinset={idx + 1}
          aria-expanded={parent ? isOpen : undefined}
          aria-selected={!checkboxes && selectionMode !== "none" ? selSet.has(n.id) : undefined}
          aria-checked={checkboxes ? ck : undefined}
          aria-disabled={n.disabled || undefined}
          aria-busy={loading[n.id] || undefined}
          onFocus={(e) => {
            if (e.target === e.currentTarget) setFocusId(n.id);
          }}
        >
          <div
            className="lk-tree__row"
            style={{ paddingInlineStart: `calc(${level - 1} * var(--_indent) + 4px)` }}
            data-selected={(!checkboxes && selSet.has(n.id)) || undefined}
            onClick={(e) => onRowClick(n, e)}
            onDoubleClick={() => {
              if (parent) void expand(n, !isOpen);
              onAction?.(n);
            }}
          >
            <span
              className="lk-tree__twisty"
              aria-hidden="true"
              data-open={isOpen || undefined}
              onClick={() => {
                setFocusId(n.id);
                if (parent) void expand(n, !isOpen);
              }}
            >
              {parent && Icon.chevronRight()}
            </span>
            {checkboxes && (
              <span className="lk-tree__check" aria-hidden="true" data-state={ck === "mixed" ? "mixed" : ck ? "on" : "off"}>
                {ck === "mixed" ? Icon.minus() : ck ? Icon.check() : null}
              </span>
            )}
            {icon != null && (
              <span className="lk-tree__icon" aria-hidden="true">
                {icon}
              </span>
            )}
            <span className="lk-tree__label">
              {n.label}
            </span>
            {n.meta && " "}
            {n.meta && (
              <span className="lk-tree__meta">
                {n.meta}
              </span>
            )}
          </div>
        </li>,
      ];
      if (isOpen && loading[n.id])
        out.push(
          <li key={`${n.id}~note`} {...note} className="lk-tree__note" style={notePad}>
            <Spinner size="sm" decorative />
            Loading…
          </li>,
        );
      else if (isOpen && failed[n.id])
        out.push(
          <li key={`${n.id}~note`} {...note} className="lk-tree__note lk-tree__note--error" style={notePad}>
            Couldn’t load.{" "}
            <button type="button" tabIndex={-1} onClick={() => void expand(n, true)}>
              Retry
            </button>
            <span className="lk-sr-only"> Press Enter on {n.label} to retry.</span>
          </li>,
        );
      else if (isOpen && c && c.length === 0)
        out.push(
          <li key={`${n.id}~note`} {...note} className="lk-tree__note" style={notePad}>
            Empty
          </li>,
        );
      return out;
    });

  return (
    <div className={cx("lk-tree", className)} data-size={size} data-still={reduced || undefined}>
      <ul
        ref={root}
        role="tree"
        aria-label={label}
        aria-multiselectable={(!checkboxes && selectionMode === "multiple") || undefined}
        className="lk-tree__root"
        onKeyDown={onKey}
      >
        {renderFlat()}
      </ul>
      <span className="lk-sr-only" role="status">
        {status}
      </span>
    </div>
  );
}
