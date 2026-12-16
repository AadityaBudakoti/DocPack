import { useEffect, useState, type PointerEvent } from "react";
import { Button, Dialog } from "@lib/react";
import { post } from "../api";
import { useStore } from "../store";

type Box = number[];

function point(e: PointerEvent<HTMLDivElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  return [clamp((e.clientX-r.left)/r.width), clamp((e.clientY-r.top)/r.height)];
}
function rect(a: Box, b: Box) {
  return [Math.min(a[0]!, b[0]!), Math.min(a[1]!, b[1]!), Math.max(a[0]!, b[0]!), Math.max(a[1]!, b[1]!)];
}
export function Redact() {
  const s = useStore();
  const [open, show] = useState(false);
  const [index, go] = useState(0);
  const [url, load] = useState("");
  const [start, begin] = useState<Box>();
  const [draft, draw] = useState<Box>();
  const [query, search] = useState("");
  const [message, report] = useState("");
  const [busy, setBusy] = useState(false);
  const [suggestions, suggest] = useState<Box[]>([]);
  const [zoom, setZoom] = useState(100);
  const src = s.pages[0]?.src;
  const boxes = s.marks[index] ?? [];
  const count = Object.values(s.marks).flat().length;
  useEffect(() => {
    let live = true;
    load(""); report(""); suggest([]); begin(undefined); draw(undefined);
    if (open && src) s.thumb(src, index, 1500).then(t => { if (live) load(t.url); })
      .catch(e => { if (live) report(String(e)); });
    return () => { live = false; };
  }, [src, open, index, s.thumb]);

  function update(list: Box[]) {
    const next = {...s.marks};
    if (list.length) next[index] = list;
    else delete next[index];
    s.setMarks(next);
  }
  async function find() {
    setBusy(true); report(""); suggest([]);
    try {
      const result = await post<{boxes: Box[]}>("/api/suggest", {src, index, query});
      suggest(result.boxes);
      report(result.boxes.length ? "Select an outlined word to cover it." : "No matches found. Check the page manually.");
    } catch (e) { report(String(e)); }
    finally { setBusy(false); }
  }
  return <div className="dp-opt">
    <Button magnetic={false} onClick={() => {go(0); show(true);}}>Redact {count ? "(" + count + ")" : ""}</Button>
    {count > 0 && <><p>All pages will be flattened. Links, forms, attachments and existing text layers will be removed.</p>
      <Button variant="plain" onClick={() => s.setMarks({})}>Clear redactions</Button></>}
    <Dialog open={open} onOpenChange={v => {if (!busy) show(v);}} width={960}
      title="Redact a copy" description="Drag over text or images to cover them. Click a box to select it. Use arrows to move, Shift + arrows to resize and Delete to remove. Check each page before saving."
      footer={<Button disabled={busy} onClick={() => show(false)}>Done · {count} marked</Button>}>
      <div className="dp-redact-bar">
        <Button disabled={!index || busy} onClick={() => go(index-1)}>Previous</Button>
        {index+1} / {s.pages.length}
        <Button disabled={index+1 >= s.pages.length || busy} onClick={() => go(index+1)}>Next</Button>
        <input aria-label="Zoom" type="range" min="75" max="220" value={zoom} onChange={e => setZoom(+e.target.value)}/>
        <Button disabled={!boxes.length} onClick={() => update(boxes.slice(0,-1))}>Undo last</Button>
      </div>
      <div className="dp-redact-bar">
        <input type="search" aria-label="Find text" placeholder="Find text on this page" value={query} onChange={e => {search(e.target.value); suggest([]);}}/>
        <Button disabled={busy || !url} onClick={() => void find()}>{busy ? "Scanning…" : query.trim() ? "Find text" : "Find sensitive details"}</Button>
        {suggestions.length > 0 && <Button onClick={() => {update([...boxes,...suggestions]); suggest([]);}}>Cover all matches</Button>}
      </div>
      <p role="status">{message || "Suggestions can miss sensitive details. Review the scan yourself."}</p>
      <div style={{maxHeight:"48vh",overflow:"auto"}}>
        {url && <div style={{position:"relative", width:zoom+"%",touchAction:"none",cursor:"crosshair"}}
          onPointerDown={e => {e.currentTarget.setPointerCapture(e.pointerId); begin(point(e));}}
          onPointerMove={e => {if (start) draw(rect(start,point(e)));}}
          onPointerCancel={() => {begin(undefined);draw(undefined);}}
          onPointerUp={e => {
            if (start) {
              const box = rect(start,point(e));
              if (box[2]! - box[0]! > .001 && box[3]! - box[1]! > .001) update([...boxes,box]);
            }
            begin(undefined);draw(undefined);
          }}>
          <img draggable={false} src={url} alt="Page preview" style={{display:"block",width:"100%"}}/>
          {[...suggestions,...boxes,...(draft ? [draft] : [])].map((b,i) => {
            const proposed = i < suggestions.length;
            const n = i - suggestions.length;
            return <button key={i} type="button" aria-label={proposed ? "Apply suggestion" : "Redaction "+(n+1)}
              className={proposed?"":"dp-mark"}
              onKeyDown={e=>{
                if(proposed||busy)return;
                if(e.key==="Delete"||e.key==="Backspace"){
                  e.preventDefault();e.stopPropagation();update(boxes.filter((_,j)=>j!==n));return;
                }
                const dx=e.key==="ArrowLeft"?-.002:e.key==="ArrowRight"?.002:0;
                const dy=e.key==="ArrowUp"?-.002:e.key==="ArrowDown"?.002:0;
                if(!dx&&!dy)return;
                e.preventDefault();e.stopPropagation();
                const next=[b[0]!+(e.shiftKey?0:dx),b[1]!+(e.shiftKey?0:dy),b[2]!+dx,b[3]!+dy];
                if(next.every(v=>v>=0&&v<=1)&&next[2]!-next[0]!>.001&&next[3]!-next[1]!>.001)
                  update(boxes.map((v,j)=>j===n?next:v));
              }}
              onPointerDown={e => e.stopPropagation()}
              onClick={e => {
                e.currentTarget.focus();
                if (proposed) {update([...boxes,b]); suggest(suggestions.filter(v => v !== b));}
                else report("Use arrows to move this box, Shift + arrows to resize or Delete to remove.");
              }}
              style={{position:"absolute",padding:0,border:0,background: proposed ? "#f59e0b55" : "black",outline:proposed?"2px solid orange":"none",
                left:b[0]!*100+"%",top:b[1]!*100+"%",width:(b[2]!-b[0]!)*100+"%",height:(b[3]!-b[1]!)*100+"%"}}/>;
          })}
        </div>}
      </div>
    </Dialog>
  </div>;
}
