import {useEffect,useRef,useState,type PointerEvent} from "react";
import {Button,Dialog,Switch} from "@lib/react";
import {post} from "../api";
import {allocate,download,downloadAll,processFile,typeOf} from "./workflow";

type Rules = {kind:string;format:string;width?:number;height?:number;minKB?:number;maxKB?:number;maxPages?:number;
  note?:string;url?:string;checked?:string;until?:string;expired?:boolean;preferred?:boolean;minWidth?:number;maxWidth?:number;minHeight?:number;maxHeight?:number};
type Settings = {preset:string;rules:Rules;rotate:number;fit:string;brightness:number;contrast:number;sharpness:number;
  crop?:number[];paper?:boolean;shadow?:boolean;deskew?:boolean;trim?:boolean;white?:boolean;ink?:boolean;transparent?:boolean;flatten?:boolean};
type Catalog = {presets:Record<string,Rules>;saved:Record<string,Rules>};
type Info = {format:string;bytes:number;pages:number;width?:number;height?:number;issues:string[];signed?:boolean;encrypted?:boolean};
type Row = {file:File;settings:Settings;info?:Info;result?:Blob;after?:Info;error?:string};
const blank = (rules:Rules,preset="Custom"):Settings=>({rules,preset,rotate:0,fit:"pad",brightness:100,contrast:100,sharpness:100});
const desc=(v:Info)=>[v.format.toUpperCase(),v.width?v.width+" × "+v.height+" px":v.pages?v.pages+" pages":"Locked",
  (v.bytes/1000).toFixed(1)+" KB"].join(" · ");
const toggles = [["deskew","Straighten text"],["trim","Trim margins"],["shadow","Reduce paper shadows"],["paper","Remove paper background (grayscale)"],
  ["white","Whiten light backgrounds"],["ink","Darken signature ink"],["transparent","Transparent black ink"]] as const;
const check = async (data:Blob,settings:Settings,signal?:AbortSignal):Promise<Info> =>
  JSON.parse(await (await processFile("readiness",data,settings,signal)).text());

