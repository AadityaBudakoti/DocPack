import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { useReducedMotion } from "../../provider";
import { useControllableState } from "../../hooks";
import { cx } from "../../utils";
import { Checkbox } from "../../checkbox/Checkbox";
import { DropdownMenu, type MenuEntry } from "../../primitives/Menu";
import { SegmentedControl } from "../../primitives/SegmentedControl";
import { Icon, dateFormat, dirOf, numberFormat, useElementWidth, type Size } from "../internal";
import { Pagination } from "../pagination/Pagination";
import { Skeleton } from "../skeleton/Skeleton";
import { EmptyState } from "../empty-state/EmptyState";
import "./table.css";

export type CellFormat = "text" | "number" | "compact" | "currency" | "percent" | "date" | "datetime";
export type SortDirection = "ascending" | "descending";
export interface DataTableSort {
  column: string;
  direction: SortDirection;
}
export type Density = "compact" | "regular" | "relaxed";

export interface DataTableColumn<T> {
  /** Unique id. */
  id: string;
  /** Header text (also used in the columns menu, the card layout and screen-reader labels). */
  header: string;
  /** Where the value comes from: a key of the row, or a function. Default: `row[id]`. */
  accessor?: keyof T | ((row: T) => unknown);
  /** Custom cell content. Receives the row and the value. Default: the value formatted with `format`. */
  cell?: (row: T, value: unknown) => ReactNode;
  /** How to format the value with Intl (default "text"). Numbers are right-aligned with equal-width digits. */
  format?: CellFormat;
  /** ISO currency code for `format: "currency"` (default "USD"). */
  currency?: string;
  /** Extra Intl options (NumberFormat or DateTimeFormat, depending on `format`). */
  formatOptions?: Intl.NumberFormatOptions & Intl.DateTimeFormatOptions;
  /** Can be sorted (default true). */
  sortable?: boolean;
  /** Value used for sorting when it differs from the displayed one. */
  sortValue?: (row: T) => string | number | Date | null | undefined;
  /** Cell alignment. Default "end" for numbers, currency and percent; "start" otherwise. */
  align?: "start" | "center" | "end";
  /** Starting width in px (resizable tables), or a minimum width in automatic layout. */
  width?: number;
  /** Narrowest width when resizing (default 64). */
  minWidth?: number;
  /** Can be hidden from the columns menu (default true). */
  hideable?: boolean;
}

