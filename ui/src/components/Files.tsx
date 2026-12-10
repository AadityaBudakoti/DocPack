import { useState, type FormEvent } from "react";
import { Button, Tooltip } from "@lib/react";
import { AnimatePresence, motion } from "motion/react";
import { useStore } from "../store";
import type { Source, SourceFlag } from "../types";
import { formatBytes, plural } from "../format";
import { Badge } from "./ui";
import { toneFor } from "./PageGrid";
import { IconDoc, IconForm, IconImage, IconLock, IconPlus, IconShield, IconSignature, IconVerified, IconWarning, IconX } from "./icons";

const FLAG_INFO: Partial<Record<SourceFlag, { label: string; tone: "yellow" | "blue" | "gray" | "orange" | "red"; tip: string }>> = {
  repaired: { label: "Repaired", tone: "yellow", tip: "This file was damaged. DocPack repaired it in memory (your file is unchanged). Check its pages look right." },
  forms: { label: "Form", tone: "blue", tip: "Has fillable fields. They keep working when you split or rearrange this file alone. When merged with other files they're made part of the page." },
  mixed_sizes: { label: "Mixed sizes", tone: "gray", tip: "Its pages aren't all the same size. They're kept as they are." },
  tagged: { label: "Accessible", tone: "gray", tip: "Has accessibility tags. They're kept if you only rotate pages; removing, reordering or merging drops them." },
  bookmarks: { label: "Bookmarks", tone: "gray", tip: "Has bookmarks. They're kept (and can be used to split by chapter)." },
  pdfa: { label: "PDF/A", tone: "gray", tip: "Claims to be an archival PDF/A file. The new file won't claim that." },
  active_content: { label: "Scripts", tone: "orange", tip: "Contains JavaScript or an action that runs when opened. DocPack never runs it." },
  attachments: { label: "Attachments", tone: "gray", tip: "Has files attached inside it. Merging doesn't carry them over." },
  reencoded: { label: "Converted", tone: "gray", tip: "This image type is stored losslessly as PDF pixels." },
};

function PasswordForm({ src }: { src: Source }) {
  const s = useStore();
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!pw) return;
    setBusy(true);
    const ok = await s.unlock(src.id, pw);
    setBusy(false);
    setWrong(!ok);
    if (ok) setPw("");
  };
  return (
    <form className="dp-unlock" onSubmit={submit}>
      <label className="dp-sr" htmlFor={`pw-${src.id}`}>
        Password for {src.name}
      </label>
      <input
        id={`pw-${src.id}`}
        className="dp-input"
        type="password"
        autoComplete="off"
        placeholder="Password"
        value={pw}
        onChange={(e) => setPw(e.target.value)}
        aria-invalid={wrong || undefined}
        aria-describedby={wrong ? `pw-err-${src.id}` : undefined}
      />
      <Button type="submit" size="sm" variant="filled" magnetic={false} loading={busy} disabled={!pw}>
        Unlock
      </Button>
      {wrong && (
        <span id={`pw-err-${src.id}`} className="dp-err" role="alert">
          That password didn't work.
        </span>
      )}
    </form>
  );
}