function Picture({data,page,crop,onCrop}:{data:Blob;page:number;crop?:number[];onCrop?:(value:number[])=>void}) {
  const [url,urlFor]=useState("");
  const [failed,fail]=useState(false);
  const [start,begin]=useState<number[]>();
  const [box,draw]=useState<number[]>();
  useEffect(()=>{
    const controller=new AbortController();
    let object="";
    urlFor("");fail(false);draw(undefined);begin(undefined);
    processFile("scan-preview",data,{page,rules:{kind:"document",format:"pdf"}},controller.signal).then(b=>{
      if(!controller.signal.aborted){object=URL.createObjectURL(b);urlFor(object);}
    }).catch(()=>{if(!controller.signal.aborted)fail(true);});
    return ()=>{controller.abort();if(object)URL.revokeObjectURL(object);};
  },[data,page]);
  function point(e:PointerEvent<HTMLDivElement>){
    const rect=e.currentTarget.getBoundingClientRect();
    return [(e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height].map(x=>Math.min(1,Math.max(0,x)));
  }
  function bounds(e:PointerEvent<HTMLDivElement>){
    const [x,y]=point(e),[a,b]=start!;
    return [Math.min(x!,a!),Math.min(y!,b!),Math.max(x!,a!),Math.max(y!,b!)];
  }
  const r=box??crop;
  return <div className="prep-frame">{url?<div className="prep-image" style={{cursor:onCrop?"crosshair":"default"}}
    onPointerDown={e=>{if(onCrop){e.currentTarget.setPointerCapture(e.pointerId);begin(point(e));}}}
    onPointerMove={e=>{if(start)draw(bounds(e));}}
    onPointerCancel={()=>{begin(undefined);draw(undefined);}}
    onPointerUp={e=>{if(start){const v=bounds(e);if(v[2]!-v[0]!>.01 && v[3]!-v[1]!>.01)onCrop?.(v);begin(undefined);draw(undefined);}}}>
    <img alt={onCrop?"Source image":"Document preview"} draggable={false} src={url}/>
    {r&&<span style={{left:r[0]!*100+"%",top:r[1]!*100+"%",width:(r[2]!-r[0]!)*100+"%",height:(r[3]!-r[1]!)*100+"%"}}/>}
  </div>:failed?"No preview available":"Loading…"}</div>;
}

export function Prepare({launch}:{launch:number}) {
  useEffect(()=>{if(launch){show(true);void manage();}},[launch]);
  const [open,show]=useState(false);
  const [rows,setRows]=useState<Row[]>([]);
  const [index,choose]=useState(0);
  const [page,turn]=useState(0);
  const [busy,setBusy]=useState(false);
  const [note,tell]=useState("");
  const [name,rename]=useState("");
  const [catalog,update]=useState<Catalog>({presets:{},saved:{}});
  const picker=useRef<HTMLInputElement>(null);
  const running=useRef<AbortController|null>(null);
  const row=rows[index],opts=row?.settings,rules=opts?.rules;
  const presets={...catalog.presets,...catalog.saved};
  const names=Object.keys(presets);
  const groups:[string,string[]][]=[["Current",names.filter(k=>!presets[k]?.expired)],
    ["Past application windows",names.filter(k=>!!presets[k]?.expired)]];
  const pdf=row?.info?.format==="pdf" || (!!row&&!row.info&&typeOf(row.file)==="pdf");
  const finished=rows.filter(r=>r.result);
  const patch=(i:number,change:Partial<Row>)=>setRows(old=>old.map((r,k)=>k===i?{...r,...change}:r));
  function edit(change:Partial<Settings>){
    if(!opts)return;
    patch(index,{settings:{...opts,...change},error:"",after:undefined,result:undefined});
    tell("");
  }
  function revise(change:Partial<Rules>){
    if(!rules)return;
    const next={...rules,...change};
    if(change.format==="pdf"){next.width=0;next.height=0;}
    if(change.format && change.format!=="pdf")next.maxPages=0;
    patch(index,{info:undefined});edit({rules:next,preset:"Custom",transparent:next.format==="png"&&opts?.transparent});
  }
  useEffect(()=>{turn(0);rename("");},[index]);
  useEffect(()=>{
    if(!row||!open)return;
    const ctl=new AbortController();
    const id=setTimeout(()=>{
      void check(row.file,row.settings,ctl.signal).then(info=>{if(!ctl.signal.aborted)patch(index,{info});})
        .catch(e=>{if(!ctl.signal.aborted)patch(index,{info:undefined,error:e.message});});
    },150);
    return ()=>{clearTimeout(id);ctl.abort();};
  },[index,row?.file,opts?.rules,open]);
  async function manage(action="list"){
    try {
      const next=await post<Catalog>("/api/submissions",{action,name:action==="remove"?opts?.preset:name,rules});
      update(next);
      if(action==="save"){edit({preset:name.trim()});rename("");}
      if(action==="remove")edit({preset:"Custom"});
    } catch(e){tell((e as Error).message);}
  }
  function add(files:FileList|null){
    if(!files?.length||busy)return;
    if(files.length+rows.length>50){tell("Choose up to 50 files per submission.");return;}
    const added=Array.from(files,f=>{
      const isPDF=typeOf(f)==="pdf";
      return {file:f,settings:blank({kind:"document",format:isPDF?"pdf":"jpg"})};
    });
    choose(rows.length);setRows([...rows,...added]);tell("");
  }
  async function run(all=false,checkOnly=false){
    const ctl=new AbortController();running.current=ctl;setBusy(true);
    let count=0,total=all?0:rows.reduce((n,r,i)=>i===index?n:n+(r.result?.size??0),0);
    try {
      for(const [i,r] of rows.entries()){
        if(ctl.signal.aborted)break;
        if(!all&&i!==index)continue;
        tell((checkOnly?"Checking ":"Preparing ")+r.file.name);
        try {
          const info=await check(r.file,r.settings,ctl.signal);
          if(ctl.signal.aborted)break;
          patch(i,{info,error:""});
          if(checkOnly){if(!info.issues.length)count++;continue;}
          const result=await processFile("prepare",r.file,r.settings,ctl.signal);
          const after=await check(result,r.settings,ctl.signal);
          if(ctl.signal.aborted)break;
          if(after.issues.length)throw new Error(after.issues.join(". "));
          if(total+result.size>160000000)throw new Error("Prepare fewer files at once. Results exceed 160 MB.");
          total+=result.size;
          patch(i,{after,result,error:""});count++;
        } catch(e){
          if(ctl.signal.aborted)break;
          patch(i,{error:(e as Error).message,result:undefined,after:undefined});
        }
      }
      tell(ctl.signal.aborted?"Stopped. Completed copies are still available.":count+" of "+(all?rows.length:1)+(checkOnly?" originals meet the file rules.":" copies ready for review."));
    } finally {running.current=null;setBusy(false);}
  }
  async function exportFolder(){
    const used=new Set<string>();
    await downloadAll(finished.map(r=>({name:r.settings.rules.kind+"s/"+allocate(r.file,r.settings.rules.format,used),result:r.result})),"DocPack-submission.zip");
  }
  const builtIn=opts && Object.hasOwn(catalog.presets,opts.preset);
  return <>
    <Button variant="tinted" magnetic={false} onClick={()=>{show(true);void manage();}}>Prepare</Button>
    <Dialog open={open} onOpenChange={v=>{if(!busy)show(v);}} title="Prepare for submission" width={1140}
      description="Check upload requirements, clean scans and prepare copies. Review each result before submitting."
      footer={<>
        <span className="dp-small" role="status">{note}</span>
        {busy?<Button onClick={()=>running.current?.abort()}>Stop</Button>:<>
          {finished.length>0&&<Button variant="tinted" onClick={()=>void exportFolder()}>Download ZIP ({finished.length})</Button>}
          {row?.result&&rules&&<Button variant="tinted" onClick={()=>download(row.result!,row.file.name.replace(/\.[^.]*$/,"")+"_prepared."+rules.format)}>Download copy</Button>}
          {rows.length>1&&<Button variant="tinted" onClick={()=>void run(true)}>Prepare all</Button>}
          <Button disabled={!row} variant="filled" onClick={()=>void run()}>Prepare copy</Button>
        </>}
      </>}>
      <div className="wf prep" onDragEnter={e=>{e.stopPropagation();e.preventDefault();}} onDragOver={e=>{e.stopPropagation();e.preventDefault();}}
        onDragLeave={e=>e.stopPropagation()} onDrop={e=>{e.stopPropagation();e.preventDefault();add(e.dataTransfer.files);}}>
        <div className="wf-actions">
          <input ref={picker} type="file" multiple hidden accept=".pdf,.jpg,.jpeg,.png,.webp,.bmp,.tif,.tiff" onChange={e=>{add(e.target.files);e.target.value="";}}/>
          <Button disabled={busy} onClick={()=>picker.current?.click()}>Add files</Button>
          {row&&<>
            <Button variant="tinted" disabled={busy} onClick={()=>void run(true,true)}>Check originals</Button>
            <Button variant="plain" disabled={busy} onClick={()=>{setRows([]);choose(0);tell("");}}>Clear list</Button>
          </>}
        </div>
        {!row||!opts||!rules?<div className="wf-empty"><h3>Drop scans, photographs or signatures here</h3><p>PDF, JPEG, PNG, WebP, BMP or single-page TIFF · 64 MB per file</p></div>:
        <div className="prep-grid">
          <div className="wf-list">{rows.map((r,i)=><button key={i} aria-pressed={i===index} onClick={()=>choose(i)}>
            <strong>{r.file.name}</strong><small>{r.settings.preset}</small>
            <small>{r.error?"Needs review":r.result?"Copy ready":!r.info?"Unchecked":r.info.issues.length?"Needs changes":"Meets file rules"}</small></button>)}</div>
          <div className="prep-review">
            <div className="wf-actions"><strong>{row.file.name}</strong>
              <Button size="sm" variant="plain" disabled={busy} onClick={()=>{setRows(rows.filter((_,i)=>i!==index));choose(0);turn(0);tell("");}}>Remove</Button></div>
            <p>{row.info?desc(row.info):"Checking file…"}</p>
            {row.info?.issues.map(s=><p key={s} className="prep-alert">{s}</p>)}
            {row.error&&<p role="alert" className="prep-alert">{row.error}</p>}
            <div className="prep-panes">
              <div><small>Original</small><Picture data={row.file} page={page} crop={opts.crop} onCrop={pdf||busy?undefined:crop=>edit({crop})}/></div>
              {row.result&&<div><small>Prepared copy</small><Picture data={row.result} page={page}/></div>}
            </div>
            {row.after&&<p><strong>{desc(row.after)}</strong> · Meets file rules</p>}
            {pdf&&row.info&&row.info.pages>1&&<div className="wf-actions">
              <Button disabled={page===0} onClick={()=>turn(page-1)}>Previous</Button>{page+1} / {row.info.pages}
              <Button disabled={page>=row.info.pages-1} onClick={()=>turn(page+1)}>Next</Button></div>}
            {!pdf&&<p>Drag on the original to crop. {opts.crop&&<Button variant="plain" disabled={busy} onClick={()=>edit({crop:undefined})}>Reset crop</Button>}</p>}
            {builtIn&&rules.expired&&<p className="prep-past"><strong>Past application window.</strong> This preset closed on {rules.until}. Use it only if the current notice has the same rules.</p>}
            {rules.note&&<p>{rules.note} <a href={rules.url} target="_blank" rel="noreferrer">Official source</a>{builtIn&&rules.checked&&<> · Checked {rules.checked}</>}</p>}
            <small>File checks do not guarantee acceptance. Check readability and the current portal instructions.</small>
          </div>
          <fieldset disabled={busy} className="prep-settings">
            <label>Preset<select value={opts.preset} onChange={e=>{
              const key=e.target.value;
              patch(index,{settings:blank(presets[key]??{kind:"document",format:pdf?"pdf":"jpg"},key),result:undefined,after:undefined,info:undefined,error:""});tell("");
            }}><option>Custom</option>
              {groups.map(([label,keys])=>keys.length>0&&<optgroup key={label} label={label}>{keys.map(k=><option key={k}>{k}</option>)}</optgroup>)}
            </select></label>
            {builtIn?<><p>{rules.format.toUpperCase()} · {rules.minKB?rules.minKB+"–":"Up to "}{rules.maxKB} KB
              {rules.width?" · Target "+rules.width+" × "+rules.height+" px":""}</p>
              <Button size="sm" variant="plain" onClick={()=>edit({preset:"Custom",rules:{format:rules.format,kind:rules.kind,width:rules.width,height:rules.height,minKB:rules.minKB,maxKB:rules.maxKB}})}>Customize limits</Button></>:
            <>
              <div className="prep-fields">
                <label>Type<select value={rules.kind} onChange={e=>revise({kind:e.target.value})}>
                  <option value="document">Document</option><option value="photo">Photo</option><option value="signature">Signature</option></select></label>
                <label>Format<select value={rules.format} onChange={e=>revise({format:e.target.value})}>
                  <option value="jpg">JPEG</option><option value="png">PNG</option><option value="pdf">PDF</option></select></label>
                {(["minKB","maxKB",...(rules.format==="pdf"?["maxPages"]:["width","height"])] as ("minKB"|"maxKB"|"maxPages"|"width"|"height")[]).map(key=>
                  <label key={key}>{{minKB:"Min KB",maxKB:"Max KB",maxPages:"Max pages",width:"Width (px)",height:"Height (px)"}[key]}
                  <input type="number" min={1} placeholder="Any" value={rules[key]||""} onChange={e=>revise({[key]:Number(e.target.value)})}/></label>)}
              </div>
              {opts.preset==="Custom"?<div className="wf-actions"><input placeholder="Preset name" maxLength={60} value={name} onChange={e=>rename(e.target.value)}/>
                <Button size="sm" variant="tinted" disabled={!name.trim()} onClick={()=>void manage("save")}>Save limits</Button></div>:
                <Button variant="plain" size="sm" onClick={()=>void manage("remove")}>Delete saved preset</Button>}
            </>}
            {pdf&&<><p>All pages become images. Text layers, links, forms and attachments are removed. Signed and protected PDFs are excluded.</p>
              <Switch checked={!!opts.flatten} onCheckedChange={flatten=>edit({flatten})}>Allow flattening</Switch></>}
            {rules.format!=="pdf"&&<label>Resize<select value={opts.fit} onChange={e=>edit({fit:e.target.value})}>
              <option value="pad">Fit with white margins</option><option value="crop">Fill and crop edges</option></select></label>}
            <div className="wf-actions"><Button size="sm" variant="tinted" onClick={()=>edit({rotate:(opts.rotate+90)%360})}>Turn 90°</Button>{opts.rotate}°</div>
            {toggles.map(([key,title])=>key==="transparent"&&rules.format!=="png"?null:
              <Switch key={key} checked={!!opts[key]} onCheckedChange={on=>edit({[key]:on})}>{title}</Switch>)}
            {(["brightness","contrast","sharpness"] as const).map(k=><label key={k}>{k[0]!.toUpperCase()+k.slice(1)} · {opts[k]}%
              <input type="range" min={0} max={220} value={opts[k]} onChange={e=>edit({[k]:Number(e.target.value)})}/></label>)}
            <Button size="sm" variant="plain" onClick={()=>edit({...blank(rules,opts.preset),deskew:false,paper:false,shadow:false,ink:false,white:false,transparent:false,trim:false,crop:undefined,flatten:false})}>Reset edits</Button>
          </fieldset>
        </div>}
      </div>
    </Dialog>
  </>;
}
