import { useEffect, useRef, useState } from "react";
import { Button, Dialog } from "@lib/react";
import { useStore, type WorkPage } from "../store";
import { post } from "../api";

type Props = {view:number|null; go:(page:number|null)=>void};
type Pair = {first:number;second:number;kind:"same"|"similar"};
const request = <T,>(pages:WorkPage[],query?:string) =>
  post<{hits:T[]}>("/api/find-pages",{pages:pages.map(({src,index,rotate})=>({src,index,rotate})),query});

export function DuplicateCheck({go}:Pick<Props,"go">) {
  const {pages,select} = useStore();
  const [open,show] = useState(false);
  const [pairs,setPairs] = useState<Pair[]>([]);
  const [message,report] = useState("");
  const [busy,setBusy] = useState(false);
  useEffect(()=>{setPairs([]);show(false);},[pages]);
  async function run(){
    show(true);setBusy(true);setPairs([]);report("Checking page images…");
    try {
      const {hits}=await request<Pair>(pages);
      setPairs(hits);
      report(hits.length?"Review both pages before removing either. Similar forms can contain different details.":"No matching page images found.");
    } catch(e){report((e as Error).message);}
    finally{setBusy(false);}
  }
  return <>
    <Button size="sm" variant="plain" disabled={pages.length<2 || busy} onClick={()=>void run()}>Find duplicates</Button>
    <Dialog title="Duplicate pages" open={open} onOpenChange={show} description={message} width={560}>
      <div className="dp-matches">{pairs.map(pair=><div key={pair.second} className="wf-fact">
        <span>{pair.kind==="same"?"Same rendering":"Similar appearance"}</span>
        {[pair.first,pair.second].map(i=><Button key={i} size="sm" variant="tinted" onClick={()=>{
          show(false); select(pages[i]!.key,"only");go(i);
        }}>Page {i+1}</Button>)}
      </div>)}</div>
    </Dialog>
  </>;
}