export interface DataTableProps<T> {
  /** Rows. Sorted, paginated and formatted by the table; keep the array stable (memoise it) for speed. */
  data: T[];
  columns: DataTableColumn<T>[];
  /** Stable unique id per row (selection survives sorting and paging). */
  getRowId: (row: T) => string;
  /** Required table name (the `<caption>`); visually hidden unless `showCaption`. */
  caption: string;
  /** Show the caption as a visible title above the table. */
  showCaption?: boolean;
  /** Plain-text name of a row for labels ("Select Maya Patel", "Actions for Maya Patel"). Default: first column's text. */
  getRowLabel?: (row: T) => string;
  /** Show checkboxes for row selection with select-all. */
  selectable?: boolean;
  /** Selected row ids (controlled). */
  value?: string[];
  /** Initially selected ids when uncontrolled. */
  defaultValue?: string[];
  /** Called with the new selection. */
  onValueChange?: (ids: string[]) => void;
  /** Sort state (controlled). `null` = original order. */
  sort?: DataTableSort | null;
  /** Initial sort when uncontrolled. */
  defaultSort?: DataTableSort | null;
  /** Called when a header is pressed: ascending → descending → original order. */
  onSortChange?: (sort: DataTableSort | null) => void;
  /** Hidden column ids (controlled). */
  hiddenColumns?: string[];
  /** Initially hidden columns when uncontrolled. */
  defaultHiddenColumns?: string[];
  /** Called from the columns menu. */
  onHiddenColumnsChange?: (ids: string[]) => void;
  /** Row height (controlled): compact 32px, regular 44px, relaxed 56px. */
  density?: Density;
  /** Initial density when uncontrolled (default "regular"). */
  defaultDensity?: Density;
  /** Called from the density toggle. */
  onDensityChange?: (d: Density) => void;
  /** Columns can be resized by dragging the header edge or with ← → on its handle. */
  resizable?: boolean;
  /** Show skeleton rows and set aria-busy. */
  loading?: boolean;
  /** Number of skeleton rows (default: the page size, at most 8). */
  skeletonRows?: number;
  /** Content when there are no rows (default: a "No data yet" empty state). */
  empty?: ReactNode;
  /** Menu entries for a row's ⋯ menu. Return [] for rows without actions. */
  rowActions?: (row: T) => MenuEntry[];
  /** Makes rows open something: the first column becomes a button (keyboard), and clicking anywhere on the row works too. */
  onRowClick?: (row: T) => void;
  /** Extra controls at the start of the toolbar (search, filters). */
  toolbar?: ReactNode;
  /** Show the toolbar with the density toggle and columns menu (default true). */
  showToolbar?: boolean;
  /** Paginate (default true, 25 per page). A number sets the page size. false renders every row (in chunks, so the first paint stays fast). */
  pagination?: boolean | number;
  /** Current page, 1-based (controlled). */
  page?: number;
  /** Initial page when uncontrolled (default 1). */
  defaultPage?: number;
  /** Called when the page changes. Sorting returns to page 1. */
  onPageChange?: (page: number) => void;
  /** Page sizes offered (default [10, 25, 50, 100]). */
  pageSizeOptions?: number[];
  /** Header row sticks while the table scrolls (default true). */
  stickyHeader?: boolean;
  /** First column (and the checkboxes) stick while scrolling sideways (default true). */
  stickyFirstColumn?: boolean;
  /** Max height of the scroll area (px or CSS length), so the header can stick inside it. */
  maxHeight?: number | string;
  /** table, cards, or auto (default): cards when the table is narrower than `cardBreakpoint`. */
  layout?: "auto" | "table" | "cards";
  /** Width (px) below which the auto layout shows cards (default 640). */
  cardBreakpoint?: number;
  /** Noun used in counts ("orders"); default "rows". */
  itemLabel?: string;
  /** Locale for numbers, currency and dates. */
  locale?: string;
  /** Text size: sm 13px, md 14px (default), lg 15px. */
  size?: Size;
  className?: string;
  style?: CSSProperties;
}

const NUMERIC: CellFormat[] = ["number", "compact", "currency", "percent"];
const ROWH: Record<Density, number> = { compact: 32, regular: 44, relaxed: 56 };

function readValue<T>(row: T, col: DataTableColumn<T>): unknown {
  const a = col.accessor;
  if (typeof a === "function") return a(row);
  return (row as Record<string, unknown>)[(a as string) ?? col.id];
}

