import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Button, Dialog } from "@lib/react";
import { Revision } from "./Revision";
import { load, library, pack, png, unpack, type Entry } from "./drafts";
import { download, processFile } from "./workflow";

const tools = ["Text","Highlight","Underline","Strike through","Pen","Arrow","Rectangle","Ellipse","Image"] as const;
type Tool = typeof tools[number];
export type Point = [number,number];
export type Mark = {page:number;tool:Tool;points:Point[];ink:string;size:number;text:string;image?:ImageBitmap};
export type Draft = {marks:Mark[];bookmarks:Record<number,string>};
const blank:Draft={marks:[],bookmarks:{}};
function draw(canvas:HTMLCanvasElement,marks:Mark[]) {
  const ctx=canvas.getContext("2d")!;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  for(const m of marks){
    const [x,y]=m.points[0]!, [u,v]=m.points.at(-1)!;
    const w=u-x,h=v-y;
    ctx.save();
    ctx.lineCap="round";ctx.lineJoin="round";
    ctx.strokeStyle=ctx.fillStyle=m.ink;ctx.lineWidth=m.size;
    ctx.beginPath();
    switch(m.tool){
      case "Text":ctx.font=m.size+"px Arial, sans-serif";ctx.textBaseline="top";ctx.fillText(m.text,x,y);break;
      case "Image":if(m.image){
        const scale=Math.min(Math.abs(w)/m.image.width,Math.abs(h)/m.image.height);
        ctx.drawImage(m.image,Math.min(x,u),Math.min(y,v),m.image.width*scale,m.image.height*scale);
      }break;
      case "Highlight":ctx.globalAlpha=.35;ctx.fillRect(x,y,w,h);break;
      case "Rectangle":ctx.strokeRect(x,y,w,h);break;
      case "Ellipse":ctx.ellipse(x+w/2,y+h/2,Math.abs(w/2),Math.abs(h/2),0,0,Math.PI*2);ctx.stroke();break;
      case "Pen":ctx.moveTo(x,y);for(const [a,b] of m.points)ctx.lineTo(a,b);ctx.stroke();break;
      case "Arrow":{
        ctx.moveTo(x,y);ctx.lineTo(u,v);
        const angle=Math.atan2(h,w),length=12+m.size*2;
        for(const sign of [-1,1]){
          ctx.moveTo(u,v);ctx.lineTo(u-length*Math.cos(angle+sign*.5),v-length*Math.sin(angle+sign*.5));
        }
        ctx.stroke();break;
      }
      default:ctx.moveTo(x,y);ctx.lineTo(u,y);ctx.stroke();
    }
    ctx.restore();
  }
}
export function Editor({launch}:{launch:number}){
  const [open,show]=useState(false), [file,select]=useState<File>(), [busy,work]=useState(false);
  const [page,setPage]=useState(0),[count,total]=useState(0),[src,preview]=useState("");
  function go(next:number){
    if(next!==page){preview("");setPage(next);}
  }
  const [tool,pick]=useState<Tool>("Highlight"),[ink,color]=useState("#ffd400"),[size,width]=useState(3);
  const [text,type]=useState(""),[image,insert]=useState<ImageBitmap>(),[message,report]=useState("");
  const [header,head]=useState(""),[footer,foot]=useState(""),[title,name]=useState("");
  const [history,save]=useState([blank]),[cursor,seek]=useState(0);
  const draft=history[cursor]!;
  const canvas=useRef<HTMLCanvasElement>(null),pending=useRef<Mark|undefined>(undefined),dimensions=useRef(new Map<number,Point>());
  const [zoom,scale]=useState(100);
  const [previous,back]=useState<File[]>([]),[future,forward]=useState<File[]>([]);
  function applyBase(next:File,mode="new"){
    if(!file)return;
    if(mode==="undo"){
      forward([file,...future]);back(previous.slice(0,-1));
    }else{
      const stack=[...previous,file];
      let bytes=stack.reduce((n,item)=>n+item.size,0);
      while(stack.length>1&&(bytes>128000000||stack.length>10))bytes-=stack.shift()!.size;
      back(stack);forward(mode==="redo"?future.slice(1):[]);
    }
    select(next);revise(true);crop([]);preview("");
  }
  const [entries,refresh]=useState<Entry[]>([]),[revised,revise]=useState(false);
  const [auto,recover]=useState(false),[remember,recent]=useState(false);
  const [margins,crop]=useState<number[]>([]),[selected,highlight]=useState(-1);
  const [label,describe]=useState("");
  const changed=!!(revised||draft.marks.length||Object.keys(draft.bookmarks).length||header||footer);
  const recovery=useRef(crypto.randomUUID().replaceAll("-",""));
  const chain=useRef(Promise.resolve());
  const active=draft.marks[selected];
  function changeMark(change:Partial<Mark>|null){
    if(!active)return;
    const marks=draft.marks.slice();
    if(change){
      const next={...active,...change};
      const [w,h]=dimensions.current.get(next.page)!;
      if(next.points.some(([x,y])=>x<0||x>w||y<0||y>h)){report("Keep marks inside the page.");return;}
      marks[selected]=next;
    }
    else{marks.splice(selected,1);highlight(-1);}
    commit({...draft,marks});
  }
  function transform(dx:number,dy:number,factor=1){
    if(!active)return;
    const [a,b]=active.points[0]!;
    changeMark({points:active.points.map(([x,y])=>[a+(x-a)*factor+dx,b+(y-b)*factor+dy]),
      size:Math.max(1,Math.min(180,active.size*factor))});
  }
  useEffect(()=>{if(open)void library("list").then(refresh).catch(e=>report(e.message));},[open]);
  async function store(kind:Entry["kind"],id:string|undefined,snapshot:Map<number,Point>){
    if(!file)return;
    const title=label.trim()||file.name;
    const blob=kind==="signature"?await png(image!):kind==="recent"?file:
      await pack(file,draft,page,header,footer,snapshot,kind==="template");
    refresh(await library("store",{id,title:kind==="recent"||kind==="recovery"?file.name:title,kind},blob));
    if(kind!=="recent"&&kind!=="recovery")report("Saved on this PC.");
  }
  function queue(kind:Entry["kind"],id?:string){
    const snapshot=new Map(dimensions.current);
    chain.current=chain.current.then(()=>store(kind,id,snapshot)).catch(e=>report("Save failed. "+e.message));
  }
  useEffect(()=>{
    if(!auto||!file||!count||!changed)return;
    const id=setTimeout(()=>queue("recovery",recovery.current),900);
    return ()=>clearTimeout(id);
  },[auto,file,count,draft,header,footer,changed]);
  async function restore(entry:Entry){
    work(true);
    try{
      const data=await load(entry.id);
      if(entry.kind==="signature"){
        insert(await createImageBitmap(data));pick("Image");report("Drag to place the saved signature.");return;
      }
      if(entry.kind==="recent"){select(new File([data],entry.title,{type:"application/pdf"}));return;}
      const saved=await unpack(data);
      if(entry.kind==="template"){
        if(!file||!count||changed)throw Error("Start with a clean PDF before applying a template.");
        if(saved.draft.marks.some(m=>m.page>=count)||Object.keys(saved.bookmarks).some(i=>+i>=count))
          throw Error("The template needs more pages.");
        const dims=new Map(saved.dimensions);
        for(const i of new Set(saved.draft.marks.map(m=>m.page))){
          const img=await createImageBitmap(await processFile("scan-preview",file,{page:i,rules:{format:"pdf",kind:"document"}}));
          const [w,h]=dims.get(i)!;
          if(img.width!==w||img.height!==h){img.close();throw Error("The template page dimensions do not match.");}
          img.close();dimensions.current.set(i,[w,h]);
        }
        commit(saved.draft);
      }else{
        const info=JSON.parse(await (await processFile("readiness",saved.file,{rules:{kind:"document",format:"pdf"}})).text());
        if(info.format!=="pdf"||info.encrypted||info.signed||saved.page>=info.pages||
          saved.draft.marks.some(m=>m.page<0||m.page>=info.pages))throw Error("This session cannot be restored.");
        select(saved.file);dimensions.current=new Map(saved.dimensions);
        save([blank,saved.draft]);seek(1);go(saved.page);revise(true);
      }
      head(saved.header);foot(saved.footer);
    }catch(e){report((e as Error).message);}finally{work(false);}
  }
  function savedList(showAssets:boolean){
    return entries.filter(e=>showAssets===["signature","template"].includes(e.kind)).map(e=>
      <div key={e.id} className="saved-entry">
        <button onClick={()=>void restore(e)}><strong>{e.title}</strong><small>{e.kind} · {new Date(e.time*1000).toLocaleString()}</small></button>
        <Button size="sm" variant="plain" aria-label={"Delete "+e.title} onClick={async()=>{
          if(!confirm("Delete this saved copy from DocPack?"))return;
          try{await chain.current;refresh(await library("remove",{id:e.id}));}catch(e){report((e as Error).message);}
        }}>×</Button>
      </div>);
  }
  useEffect(()=>{if(launch)show(true);},[launch]);
  useEffect(()=>{
    if(!changed)return;
    function warn(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=true;}
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[changed]);
  function commit(next:Draft){
    const items=[...history.slice(0,cursor+1),next].slice(-101);
    save(items);seek(items.length-1);
  }
  function undo(offset:number){
    const next=history[cursor+offset];
    if(!next)return;
    const last=(offset<0?draft:next).marks.at(-1);
    if(last&&next.marks!==draft.marks)go(last.page);
    seek(cursor+offset);
  }
  function reset(){
    if(changed&&!confirm("Discard this editing session? Downloaded copies will stay on disk."))return;
    select(undefined);preview("");total(0);save([blank]);seek(0);go(0);report("");head("");foot("");name("");type("");insert(undefined);scale(100);
    dimensions.current.clear();recover(false);back([]);forward([]);revise(false);crop([]);highlight(-1);describe("");recovery.current=crypto.randomUUID().replaceAll("-","");
  }
  useEffect(()=>{
    if(!file||!open)return;
    const ctl=new AbortController();
    let url="";
    preview("");report("");pending.current=undefined;name("");
    const plan={rules:{format:"pdf",kind:"document"},page};
    void (async()=>{
      if(!count){
        const info=JSON.parse(await (await processFile("readiness",file,plan,ctl.signal)).text());
        if(info.format!=="pdf"||info.encrypted||info.signed)throw Error("Choose an unsigned PDF without password protection.");
        if(!ctl.signal.aborted)total(info.pages);
      }
      const blob=await processFile("scan-preview",file,plan,ctl.signal);
      if(!ctl.signal.aborted){url=URL.createObjectURL(blob);preview(url);}
    })().catch(e=>{if(!ctl.signal.aborted)report(e.message);});
    return ()=>{ctl.abort();URL.revokeObjectURL(url);};
  },[page,file,open]);
  const marks=draft.marks.filter(m=>m.page===page);
  useEffect(()=>{if(canvas.current)draw(canvas.current,marks);},[draft,src]);
  function point(e:PointerEvent<HTMLCanvasElement>):Point{
    const el=e.currentTarget,r=el.getBoundingClientRect();
    return [Math.max(0,Math.min(el.width,(e.clientX-r.left)*el.width/r.width)),Math.max(0,Math.min(el.height,(e.clientY-r.top)*el.height/r.height))];
  }
  async function exportCopy(){
    if(!file)return;
    work(true);report("Saving copy…");
    try{
      const parts:Blob[]=[file],layers:Point[]=[];
      for(const index of new Set(draft.marks.map(m=>m.page))){
        const el=document.createElement("canvas");
        [el.width,el.height]=dimensions.current.get(index)!;
        draw(el,draft.marks.filter(m=>m.page===index));
        const png=await new Promise<Blob>((ok,fail)=>el.toBlob(b=>b?ok(b):fail(Error("Could not render markup."))));
        parts.push(png);layers.push([index,png.size]);
      }
      const bookmarks=Object.entries(draft.bookmarks).map(([i,t])=>[Number(i),t]);
      if(!layers.length&&!bookmarks.length&&!header&&!footer){
        download(file,file.name.replace(/\.pdf$/i,"")+"_edited.pdf");report("Copy ready.");return;
      }
      const plan={layers,bytes:file.size,header,footer,bookmarks};
      if(encodeURIComponent(JSON.stringify(plan)).length>60000)throw Error("Save fewer pages or bookmarks in one pass.");
      const result=await processFile("edit",new Blob(parts),plan);
      download(result,file.name.replace(/\.pdf$/i,"")+"_edited.pdf");report("Copy ready. Review the saved PDF.");
    }catch(e){report((e as Error).message);}finally{work(false);}
  }
  function add(f?:File){
    if(!f||file)return;
    if(!/\.pdf$/i.test(f.name)||f.size>64000000){report("Choose one PDF up to 64 MB.");return;}
    select(f);
    if(remember)void library("store",{kind:"recent",title:f.name},f).then(refresh).catch(e=>report(e.message));
  }
  return <>
    <Button variant="tinted" onClick={()=>show(true)}>Edit PDF</Button>
    <Dialog open={open} onOpenChange={v=>{if(!busy)show(v);}} width={1160} title="Edit PDF"
      description={file?.name??"Add notes, images and bookmarks to a copy."}
      footer={<><span role="status" className="dp-small">{message}</span>
        {file&&<Button variant="plain" disabled={busy} onClick={reset}>Close file</Button>}
        <Button disabled={!changed||busy} onClick={()=>void exportCopy()}>Download edited PDF</Button></>}>
      <fieldset disabled={busy} className="wf ed" onKeyDown={e=>{
        if((e.ctrlKey||e.metaKey)&&!(e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement)&&["z","y"].includes(e.key.toLowerCase())){
          e.preventDefault();undo(e.shiftKey||e.key==="y"?1:-1);
        }
      }} onDragEnter={e=>{e.preventDefault();e.stopPropagation();}} onDragOver={e=>{e.preventDefault();e.stopPropagation();}}
        onDrop={e=>{e.preventDefault();e.stopPropagation();if(!busy)add(e.dataTransfer.files[0]);}}>
      {!file?<><label className="wf-empty">Drop a PDF here or choose a file<input type="file" accept=".pdf" onChange={e=>add(e.target.files?.[0])}/></label>
        <label><input type="checkbox" checked={remember} onChange={e=>recent(e.target.checked)}/> Keep a local copy of PDFs opened here for recent files</label>
        <div className="saved-list">{savedList(false)}</div></>:<>
        <div className="wf-actions">
          <Button disabled={!page} onClick={()=>go(page-1)}>Previous</Button>
          {page+1} / {count||"…"}
          <Button disabled={page+1>=count} onClick={()=>go(page+1)}>Next</Button>
          <select aria-label="Magnification" value={zoom} onChange={e=>scale(+e.target.value)}>{[75,100,125,150,200].map(z=><option key={z} value={z}>{z}%</option>)}</select>
          <Button disabled={!cursor} onClick={()=>undo(-1)}>Undo</Button>
          <Button disabled={cursor===history.length-1} onClick={()=>undo(1)}>Redo</Button>
          <span>{draft.marks.length} {draft.marks.length===1?"mark":"marks"}</span>
        </div>
        <div className="ed-layout">
          <div className="ed-scroll">{src?<div className="ed-page" style={{width:zoom+"%"}}>
            <img src={src} alt={"Page "+(page+1)} onLoad={e=>{
              const el=canvas.current!;
              el.width=e.currentTarget.naturalWidth;el.height=e.currentTarget.naturalHeight;
              dimensions.current.set(page,[el.width,el.height]);draw(el,marks);
            }}/>
            {!!margins.length&&margins.some(Boolean)&&<div className="crop-guide" style={{left:margins[0]+"%",top:margins[1]+"%",right:margins[2]+"%",bottom:margins[3]+"%"}}/>}
            <canvas ref={canvas} aria-label="Draw on page" tabIndex={0}
              onPointerDown={e=>{
                if(busy||!e.isPrimary||e.button!==0||!dimensions.current.has(page))return;
                if(tool==="Image"&&!image){report("Choose an image first.");return;}
                if(tool==="Text"&&!text.trim()){report("Enter text first.");return;}
                report("");e.currentTarget.focus();e.currentTarget.setPointerCapture(e.pointerId);
                pending.current={tool,ink,size,text,image:tool==="Image"?image:undefined,page,points:[point(e)]};
              }}
              onPointerMove={e=>{
                const m=pending.current;if(!m||!e.isPrimary)return;
                if(m.tool==="Pen")m.points.push(point(e));else if(m.tool!=="Text")m.points[1]=point(e);
                draw(e.currentTarget,[...marks,m]);
              }}
              onPointerCancel={e=>{pending.current=undefined;draw(e.currentTarget,marks);}}
              onPointerUp={e=>{
                const m=pending.current;if(!m||!e.isPrimary)return;
                pending.current=undefined;
                const [x,y]=m.points[0]!,[u,v]=point(e);
                if(m.tool!=="Text"&&m.tool!=="Pen")m.points[1]=[u,v];
                const short=Math.abs(u-x)<1, flat=Math.abs(v-y)<1;
                const invalid=m.tool==="Pen"?m.points.length<2:m.tool==="Arrow"?short&&flat:
                  ["Underline","Strike through"].includes(m.tool)?short:short||flat;
                if(m.tool!=="Text"&&invalid){
                  draw(e.currentTarget,marks);report("Drag across the page to place a mark.");return;
                }
                commit({...draft,marks:[...draft.marks,m]});
              }}/>
          </div>:<p>{message||"Opening page…"}</p>}</div>
          <div className="ed-tools">
            <label>Tool<select aria-label="Tool" value={tool} onChange={e=>{
              const t=e.target.value as Tool;pick(t);color(t==="Highlight"?"#ffd400":"#153e77");width(t==="Text"?26:3);
            }}>{tools.map(t=><option key={t}>{t}</option>)}</select></label>
            {tool==="Text"&&<input aria-label="Text to add" placeholder="Text to add" value={text} maxLength={500} onChange={e=>type(e.target.value)}/>}
            {tool==="Image"?<label>Photo or signature<input type="file" accept="image/png,image/jpeg" onChange={async e=>{
              const f=e.target.files?.[0];if(!f)return;
              insert(undefined);
              try{
                if(f.size>8000000||!["image/png","image/jpeg"].includes(f.type))throw Error();
                const bitmap=await createImageBitmap(f);
                if(bitmap.width*bitmap.height>16000000){bitmap.close();throw Error();}
                insert(bitmap);report("Drag to place the image.");
              }catch{report("Choose a PNG or JPEG under 8 MB and 16 MP.");}
            }}/></label>:<>
              <label>Colour<input type="color" value={ink} onChange={e=>color(e.target.value)}/></label>
              {tool!=="Highlight"&&<label>Size · {size}<input type="range" min={1} max={tool==="Text"?96:18} value={size} onChange={e=>width(+e.target.value)}/></label>}
            </>}
            <p>{tool==="Text"?"Click where the text should start.":"Drag on the page to place a mark."} Marks are saved as an image layer. Use Redact to remove sensitive content.</p>
            <Revision key={file.lastModified} file={file} page={page} locked={!!draft.marks.length} busy={work} report={report} crop={crop} apply={applyBase}/>
            {(previous.length>0||future.length>0)&&<div className="wf-actions">
              <Button disabled={!previous.length||!!draft.marks.length} size="sm" onClick={()=>applyBase(previous.at(-1)!,"undo")}>Undo PDF edit</Button>
              <Button disabled={!future.length||!!draft.marks.length} size="sm" onClick={()=>applyBase(future[0]!,"redo")}>Redo PDF edit</Button>
            </div>}
            <details><summary>Edit marks</summary>
              <select aria-label="Choose mark" value={selected} onChange={e=>{
                const i=+e.target.value;highlight(i);if(i>=0)go(draft.marks[i]!.page);
              }}><option value={-1}>Select a mark</option>{draft.marks.map((m,i)=><option key={i} value={i}>{i+1} · {m.tool} · Page {m.page+1}</option>)}</select>
              {active&&<>
                {active.tool==="Text"&&<input aria-label="Edit text" value={active.text} onChange={e=>changeMark({text:e.target.value})}/>}
                {active.tool!=="Image"&&<input type="color" aria-label="Edit colour" value={active.ink} onChange={e=>changeMark({ink:e.target.value})}/>}
                <div className="wf-actions">{([[-5,0,"←"],[0,-5,"↑"],[0,5,"↓"],[5,0,"→"]] as const).map(([x,y,t])=>
                  <Button size="sm" key={t} onClick={()=>transform(x,y)}>{t}</Button>)}
                  <Button size="sm" onClick={()=>transform(0,0,.9)}>Smaller</Button>
                  <Button size="sm" onClick={()=>transform(0,0,1.1)}>Larger</Button>
                  <Button size="sm" onClick={()=>changeMark(null)}>Remove mark</Button></div>
              </>}
            </details>
            <details><summary>Save and resume</summary>
              <p>Sessions and recovery include the whole PDF. Local copies remain on this PC until deleted.</p>
              <input placeholder="Saved name" maxLength={100} value={label} onChange={e=>describe(e.target.value)}/>
              <Button disabled={!count} onClick={()=>queue("session")}>Save session</Button>
              <label><input type="checkbox" checked={auto} onChange={e=>recover(e.target.checked)}/>Automatic recovery for this file</label>
              <Button disabled={!changed} onClick={()=>queue("template")}>Save markup template</Button>
              <p>Templates include marks, bookmarks, headers and footers. Apply to pages of the same size.</p>
              <Button disabled={!image} onClick={()=>queue("signature")}>Save selected image as signature</Button>
              {savedList(true)}
            </details>
            <details><summary>Bookmarks</summary>
              <input placeholder="Bookmark title" value={title} maxLength={100} onChange={e=>name(e.target.value)}/>
              <Button disabled={!title.trim()} onClick={()=>{commit({...draft,bookmarks:{...draft.bookmarks,[page]:title}});name("");}}>Bookmark page</Button>
              {Object.entries(draft.bookmarks).map(([i,t])=><div key={i}><Button variant="plain" onClick={()=>go(+i)}>{+i+1} · {t}</Button>
                <button aria-label="Remove bookmark" onClick={()=>{const b={...draft.bookmarks};delete b[+i];commit({...draft,bookmarks:b});}}>×</button></div>)}
            </details>
            <details><summary>Headers and footers</summary>
              <input placeholder="Header" maxLength={100} value={header} onChange={e=>head(e.target.value)}/>
              <input placeholder="Footer" maxLength={100} value={footer} onChange={e=>foot(e.target.value)}/>
              <Button onClick={()=>foot("{page} / {pages}")}>Number pages</Button>
              <p>Added to all pages on export. Check that the margins are clear.</p>
            </details>
          </div>
        </div>
      </>}
      </fieldset>
    </Dialog>
  </>;
}
