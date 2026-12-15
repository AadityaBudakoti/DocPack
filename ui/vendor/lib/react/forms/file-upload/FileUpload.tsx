import { useEffect, useId, useRef, useState, type DragEvent, type ReactNode } from "react";
import { useControllableState, useFormReset } from "../../hooks";
import { useReducedMotion } from "../../provider";
import { cx } from "../../utils";
import { useFieldControl } from "../field/Field";
import { useDefaultLocale } from "../calendar/dates";
import { Icons, Spinner } from "../shared/icons";
import { joinIds } from "../shared/text";
import "../shared/control.css";
import "./file-upload.css";

export interface UploadItem {
  id: string;
  file: File;
  /** queued → uploading → done | error. Without an `upload` function, files are "done" straight away. */
  status: "queued" | "uploading" | "done" | "error";
  /** 0–1 while uploading. */
  progress: number;
  /** Why the upload failed (shown under the file). */
  error?: string;
}

export interface FileRejection {
  file: File;
  reason: "type" | "size" | "count" | "empty";
  message: string;
}

export interface FileUploadProps {
  /** Same syntax as <input accept>: ".pdf,image/*,text/csv". */
  accept?: string;
  /** Largest file in bytes. */
  maxSize?: number;
  /** Most files in the list. */
  maxFiles?: number;
  /** Allow choosing several at once. Default true (false when maxFiles is 1). */
  multiple?: boolean;
  /** The files (controlled). */
  value?: UploadItem[];
  defaultValue?: UploadItem[];
  onValueChange?: (items: UploadItem[]) => void;
  /** Uploads one file. Call onProgress(0–1); throw to fail (the message is shown); honour `signal` for cancel. */
  upload?: (file: File, ctx: { onProgress: (p: number) => void; signal: AbortSignal }) => Promise<void>;
  /** Called with files that were turned away (type, size, count, empty). */
  onReject?: (rejections: FileRejection[]) => void;
  /** Real file input name: the accepted files are submitted with the form. */
  name?: string;
  /** Plain-language list of allowed types for messages, e.g. "PDF, JPG or PNG". Default: derived from `accept`. */
  typesLabel?: string;
  /** Button text. Default "Choose files" / "Choose file". */
  buttonLabel?: string;
  /** Text beside the button. Default "Drag files here, or". */
  dropLabel?: ReactNode;
  disabled?: boolean;
  invalid?: boolean;
  required?: boolean;
  id?: string;
  "aria-describedby"?: string;
  /** Locale for file sizes. */
  locale?: string;
  className?: string;
}

const uid = () => Math.random().toString(36).slice(2, 10);

function acceptsFile(file: File, accept?: string) {
  if (!accept) return true;
  const name = file.name.toLowerCase();
  const type = (file.type || "").toLowerCase();
  return accept
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .some((t) => (t.startsWith(".") ? name.endsWith(t) : t.endsWith("/*") ? type.startsWith(t.slice(0, -1)) : type === t));
}

function typesFromAccept(accept?: string) {
  if (!accept) return "";
  const parts = accept.split(",").map((t) => t.trim()).filter(Boolean).map((t) => (t.startsWith(".") ? t.slice(1).toUpperCase() : t.endsWith("/*") ? `${t.slice(0, -2)} files`.replace(/^image files$/, "images").replace(/^video files$/, "videos").replace(/^audio files$/, "audio") : (t.split("/")[1] ?? t).toUpperCase()));
  const uniq = Array.from(new Set(parts));
  return uniq.length > 1 ? `${uniq.slice(0, -1).join(", ")} or ${uniq[uniq.length - 1]}` : (uniq[0] ?? "");
}

/** "2.4 MB" in the locale's number format. */
export function formatBytes(n: number, locale = "en-US") {
  const units = ["byte", "kilobyte", "megabyte", "gigabyte"] as const;
  let i = 0;
  let v = n;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  try {
    return new Intl.NumberFormat(locale, { style: "unit", unit: units[i], unitDisplay: i === 0 ? "long" : "short", maximumFractionDigits: v < 10 && i > 0 ? 1 : 0 }).format(v);
  } catch {
    return `${v.toFixed(1)} ${["B", "KB", "MB", "GB"][i]}`;
  }
}

