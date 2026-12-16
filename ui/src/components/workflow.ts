import { zipSync } from "fflate";
import { token } from "../api";

export type Mode = "convert" | "stamp" | "inspect" | "compare";
export type Plan = {source: string; steps: string[]; numbers: boolean; start: number; watermark: string; template: string; layout?: boolean};
export type Catalog = { office: boolean; routes: Record<string, string[]>; saved: Record<string, Plan> };
export type Item = {file: File; plan: Plan; status: string; result?: Blob; name?: string; error?: string};
export const typeOf = (f: File) => {
  const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
  return ({jpeg:"jpg",htm:"html",markdown:"md"} as Record<string,string>)[ext] ?? ext;
};
export const label = (s: string) => ({md:"Markdown",txt:"Plain text",docx:"Word",xlsx:"Excel",pptx:"PowerPoint",zip:"Markdown + page images (ZIP)"} as Record<string,string>)[s] ?? s.toUpperCase();

export function allocate(file: File, ext: string, used: Set<string>) {
  const parts = (file.webkitRelativePath || file.name).normalize("NFC").split("/");
  const clean = parts.map(s => s.replace(/[\\:*?"<>|\x00-\x1f]/g,"_").replace(/[. ]+$/g,"")
    .replace(/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i,"_$1$2").slice(0,130) || "_");
  const base = clean.pop()!.replace(/\.[^.]+$/, "") || "Document";
  let name = "";
  for (let n=1; ; n++) {
    name = [...clean,base+(n===1?"":" ("+n+")")+"."+ext].join("/");
    if (!used.has(name.toLowerCase())) break;
  }
  used.add(name.toLowerCase());
  return name;
}

export async function processFile(action: string, body: Blob, plan: unknown, signal?: AbortSignal) {
  const res = await fetch("/api/process?action="+action, {
    method:"POST", body, signal, headers:{"X-DocPack-Token":token(),"Content-Type":"application/octet-stream",
      "X-DocPack-Plan": encodeURIComponent(JSON.stringify(plan))},
  });
  if (!res.ok) throw new Error((await res.json()).error);
  return res.blob();
}

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name.split("/").pop()!;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

export async function downloadAll(rows: Pick<Item, "name"|"result">[], archiveName="DocPack-results.zip") {
  const files: Record<string,Uint8Array> = Object.create(null);
  for (const row of rows) {
    if (row.name && row.result) files[row.name] = new Uint8Array(await row.result.arrayBuffer());
  }
  const data = zipSync(files,{level:0});
  download(new Blob([new Uint8Array(data)],{type:"application/zip"}),archiveName);
}

export function note(plan: Plan) {
  const route = [plan.source,...plan.steps];
  const info: string[] = [];
  for (let i=1;i<route.length;i++) {
    const from = route[i-1], to = route[i];
    if (plan.layout && to==="pdf" && ["xlsx","docx","pptx","odt"].includes(from!)) {
      info.push("Rendered locally with LibreOffice. Review fonts, bullets, page breaks and print areas.");
      continue;
    }
    if (from==="pdf") info.push(to==="xlsx" ? "Each detected ruled table becomes a sheet. Check the extracted values." :
      to==="zip" ? "Includes a Markdown document with selectable text and a rendered PNG for every page." : to==="pptx" ? "Each slide contains a page image." :
      "Extracts selectable text. Layout and images may be lost. Run OCR first for scans.");
    if (from==="pptx") info.push("Slide text only. Slide layout, pictures and speaker notes are omitted.");
    if (["docx","odt","epub","html","tex","rst","md"].includes(from!))
      info.push(to==="pdf" ? "PDF output uses basic text layout. Images and original formatting are omitted." :
        "Reflows content. External resources, links and embedded images may be omitted.");
    if (from==="xlsx") info.push("Choose one visible worksheet containing values only.");
    if (to==="tsv" || to==="csv") info.push("Text that resembles a formula gets a leading apostrophe.");
    if (to==="json") info.push("The first row must contain unique column names.");
  }
  return [...new Set(info)].join(" ");
}
