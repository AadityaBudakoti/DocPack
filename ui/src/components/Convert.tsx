import { useState } from "react";
import { Button, Dialog } from "@lib/react";
import { token } from "../api";

const routes: Record<string, string[]> = {
  pdf: ["md","txt","pptx"], pptx: ["md","txt","pdf"],
  md: ["pdf","pptx","txt"], txt: ["pdf","pptx","md"],
  png: ["jpg","webp","pdf"], jpg: ["png","webp","pdf"],
  webp: ["png","jpg","pdf"], bmp: ["png","jpg","webp","pdf"],
};
const names: Record<string,string> = { md:"Markdown", txt:"Plain text", pptx:"PowerPoint", jpg:"JPEG" };
const extension = (file?: File) => (file?.name.split(".").pop()?.toLowerCase() ?? "").replace(/^jpeg$/, "jpg");

export function Convert() {
  const [open, show] = useState(false);
  const [file, setFile] = useState<File>();
  const [target, setTarget] = useState("");
  const [status, report] = useState("");
  const [busy, setBusy] = useState(false);
  const source = extension(file);
  const options = routes[source] ?? [];

  async function run() {
    if (!file || !target || busy) return;
    setBusy(true); report("");
    try {
      const res = await fetch("/api/convert?from="+source+"&to="+target, {
        method:"POST", headers:{"X-DocPack-Token":token(), "Content-Type":"application/octet-stream"}, body:file,
      });
      if (!res.ok) throw new Error((await res.json()).error);
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = file.name.replace(/\.[^.]+$/, "") + "." + target;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      report("Download requested. Check your browser’s downloads.");
    } catch (e) { report(e instanceof Error ? e.message : "Conversion failed."); }
    finally { setBusy(false); }
  }
  return <>
    <Button variant="tinted" magnetic={false} onClick={() => {setFile(undefined);setTarget("");report("");show(true);}}>Convert</Button>
    <Dialog open={open} onOpenChange={v => {if (!busy) show(v);}} width={540} title="Convert a file"
      description="Choose a document or image up to 64 MB. Conversion runs on this computer."
      footer={<Button variant="filled" disabled={busy || !file || !target} onClick={() => void run()}>{busy ? "Converting…" : "Convert and download"}</Button>}>
      <div className="dp-export">
        <input type="file" aria-label="Choose a file" disabled={busy} accept=".pdf,.pptx,.md,.txt,.png,.jpg,.jpeg,.webp,.bmp"
          onChange={e => {
            const f = e.target.files?.[0];
            const choices = routes[extension(f)];
            setFile(f); setTarget(choices?.[0] ?? "");
            report(f && !choices ? "Choose a supported file type." : "");
          }}/>
        {!file && <p>PDF, PowerPoint (.pptx), Markdown, plain text, PNG, JPEG, WebP or BMP</p>}
        {file && options.length > 0 && <label className="dp-field">Convert to
          <select className="dp-input" disabled={busy} value={target} onChange={e => {setTarget(e.target.value);report("");}}>
            {options.map(t => <option key={t} value={t}>{names[t] ?? t.toUpperCase()}</option>)}
          </select>
        </label>}
        {source === "pdf" && <p>{target === "pptx" ? "Each page becomes a slide image. Text won’t be editable." : "Extracts selectable text only. For scans, run Make scans searchable first."}</p>}
        {source === "pptx" && <p>Extracts slide text in order. Images, formatting and speaker notes are omitted.</p>}
        {(source === "md" || source === "txt") && <p>{target === "pptx" ? "Separate slides with --- on a line by itself. The first line becomes the title." : target === "pdf" ? "Supports headings and plain paragraphs. Other Markdown syntax stays visible." : "Keeps the original text and punctuation."}</p>}
        <div role="status">{status}</div>
      </div>
    </Dialog>
  </>;
}