/** Formats a cell value with Intl. Missing values become an em dash, never "0" or "NaN". */
export function formatCellValue(v: unknown, format: CellFormat = "text", locale?: string, currency = "USD", opts: Intl.NumberFormatOptions & Intl.DateTimeFormatOptions = {}): string {
  if (v === null || v === undefined || v === "" || (typeof v === "number" && !Number.isFinite(v))) return "—";
  switch (format) {
    case "number":
      return typeof v === "number" ? numberFormat(locale, opts).format(v) : String(v);
    case "compact":
      return typeof v === "number" ? numberFormat(locale, { notation: "compact", maximumFractionDigits: 1, ...opts }).format(v) : String(v);
    case "currency":
      return typeof v === "number" ? numberFormat(locale, { style: "currency", currency, ...opts }).format(v) : String(v);
    case "percent":
      return typeof v === "number" ? numberFormat(locale, { style: "percent", maximumFractionDigits: 1, ...opts }).format(v) : String(v);
    case "date":
    case "datetime": {
      const d = v instanceof Date ? v : new Date(v as string | number);
      if (Number.isNaN(d.getTime())) return String(v);
      return dateFormat(locale, format === "date" ? { dateStyle: "medium", ...opts } : { dateStyle: "medium", timeStyle: "short", ...opts }).format(d);
    }
    default:
      return String(v);
  }
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
function compare(a: unknown, b: unknown): number {
  const na = a === null || a === undefined || a === "" || (typeof a === "number" && Number.isNaN(a));
  const nb = b === null || b === undefined || b === "" || (typeof b === "number" && Number.isNaN(b));
  if (na || nb) return na === nb ? 0 : na ? 1 : -1;
  if (a instanceof Date || b instanceof Date) return +(a as Date) - +(b as Date);
  if (typeof a === "number" && typeof b === "number") return a - b;
  return collator.compare(String(a), String(b));
}

const INTERACTIVE = "button,a,input,select,textarea,label,[role=menuitem],[role=separator],[data-no-row-click]";

/**
 * Data table on a real `<table>`: sortable headers (aria-sort), selection with select-all, sticky header and
 * first column, column visibility, density, optional resizing, skeleton loading, empty state, row menus,
 * keyboard-reachable row actions, Intl formatting and pagination. Turns into cards on narrow screens.
 *
 * Large data: it paginates (25 per page by default) rather than virtualising, so every rendered row is a
 * real row in the accessibility tree, find-in-page and printing work, and sticky cells behave. Sorting
 * 10,000 rows is one memoised pass; only the visible page is rendered.
 */
export function DataTable<T>({
  data,
  columns,
  getRowId,
  caption,
  showCaption = false,
  getRowLabel,
  selectable = false,
  value,
  defaultValue = [],
  onValueChange,
  sort,
  defaultSort = null,
  onSortChange,
  hiddenColumns,
  defaultHiddenColumns = [],
  onHiddenColumnsChange,
  density,
  defaultDensity = "regular",
  onDensityChange,
  resizable = false,
  loading = false,
  skeletonRows,
  empty,
  rowActions,
  onRowClick,
  toolbar,
  showToolbar = true,
  pagination = true,
  page,
  defaultPage = 1,
  onPageChange,
  pageSizeOptions = [10, 25, 50, 100],
  stickyHeader = true,
  stickyFirstColumn = true,
  maxHeight,
  layout = "auto",
  cardBreakpoint = 640,
  itemLabel = "rows",
  locale,
  size = "md",
  className,
  style,
}: DataTableProps<T>) {
  const reduced = useReducedMotion();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [selected, setSelected] = useControllableState(value, defaultValue, onValueChange, "DataTable");
  const [sortState, setSort] = useControllableState<DataTableSort | null>(sort, defaultSort, onSortChange, "DataTable");
  const [hidden, setHidden] = useControllableState(hiddenColumns, defaultHiddenColumns, onHiddenColumnsChange, "DataTable");
  const [dens, setDens] = useControllableState(density, defaultDensity, onDensityChange, "DataTable");
  const [pageNo, setPage] = useControllableState(page, defaultPage, onPageChange, "DataTable");
  const [pageSize, setPageSize] = useState(typeof pagination === "number" ? pagination : 25);
  const [widths, setWidths] = useState<Record<string, number>>({});
  const [announce, setAnnounce] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const width = useElementWidth(root);
  const cards = layout === "cards" || (layout === "auto" && width !== null && width < cardBreakpoint);
  const paged = pagination !== false;

  const visibleCols = columns.filter((c) => !hidden.includes(c.id));
  const firstCol = visibleCols[0];
  const selSet = useMemo(() => new Set(selected), [selected]);
  const labelOf = (row: T) => (getRowLabel ? getRowLabel(row) : columns[0] ? formatCellValue(readValue(row, columns[0]), columns[0].format, locale, columns[0].currency) : getRowId(row));

  const sorted = useMemo(() => {
    if (!sortState) return data;
    const col = columns.find((c) => c.id === sortState.column);
    if (!col) return data;
    const key = (r: T) => (col.sortValue ? col.sortValue(r) : readValue(r, col));
    const withKeys = data.map((r, i) => ({ r, k: key(r), i }));
    const dir = sortState.direction === "ascending" ? 1 : -1;
    withKeys.sort((a, b) => {
      const c = compare(a.k, b.k);
      // Missing values stay last in both directions; ties keep the original order.
      const aMissing = a.k === null || a.k === undefined || a.k === "";
      const bMissing = b.k === null || b.k === undefined || b.k === "";
      if (aMissing !== bMissing) return aMissing ? 1 : -1;
      return c !== 0 ? c * dir : a.i - b.i;
    });
    return withKeys.map((x) => x.r);
  }, [data, columns, sortState]);

  const total = sorted.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const curPage = Math.min(Math.max(1, pageNo), pageCount);
  const start = paged ? (curPage - 1) * pageSize : 0;

  // Without pagination, render in chunks so 10,000 rows don't block the first paint.
  const [limit, setLimit] = useState(200);
  useEffect(() => {
    if (paged || limit >= total) return;
    const t = setTimeout(() => setLimit((l) => l + 400), 16);
    return () => clearTimeout(t);
  }, [paged, limit, total]);
  const rows = paged ? sorted.slice(start, start + pageSize) : sorted.slice(0, limit);
  const rowIds = rows.map(getRowId);
  const pageSelected = rowIds.filter((id) => selSet.has(id)).length;
  const allIds = useMemo(() => data.map(getRowId), [data, getRowId]);

  const say = (t: string) => setAnnounce(t);
  const nf = numberFormat(locale);

  const toggleSort = (col: DataTableColumn<T>) => {
    const next: DataTableSort | null =
      !sortState || sortState.column !== col.id ? { column: col.id, direction: "ascending" } : sortState.direction === "ascending" ? { column: col.id, direction: "descending" } : null;
    setSort(next);
    if (paged && curPage !== 1) setPage(1);
    say(next ? `Sorted by ${col.header}, ${next.direction}` : "Sort removed, original order");
  };
  const setSel = (ids: string[]) => {
    setSelected(ids);
    say(ids.length ? `${nf.format(ids.length)} ${ids.length === 1 ? "row" : itemLabel} selected` : "Selection cleared");
  };
  const toggleRow = (id: string, on: boolean) => setSel(on ? [...selected, id] : selected.filter((x) => x !== id));
  const togglePage = (on: boolean) => setSel(on ? [...new Set([...selected, ...rowIds])] : selected.filter((x) => !rowIds.includes(x)));

  const colWidth = (c: DataTableColumn<T>) => widths[c.id] ?? c.width ?? 160;
  const startResize = (c: DataTableColumn<T>, e: PointerEvent<HTMLElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    const w0 = colWidth(c);
    const rtl = dirOf(el) === "rtl";
    const onMove = (ev: globalThis.PointerEvent) => {
      const dx = (ev.clientX - x0) * (rtl ? -1 : 1);
      setWidths((w) => ({ ...w, [c.id]: Math.max(c.minWidth ?? 64, Math.round(w0 + dx)) }));
    };
    const onUp = () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
  };
  const keyResize = (c: DataTableColumn<T>, e: KeyboardEvent<HTMLElement>) => {
    const rtl = dirOf(e.currentTarget) === "rtl";
    const grow = rtl ? "ArrowLeft" : "ArrowRight";
    const shrink = rtl ? "ArrowRight" : "ArrowLeft";
    const step = e.shiftKey ? 40 : 10;
    let d = 0;
    if (e.key === grow) d = step;
    else if (e.key === shrink) d = -step;
    else return;
    e.preventDefault();
    setWidths((w) => ({ ...w, [c.id]: Math.max(c.minWidth ?? 64, colWidth(c) + d) }));
  };

  const cellContent = (row: T, c: DataTableColumn<T>, isPrimary: boolean) => {
    const v = readValue(row, c);
    const content = c.cell ? c.cell(row, v) : formatCellValue(v, c.format, locale, c.currency, c.formatOptions);
    if (isPrimary && onRowClick)
      return (
        <button type="button" className="lk-dt__rowbtn" onClick={() => onRowClick(row)}>
          {content}
        </button>
      );
    return content;
  };
  const alignOf = (c: DataTableColumn<T>) => c.align ?? (c.format && NUMERIC.includes(c.format) ? "end" : "start");

  const onRowClickCapture = (row: T, e: MouseEvent<HTMLElement>) => {
    if (!onRowClick) return;
    if ((e.target as HTMLElement).closest(INTERACTIVE)) return;
    if (window.getSelection?.()?.toString()) return; // selecting text isn't a click
    onRowClick(row);
  };

  const actionsCell = (row: T) => {
    const items = rowActions?.(row) ?? [];
    if (!items.length) return null;
    return (
      <DropdownMenu items={items} align="end">
        <button type="button" className="lk-dt__iconbtn" aria-label={`Actions for ${labelOf(row)}`}>
          {Icon.more()}
        </button>
      </DropdownMenu>
    );
  };

  const nSkeleton = skeletonRows ?? Math.min(8, paged ? pageSize : 8);
  const hideable = columns.filter((c) => c.hideable !== false);
  const visibleHideable = hideable.filter((c) => !hidden.includes(c.id));
  const columnEntries: MenuEntry[] = [
    { type: "label", label: "Show columns" },
    ...hideable.map<MenuEntry>((c) => ({
      type: "checkbox",
      label: c.header,
      checked: !hidden.includes(c.id),
      // Never let the last column go: an empty table explains nothing.
      disabled: !hidden.includes(c.id) && visibleHideable.length <= 1 && visibleCols.length <= 1,
      onCheckedChange: (on) => setHidden(on ? hidden.filter((x) => x !== c.id) : [...hidden, c.id]),
    })),
    ...(hidden.length ? [{ type: "separator" } as MenuEntry, { label: "Show all", onSelect: () => setHidden([]) } as MenuEntry] : []),
  ];

  const allPageSelected = rows.length > 0 && pageSelected === rows.length;
  const allSelected = total > 0 && selected.length >= total && allIds.every((id) => selSet.has(id));
  const colCount = visibleCols.length + (selectable ? 1 : 0) + (rowActions ? 1 : 0);
  const sortedCol = sortState ? columns.find((c) => c.id === sortState.column) : undefined;

  const toolbarEl = showToolbar && (
    <div className="lk-dt__toolbar">
      {toolbar != null && <div className="lk-dt__tools">{toolbar}</div>}
      {selectable && selected.length > 0 ? (
        <div className="lk-dt__selinfo">
          <span>
            {nf.format(selected.length)} selected
          </span>
          {allPageSelected && !allSelected && total > rows.length && (
            <button type="button" className="lk-dt__link" onClick={() => setSel(allIds)}>
              Select all {nf.format(total)}
            </button>
          )}
          <button type="button" className="lk-dt__link" onClick={() => setSel([])}>
            Clear
          </button>
        </div>
      ) : null}
      <span className="lk-dt__spacer" />
      {cards && (
        <label className="lk-dt__sortsel">
          <span className="lk-sr-only">Sort by</span>
          <select
            value={sortState ? `${sortState.column}:${sortState.direction}` : ""}
            onChange={(e) => {
              const [column, direction] = e.target.value.split(":");
              setSort(column ? { column, direction: direction as SortDirection } : null);
              if (paged) setPage(1);
            }}
          >
            <option value="">Sort: default</option>
            {visibleCols
              .filter((c) => c.sortable !== false)
              .flatMap((c) => [
                <option key={`${c.id}a`} value={`${c.id}:ascending`}>
                  {c.header} ↑
                </option>,
                <option key={`${c.id}d`} value={`${c.id}:descending`}>
                  {c.header} ↓
                </option>,
              ])}
          </select>
        </label>
      )}
      {!cards && (
        <SegmentedControl
          size="sm"
          aria-label="Row density"
          iconOnly
          value={dens}
          onValueChange={setDens}
          options={[
            { value: "compact", label: "Compact rows", icon: Icon.densityCompact() },
            { value: "regular", label: "Regular rows", icon: Icon.densityRegular() },
            { value: "relaxed", label: "Relaxed rows", icon: Icon.densityRelaxed() },
          ]}
        />
      )}
      {hideable.length > 1 && (
        <DropdownMenu items={columnEntries} align="end">
          <button type="button" className="lk-dt__toolbtn">
            {Icon.columns()}
            <span>Columns</span>
            {hidden.length > 0 && <span className="lk-dt__count">{hidden.length} hidden</span>}
          </button>
        </DropdownMenu>
      )}
    </div>
  );

  const emptyEl = empty ?? <EmptyState preset="no-data" size="sm" title={`No ${itemLabel} yet`} />;

  return (
    <div
      ref={root}
      className={cx("lk-dt", className)}
      data-size={size}
      data-density={dens}
      data-cards={cards || undefined}
      data-sticky-head={stickyHeader || undefined}
      data-sticky-first={(stickyFirstColumn && !cards) || undefined}
      data-selectable={selectable || undefined}
      data-still={reduced || undefined}
      style={{ ...style, ["--lk-dt-row" as string]: `${ROWH[dens ?? "regular"]}px` }}
    >
      {showCaption && (
        <p className="lk-dt__title" aria-hidden="true">
          {caption}
        </p>
      )}
      {toolbarEl}
      {cards ? (
        <div className="lk-dt__cardwrap" aria-busy={loading || undefined}>
          {loading ? (
            <ul className="lk-dt__cards" aria-label={`${caption}, loading`}>
              {Array.from({ length: Math.min(nSkeleton, 4) }, (_, i) => (
                <li key={i} className="lk-dt__card" aria-hidden="true">
                  <Skeleton shape="text" width="50%" height={14} />
                  <Skeleton shape="text" width="80%" height={10} />
                  <Skeleton shape="text" width="65%" height={10} />
                </li>
              ))}
            </ul>
          ) : rows.length === 0 ? (
            <div className="lk-dt__empty">{emptyEl}</div>
          ) : (
            <ul className="lk-dt__cards" aria-label={caption}>
              {rows.map((row) => {
                const id = getRowId(row);
                const isSel = selSet.has(id);
                return (
                  <li key={id} className="lk-dt__card" data-selected={isSel || undefined} data-clickable={!!onRowClick || undefined} onClick={(e) => onRowClickCapture(row, e)}>
                    <div className="lk-dt__cardhead">
                      {selectable && <Checkbox aria-label={`Select ${labelOf(row)}`} checked={isSel} onCheckedChange={(on) => toggleRow(id, on)} />}
                      <div className="lk-dt__cardtitle">{firstCol && cellContent(row, firstCol, true)}</div>
                      {rowActions && actionsCell(row)}
                    </div>
                    <dl className="lk-dt__dl">
                      {visibleCols.slice(1).map((c) => (
                        <div key={c.id} className="lk-dt__dlrow">
                          <dt>{c.header}</dt>
                          <dd data-align={alignOf(c)}>{cellContent(row, c, false)}</dd>
                        </div>
                      ))}
                    </dl>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : (
        <div className="lk-dt__scroll" style={maxHeight !== undefined ? { maxHeight } : undefined}>
          <table
            className="lk-dt__table"
            aria-busy={loading || undefined}
            aria-rowcount={paged && !loading ? total + 1 : undefined}
            aria-describedby={`${uid}-st`}
            style={resizable ? { width: visibleCols.reduce((s, c) => s + colWidth(c), 0) + (selectable ? 44 : 0) + (rowActions ? 52 : 0), minWidth: "100%", tableLayout: "fixed" } : undefined}
          >
            <caption className="lk-sr-only">{caption}</caption>
            {resizable && (
              <colgroup>
                {selectable && <col style={{ width: 44 }} />}
                {visibleCols.map((c) => (
                  <col key={c.id} style={{ width: colWidth(c) }} />
                ))}
                {rowActions && <col style={{ width: 52 }} />}
              </colgroup>
            )}
            <thead>
              <tr aria-rowindex={paged && !loading ? 1 : undefined}>
                {selectable && (
                  <th scope="col" className="lk-dt__selcell" data-sticky={stickyFirstColumn || undefined}>
                    <Checkbox
                      aria-label="Select all rows on this page"
                      checked={allPageSelected}
                      indeterminate={pageSelected > 0 && !allPageSelected}
                      disabled={loading || rows.length === 0}
                      onCheckedChange={(on) => togglePage(on)}
                    />
                  </th>
                )}
                {visibleCols.map((c, i) => {
                  const active = sortState?.column === c.id;
                  const canSort = c.sortable !== false;
                  return (
                    <th
                      key={c.id}
                      scope="col"
                      aria-sort={active ? sortState!.direction : canSort ? "none" : undefined}
                      data-align={alignOf(c)}
                      data-sticky={(i === 0 && stickyFirstColumn) || undefined}
                      style={!resizable && c.width ? { minWidth: c.width } : undefined}
                    >
                      {canSort ? (
                        <button type="button" className="lk-dt__sort" onClick={() => toggleSort(c)} data-active={active || undefined}>
                          <span className="lk-dt__htext">{c.header}</span>
                          <span className="lk-dt__sorticon" aria-hidden="true" data-dir={active ? sortState!.direction : undefined}>
                            {active ? Icon.arrowUp() : Icon.sort()}
                          </span>
                        </button>
                      ) : (
                        <span className="lk-dt__htext">{c.header}</span>
                      )}
                      {resizable && (
                        <span
                          role="separator"
                          aria-orientation="vertical"
                          aria-label={`Resize ${c.header} column`}
                          aria-valuenow={colWidth(c)}
                          aria-valuemin={c.minWidth ?? 64}
                          aria-valuemax={1200}
                          tabIndex={0}
                          className="lk-dt__resize"
                          onPointerDown={(e) => startResize(c, e)}
                          onKeyDown={(e) => keyResize(c, e)}
                          onDoubleClick={() => setWidths((w) => {
                            const n = { ...w };
                            delete n[c.id];
                            return n;
                          })}
                        />
                      )}
                    </th>
                  );
                })}
                {rowActions && (
                  <th scope="col" className="lk-dt__actcell">
                    <span className="lk-sr-only">Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: nSkeleton }, (_, r) => (
                  <tr key={r} aria-hidden="true" className="lk-dt__skelrow">
                    {selectable && (
                      <td className="lk-dt__selcell" data-sticky={stickyFirstColumn || undefined}>
                        <Skeleton shape="rect" width={18} height={18} radius={5} />
                      </td>
                    )}
                    {visibleCols.map((c, i) => (
                      <td key={c.id} data-align={alignOf(c)} data-sticky={(i === 0 && stickyFirstColumn) || undefined}>
                        <Skeleton shape="text" height={10} width={`${45 + ((r * 7 + i * 13) % 40)}%`} style={alignOf(c) === "end" ? { marginInlineStart: "auto" } : undefined} />
                      </td>
                    ))}
                    {rowActions && <td className="lk-dt__actcell" />}
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={colCount} className="lk-dt__empty">
                    {emptyEl}
                  </td>
                </tr>
              ) : (
                rows.map((row, r) => {
                  const id = getRowId(row);
                  const isSel = selSet.has(id);
                  return (
                    <tr
                      key={id}
                      aria-rowindex={paged ? start + r + 2 : undefined}
                      data-selected={isSel || undefined}
                      data-clickable={!!onRowClick || undefined}
                      onClick={(e) => onRowClickCapture(row, e)}
                    >
                      {selectable && (
                        <td className="lk-dt__selcell" data-sticky={stickyFirstColumn || undefined}>
                          <Checkbox aria-label={`Select ${labelOf(row)}`} checked={isSel} onCheckedChange={(on) => toggleRow(id, on)} />
                        </td>
                      )}
                      {visibleCols.map((c, i) =>
                        i === 0 ? (
                          <th key={c.id} scope="row" data-align={alignOf(c)} data-sticky={stickyFirstColumn || undefined}>
                            {cellContent(row, c, true)}
                          </th>
                        ) : (
                          <td key={c.id} data-align={alignOf(c)} data-negative={(typeof readValue(row, c) === "number" && (readValue(row, c) as number) < 0) || undefined}>
                            {cellContent(row, c, false)}
                          </td>
                        ),
                      )}
                      {rowActions && <td className="lk-dt__actcell">{actionsCell(row)}</td>}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
      <p id={`${uid}-st`} className="lk-sr-only">
        {loading ? `Loading ${itemLabel}` : `${nf.format(total)} ${itemLabel}${sortedCol ? `, sorted by ${sortedCol.header} ${sortState!.direction}` : ""}`}
      </p>
      <span className="lk-sr-only" aria-live="polite">
        {announce}
      </span>
      {paged && total > 0 && (
        <Pagination
          className="lk-dt__pag"
          total={total}
          value={curPage}
          onValueChange={setPage}
          pageSize={pageSize}
          onPageSizeChange={setPageSize}
          pageSizeOptions={pageSizeOptions}
          itemLabel={itemLabel}
          locale={locale}
          disabled={loading}
          size="sm"
          label={`${caption} pages`}
        />
      )}
    </div>
  );
}