function FileRow({ src }: { src: Source }) {
  const s = useStore();
  const tone = toneFor(s.sourceOrder, src.id);
  const signed = src.flags.includes("signed");
  const included = s.includeSigned.has(src.id);
  const restricted = src.flags.includes("assembly_restricted");
  const used = s.pages.filter((p) => p.src === src.id).length;
  const problem = src.error ?? src.blocked;

  return (
    <motion.li
      layout
      className="dp-file"
      data-tone={tone}
      data-problem={problem ? "" : undefined}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -12, transition: { duration: 0.15 } }}
    >
      <span className="dp-file__icon" aria-hidden="true">
        {src.kind === "image" ? <IconImage size={18} /> : <IconDoc size={18} />}
      </span>
      <div className="dp-file__main">
        <div className="dp-file__name">
          <bdi title={src.path}>{src.name}</bdi>
          {src.flags.includes("encrypted") && !src.needs_password && (
            <Badge tone="green" icon={<IconLock size={12} />}>
              Unlocked
            </Badge>
          )}
          {src.flags.map((f) => {
            const info = FLAG_INFO[f];
            return info ? (
              <Tooltip key={f} label={info.tip}>
                <span tabIndex={0}>
                  <Badge tone={info.tone} icon={f === "forms" ? <IconForm size={12} /> : f === "repaired" ? <IconWarning size={12} /> : undefined}>
                    {info.label}
                  </Badge>
                </span>
              </Tooltip>
            ) : null;
          })}
        </div>
        <div className="dp-file__sub dp-muted">
          {src.pages.length ? plural(src.pages.length, "page") : ""}
          {src.pages.length && src.size ? " · " : ""}
          {formatBytes(src.size)}
          {src.pages.length > 0 && used !== src.pages.length && !problem && !src.needs_password && (!signed || included) && ` · ${used} on the workbench`}
          {src.uploaded && " · dropped in (private copy, deleted when DocPack closes)"}
        </div>

        {problem && (
          <p className="dp-file__msg" data-tone="red">
            <IconWarning size={15} /> {problem}
          </p>
        )}
        {src.needs_password && (
          <div className="dp-file__msg" data-tone="blue">
            <p>
              <IconLock size={15} /> This PDF is locked. Enter its password to use it. It stays in memory only and is never saved.
            </p>
            <PasswordForm src={src} />
          </div>
        )}
        {restricted && !src.needs_password && (
          <div className="dp-file__msg" data-tone="orange">
            <p>
              <IconShield size={15} /> Its owner doesn't allow its pages to be rearranged. Enter the owner password if you have it.
            </p>
            <PasswordForm src={src} />
          </div>
        )}
        {signed && !problem && (
          <div className="dp-file__msg" data-tone={included ? "orange" : "yellow"}>
            <p>
              <IconSignature size={15} />{" "}
              {included
                ? "Included. The new file keeps how the signature looks, but it won't be a valid digital signature."
                : "This PDF is digitally signed. Any change makes a new document, so the signature can't be kept. Your original stays signed."}
            </p>
            <div className="dp-file__actions">
              {included ? (
                <Button size="sm" variant="tinted" tone="gray" magnetic={false} onClick={() => s.setSignedChoice(src.id, false)}>
                  Leave it out
                </Button>
              ) : (
                <Button size="sm" variant="tinted" tone="orange" magnetic={false} onClick={() => s.setSignedChoice(src.id, true)}>
                  Include anyway
                </Button>
              )}
            </div>
          </div>
        )}
        {src.notes.length > 0 && !problem && (
          <p className="dp-file__note dp-muted">{src.notes.join(" ")}</p>
        )}
      </div>
      <button type="button" className="dp-iconbtn" aria-label={`Remove ${src.name} from the workbench`} title="Remove from the workbench" onClick={() => void s.removeSource(src.id)}>
        <IconX size={15} />
      </button>
    </motion.li>
  );
}

export function FilesPanel() {
  const s = useStore();
  const list = s.sourceOrder.map((id) => s.sources[id]).filter((x): x is Source => !!x);
  return (
    <section className="dp-card lk-glass dp-files" aria-labelledby="dp-files-h">
      <div className="dp-files__head">
        <h2 id="dp-files-h" className="dp-card__title">
          {plural(list.length, "file")}
        </h2>
        <Button size="sm" variant="tinted" magnetic={false} leadingIcon={<IconPlus size={15} />} onClick={() => void s.addViaPicker()} loading={s.adding} loadingLabel="Adding">
          Add files
        </Button>
      </div>
      <ul className="dp-filelist" role="list">
        <AnimatePresence initial={false}>
          {list.map((src) => (
            <FileRow key={src.id} src={src} />
          ))}
        </AnimatePresence>
      </ul>
      <p className="dp-files__trust dp-muted">
        <IconVerified size={15} /> Your files are opened read-only. Nothing leaves this PC.
      </p>
    </section>
  );
}

export function DropZone() {
  const s = useStore();
  return (
    <section className="dp-card lk-glass dp-start" aria-labelledby="dp-start-h">
      <motion.div
        className="dp-start__art"
        aria-hidden="true"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 200, damping: 22 }}
      >
        {[0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="dp-start__sheet"
            initial={{ rotate: 0, x: 0 }}
            animate={{ rotate: (i - 1) * 9, x: (i - 1) * 26, y: i === 1 ? -6 : 0 }}
            transition={{ delay: 0.15 + i * 0.06, type: "spring", stiffness: 180, damping: 16 }}
          />
        ))}
      </motion.div>
      <h2 id="dp-start-h">Drop PDFs and images here</h2>
      <p className="dp-muted">Merge them, put pages in order, turn them, take pages out, or split one file into several.</p>
      <Button variant="filled" size="lg" leadingIcon={<IconPlus size={18} />} onClick={() => void s.addViaPicker()} loading={s.adding} loadingLabel="Adding">
        Add files
      </Button>
      <p className="dp-start__types dp-muted">PDF · JPG · PNG · TIFF · WebP · GIF · BMP (HEIC with pillow-heif)</p>
      <ul className="dp-promises" role="list">
        <li>
          <IconShield size={18} />
          <span>
            <strong>Nothing leaves this PC.</strong> No uploads, no accounts.
          </span>
        </li>
        <li>
          <IconLock size={18} />
          <span>
            <strong>Your originals are never changed.</strong> Results are always new files.
          </span>
        </li>
        <li>
          <IconVerified size={18} />
          <span>
            <strong>Every page is checked.</strong> If any page doesn't match its original, nothing is saved.
          </span>
        </li>
      </ul>
    </section>
  );
}