/**
 * Drop zone + “Choose files” button with type/size/count checks, a file list with
 * progress, retry and remove, and image thumbnails. Keyboard and screen-reader friendly:
 * the button is the way in; dropping is a shortcut.
 */
export function FileUpload({
  accept,
  maxSize,
  maxFiles,
  multiple,
  value: valueProp,
  defaultValue = [],
  onValueChange,
  upload,
  onReject,
  name,
  typesLabel,
  buttonLabel,
  dropLabel,
  disabled,
  invalid,
  required,
  id,
  locale: localeProp,
  className,
  ...aria
}: FileUploadProps) {
  const locale = useDefaultLocale(localeProp);
  const [items, setItemsState] = useControllableState(valueProp, defaultValue, onValueChange, "FileUpload");
  const latest = useRef(items);
  latest.current = items;
  const setItems = (fn: (prev: UploadItem[]) => UploadItem[]) => {
    const next = fn(latest.current);
    latest.current = next;
    setItemsState(next);
  };
  const [rejections, setRejections] = useState<FileRejection[]>([]);
  const [over, setOver] = useState(false);
  const [status, setStatus] = useState("");
  const input = useRef<HTMLInputElement | null>(null);
  const controllers = useRef(new Map<string, AbortController>());
  const thumbs = useRef(new Map<string, string>());
  const [, force] = useState(0);
  const depth = useRef(0);
  const reduced = useReducedMotion();
  const auto = useId();
  const hintId = `${auto}-hint`;
  const errId = `${auto}-err`;
  const single = maxFiles === 1 || multiple === false;
  const types = typesLabel ?? typesFromAccept(accept);
  const { invalid: isInvalid, ...ctl } = useFieldControl({ id, "aria-describedby": joinIds(hintId, rejections.length ? errId : undefined, aria["aria-describedby"]), invalid: invalid || undefined, required, disabled });
  useFormReset(input, () => {
    controllers.current.forEach((c) => c.abort());
    setItems(() => defaultValue);
    setRejections([]);
  });

  // Thumbnails for images: object URLs made after render, revoked when the file goes.
  useEffect(() => {
    let changed = false;
    for (const it of items) {
      if (!thumbs.current.has(it.id) && it.file.type.startsWith("image/") && typeof URL.createObjectURL === "function") {
        thumbs.current.set(it.id, URL.createObjectURL(it.file));
        changed = true;
      }
    }
    for (const [k, url] of thumbs.current) {
      if (!items.some((i) => i.id === k)) {
        URL.revokeObjectURL(url);
        thumbs.current.delete(k);
      }
    }
    if (changed) force((n) => n + 1);
  }, [items]);
  useEffect(
    () => () => {
      thumbs.current.forEach((u) => URL.revokeObjectURL(u));
      controllers.current.forEach((c) => c.abort());
    },
    [],
  );

  // Keep the real <input type=file> in step so the files submit with the form.
  useEffect(() => {
    if (!name || !input.current || typeof DataTransfer === "undefined") return;
    try {
      const dt = new DataTransfer();
      items.filter((i) => i.status !== "error").forEach((i) => dt.items.add(i.file));
      input.current.files = dt.files;
    } catch {
      /* Safari < 14.1 */
    }
  }, [items, name]);

  const patch = (itemId: string, p: Partial<UploadItem>) => setItems((prev) => prev.map((x) => (x.id === itemId ? { ...x, ...p } : x)));

  const run = (it: UploadItem) => {
    if (!upload) return;
    const ac = new AbortController();
    controllers.current.set(it.id, ac);
    patch(it.id, { status: "uploading", progress: 0, error: undefined });
    let last = 0;
    upload(it.file, {
      signal: ac.signal,
      onProgress: (p) => {
        const v = Math.max(0, Math.min(1, p));
        // Throttle re-renders to visible steps.
        if (v - last >= 0.02 || v === 1) {
          last = v;
          patch(it.id, { progress: v });
        }
      },
    })
      .then(() => {
        if (ac.signal.aborted) return;
        patch(it.id, { status: "done", progress: 1 });
        setStatus(`${it.file.name} uploaded.`);
      })
      .catch((e: unknown) => {
        if (ac.signal.aborted) return;
        const msg = e instanceof Error && e.message ? e.message : "Upload failed.";
        patch(it.id, { status: "error", error: msg });
        setStatus(`${it.file.name} failed to upload. ${msg}`);
      })
      .finally(() => controllers.current.delete(it.id));
  };

  const addFiles = (list: FileList | File[]) => {
    const files = Array.from(list);
    const rej: FileRejection[] = [];
    const ok: File[] = [];
    const room = maxFiles != null ? (single ? 1 : Math.max(0, maxFiles - latest.current.length)) : Infinity;
    for (const f of files) {
      if (!acceptsFile(f, accept)) rej.push({ file: f, reason: "type", message: `${f.name} isn’t a supported file type.${types ? ` Use ${types}.` : ""}` });
      else if (maxSize != null && f.size > maxSize) rej.push({ file: f, reason: "size", message: `${f.name} is ${formatBytes(f.size, locale)}. The limit is ${formatBytes(maxSize, locale)}.` });
      else if (f.size === 0) rej.push({ file: f, reason: "empty", message: `${f.name} is empty.` });
      else if (ok.length >= room) rej.push({ file: f, reason: "count", message: `${f.name} wasn’t added: ${maxFiles === 1 ? "only one file is allowed" : `up to ${maxFiles} files are allowed`}.` });
      else ok.push(f);
    }
    const added: UploadItem[] = ok.map((file) => ({ id: uid(), file, status: upload ? "queued" : "done", progress: upload ? 0 : 1 }));
    if (single && added.length) {
      controllers.current.forEach((c) => c.abort());
      setItems(() => added);
    } else if (added.length) setItems((prev) => [...prev, ...added]);
    added.forEach(run);
    setRejections(rej);
    onReject?.(rej);
    if (added.length) setStatus(`${added.length === 1 ? added[0]!.file.name : `${added.length} files`} added.${rej.length ? ` ${rej.length} not added.` : ""}`);
  };

  const remove = (it: UploadItem) => {
    controllers.current.get(it.id)?.abort();
    setItems((prev) => prev.filter((x) => x.id !== it.id));
    setStatus(`${it.file.name} removed.`);
    // Keep focus in the list (next row's remove button) or on the button.
    requestAnimationFrame(() => {
      const next = document.querySelector<HTMLElement>(`#${CSS.escape(auto)}-list [data-remove]`);
      (next ?? document.getElementById(ctl.id))?.focus();
    });
  };

  const onDrag = (e: DragEvent<HTMLDivElement>, kind: "enter" | "over" | "leave" | "drop") => {
    if (ctl.disabled || !Array.from(e.dataTransfer.types).includes("Files")) return;
    e.preventDefault();
    if (kind === "enter") {
      depth.current++;
      setOver(true);
    } else if (kind === "leave") {
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setOver(false);
    } else if (kind === "over") e.dataTransfer.dropEffect = "copy";
    else {
      depth.current = 0;
      setOver(false);
      addFiles(e.dataTransfer.files);
    }
  };

  const limits = [types && `${types}`, maxSize != null && `up to ${formatBytes(maxSize, locale)}${single ? "" : " each"}`, maxFiles != null && !single && `${maxFiles} files at most`].filter(Boolean).join(", ");

  return (
    <div className={cx("lk-upload", className)} data-disabled={ctl.disabled || undefined} data-still={reduced || undefined}>
      <div
        className="lk-upload__zone"
        data-over={over || undefined}
        data-invalid={isInvalid || rejections.length > 0 || undefined}
        onDragEnter={(e) => onDrag(e, "enter")}
        onDragOver={(e) => onDrag(e, "over")}
        onDragLeave={(e) => onDrag(e, "leave")}
        onDrop={(e) => onDrag(e, "drop")}
      >
        <span className="lk-upload__icon" aria-hidden="true">{Icons.upload}</span>
        <p className="lk-upload__text">
          <span aria-hidden="true">{dropLabel ?? (single ? "Drag a file here, or" : "Drag files here, or")} </span>
          <button
            type="button"
            className="lk-upload__btn"
            id={ctl.id}
            aria-describedby={ctl["aria-describedby"]}
            aria-invalid={ctl["aria-invalid"]}
            aria-errormessage={ctl["aria-errormessage"]}
            disabled={ctl.disabled}
            onClick={() => input.current?.click()}
          >
            {buttonLabel ?? (single ? "Choose file" : "Choose files")}
          </button>
        </p>
        {limits && (
          <p id={hintId} className="lk-upload__limits">
            {limits.charAt(0).toUpperCase() + limits.slice(1)}
          </p>
        )}
        {!limits && <span id={hintId} hidden />}
        <input
          ref={input}
          type="file"
          className="lk-upload__input"
          name={name}
          accept={accept}
          multiple={!single}
          tabIndex={-1}
          aria-hidden="true"
          disabled={ctl.disabled}
          onChange={(e) => {
            const files = e.target.files ? Array.from(e.target.files) : [];
            // Allow choosing the same file again later; the list (and DataTransfer sync) is the source of truth.
            if (!name) e.target.value = "";
            if (files.length) addFiles(files);
          }}
        />
        {over && <span className="lk-upload__drophint" aria-hidden="true">Drop to add</span>}
      </div>
      {rejections.length > 0 && (
        <div id={errId} role="alert">
        <ul className="lk-upload__errors">
          {rejections.map((r, i) => (
            <li key={i}>
              <span aria-hidden="true">{Icons.alert}</span>
              {r.message}
            </li>
          ))}
        </ul>
        </div>
      )}
      {items.length > 0 && (
        <ul id={`${auto}-list`} className="lk-upload__list" aria-label="Files">
          {items.map((it) => {
            const thumb = thumbs.current.get(it.id);
            const pct = Math.round(it.progress * 100);
            return (
              <li key={it.id} className="lk-upload__item" data-status={it.status}>
                <span className="lk-upload__thumb" aria-hidden="true">
                  {thumb ? <img src={thumb} alt="" /> : Icons.file}
                </span>
                <span className="lk-upload__meta">
                  <span className="lk-upload__name" title={it.file.name}>{it.file.name}</span>
                  <span className="lk-upload__sub">
                    {formatBytes(it.file.size, locale)}
                    {it.status === "uploading" && ` · ${pct}%`}
                    {it.status === "queued" && " · Waiting"}
                    {it.status === "done" && upload && (
                      <span className="lk-upload__ok">
                        {" "}· <span aria-hidden="true">{Icons.check}</span>Uploaded
                      </span>
                    )}
                  </span>
                  {it.status === "uploading" && (
                    <span className="lk-upload__bar" role="progressbar" aria-label={`Uploading ${it.file.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                      <span style={{ transform: `scaleX(${it.progress})` }} />
                    </span>
                  )}
                  {it.status === "error" && <span className="lk-upload__err">{it.error}</span>}
                </span>
                {it.status === "uploading" && <Spinner />}
                {it.status === "error" && (
                  <button type="button" className="lk-ctlbtn" aria-label={`Retry ${it.file.name}`} onClick={() => run(it)}>
                    {Icons.retry}
                  </button>
                )}
                <button type="button" className="lk-ctlbtn" data-remove="" aria-label={`${it.status === "uploading" ? "Cancel and remove" : "Remove"} ${it.file.name}`} disabled={ctl.disabled} onClick={() => remove(it)}>
                  {Icons.x}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <span className="lk-sr-only" role="status">
        {status}
      </span>
    </div>
  );
}