export function Viewer({view,go}:Props) {
  const {api,pages,sources}=useStore();
  const current=view===null?undefined:pages[view];
  const [src,setSrc]=useState("");
  const [zoom,setZoom]=useState(1);
  const [number,setNumber]=useState("");
  const [query,search]=useState("");
  const [message,report]=useState("");
  const [failed,fail]=useState(false);
  const [hits,setHits]=useState<number[]>([]);
  const field=useRef<HTMLInputElement>(null);
  const pane=useRef<HTMLDivElement>(null);
  const drag=useRef<{x:number;y:number}|null>(null);
  const seq=useRef(0);
  const jump=(i:number)=>go(Math.min(pages.length-1,Math.max(0,i)));
  const scale=(factor:number)=>setZoom(z=>Math.max(1,Math.min(4,Math.round(z*factor*100)/100)));
  useEffect(()=>{
    if(!current){setZoom(1);search("");setHits([]);report("");seq.current++;return;}
    let alive=true,url="";
    setSrc("");fail(false);setNumber(String(view!+1));pane.current?.scrollTo(0,0);
    api.thumb(current.src,current.index,1600).then(t=>{
      if (!alive) URL.revokeObjectURL(t.url);
      else {url=t.url;setSrc(url);}
    },()=>{if(alive)fail(true);});
    return ()=>{alive=false;if(url)URL.revokeObjectURL(url);};
  },[current,view,api]);
  useEffect(()=>{
    if(view===null)return;
    const key=(e:KeyboardEvent)=>{
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="f"){
        e.preventDefault();field.current?.focus();field.current?.select();return;
      }
      if(e.altKey||e.metaKey||e.ctrlKey||e.target instanceof HTMLInputElement)return;
      const delta={ArrowRight:1,ArrowLeft:-1,ArrowDown:1,ArrowUp:-1}[e.key];
      if(delta){e.preventDefault();e.stopPropagation();jump(view+delta);}
    };
    const wheel=(e:WheelEvent)=>{if(e.ctrlKey||e.metaKey){e.preventDefault();scale(e.deltaY<0?1.25:.8);}};
    window.addEventListener("keydown",key,true);
    window.addEventListener("wheel",wheel,{passive:false});
    return ()=>{window.removeEventListener("keydown",key,true);window.removeEventListener("wheel",wheel);};
  },[view,pages.length]);
  async function find(){
    if(!query.trim())return;
    if(hits.length){jump(hits.find(i=>i>view!)??hits[0]!);return;}
    const id=++seq.current;
    report("Searching…");
    try {
      const {hits:matches}=await request<number>(pages,query);
      if(id!==seq.current)return;
      setHits(matches);report(matches.length?matches.length+" matching pages":"No text found. Scanned pages may need OCR.");
      pane.current?.focus();if(matches.length)jump(matches.find(i=>i>=view!)??matches[0]!);
    }catch(e){if(seq.current===id)report((e as Error).message);}
  }
  return <Dialog open={!!current} onOpenChange={v=>{if(!v)go(null);}} width={1100}
    title={current?"Page "+(view!+1)+" of "+pages.length:"Page preview"}
    description={current?sources[current.src]?.name:undefined}
    footer={<>
      <Button disabled={!view} onClick={()=>jump(view!-1)}>Previous</Button>
      <input className="dp-input dp-page-jump" type="number" min={1} max={pages.length} aria-label="Page number"
        value={number} onChange={e=>setNumber(e.target.value)}
        onKeyDown={e=>{if(e.key==="Enter")e.currentTarget.blur();}}
        onBlur={()=>{const i=Number(number);if(Number.isInteger(i)&&i>0&&i<=pages.length)jump(i-1);else setNumber(String(view!+1));}}/>
      <Button disabled={view===null||view>=pages.length-1} onClick={()=>jump(view!+1)}>Next</Button>
      <Button variant="filled" onClick={()=>go(null)}>Close</Button>
    </>}>
    <div className="wf-actions dp-view-tools">
      <Button size="sm" variant="plain" onClick={()=>setZoom(1)}>Fit page</Button>
      <input className="dp-input" type="search" placeholder="Find in document" ref={field}
        value={query} onChange={e=>{seq.current++;search(e.target.value);setHits([]);report("");}}
        onKeyDown={e=>{if(e.key==="Enter")void find();}}/>
      <Button size="sm" disabled={!query.trim()} onClick={()=>void find()}>{hits.length?"Next match":"Find"}</Button>
      <Button size="sm" aria-label="Zoom out" disabled={zoom<=1} onClick={()=>scale(.8)}>−</Button>
      <Button size="sm" variant="plain" onClick={()=>setZoom(1)}>{Math.round(zoom*100)}%</Button>
      <Button size="sm" aria-label="Zoom in" disabled={zoom>=4} onClick={()=>scale(1.25)}>+</Button>
      <small role="status">{message}</small>
    </div>
    <div tabIndex={-1} ref={pane} className="dp-zoom" style={{cursor:zoom>1?"grab":"auto"}}
      onPointerDown={e=>{if(zoom>1){const el=e.currentTarget;el.setPointerCapture(e.pointerId);drag.current={x:e.clientX+el.scrollLeft,y:e.clientY+el.scrollTop};}}}
      onPointerMove={e=>{if(drag.current)e.currentTarget.scrollTo(drag.current.x-e.clientX,drag.current.y-e.clientY);}}
      onLostPointerCapture={()=>{drag.current=null;}}>
      {current&&src?<div style={{width:zoom*100+"%",height:zoom*100+"%",display:"grid",placeItems:"center"}}>
        <img draggable={false} alt={"Page "+(view!+1)} src={src} style={{objectFit:"contain",maxWidth:"none",
          width:current.rotate%180?"min("+56*zoom+"vh,"+75*zoom+"vw)":"100%",
          height:current.rotate%180?"min("+56*zoom+"vh,"+75*zoom+"vw)":56*zoom+"vh",transform:"rotate("+current.rotate+"deg)"}}/>
      </div>:failed?"Couldn’t load this page.":"Loading page…"}
    </div>
  </Dialog>;
}
