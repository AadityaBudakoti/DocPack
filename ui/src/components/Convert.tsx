import { useEffect, useRef, useState } from "react";
import { Button, Dialog, SegmentedControl, Switch } from "@lib/react";
import { post } from "../api";
import { allocate, download, downloadAll, label, note, processFile, typeOf, type Catalog, type Item, type Mode, type Plan } from "./workflow";

type Change = {change:string;before?:number;after?:number;text_changed?:boolean;size_changed?:boolean;appearance_changed?:boolean};

function Difference({files,change}:{files:File[];change:Change}) {
  const ref=useRef<HTMLCanvasElement>(null);
  const [error,fail]=useState("");
  useEffect(()=>{
    const ctl=new AbortController();
    async function render(){
      const images:ImageBitmap[]=[];
      try{
        for(const [i,n] of [change.before,change.after].entries()){
          if(!n)return;
          const b=await processFile("scan-preview",files[i]!,{page:n-1,rules:{format:"pdf",kind:"document"}},ctl.signal);
          images.push(await createImageBitmap(b));
        }
        if(!ref.current||ctl.signal.aborted)return;
        const c=ref.current,ctx=c.getContext("2d")!;
        const w=Math.max(...images.map(v=>v.width)),h=Math.max(...images.map(v=>v.height));
        c.width=w*2;c.height=h;
        ctx.fillStyle="white";ctx.fillRect(0,0,c.width,h);
        images.forEach((v,i)=>ctx.drawImage(v,i*w,0));
        const a=ctx.getImageData(0,0,w,h),b=ctx.getImageData(w,0,w,h);
        for(let i=0;i<a.data.length;i+=4){
          if([0,1,2].some(k=>Math.abs(a.data[i+k]!-b.data[i+k]!)>20)){
            a.data[i]=234;a.data[i+1]=63;a.data[i+2]=62;
            b.data[i]=0;b.data[i+1]=136;b.data[i+2]=84;
          }
        }
        ctx.putImageData(a,0,0);ctx.putImageData(b,w,0);
      }catch{if(!ctl.signal.aborted)fail("Preview unavailable.");}finally{images.forEach(v=>v.close());}
    }
    void render();return ()=>ctl.abort();
  },[change.before,change.after,files[0],files[1]]);
  return <><p>{error||"Original on the left, revision on the right. Coloured pixels indicate changes."}</p>
    <canvas style={{width:"100%"}} ref={ref}/></>;
}

function Report({text,files}:{text:string;files:File[]}) {
  const [selected,inspect]=useState(-1);
  const info = JSON.parse(text);
  if (Array.isArray(info.changes)) return <>
    <h3>{info.differences ? info.differences+(info.differences===1?" page difference":" page differences") : "No page differences detected"}</h3>
    <p>{info.pages_before} {info.pages_before===1?"page":"pages"} before · {info.pages_after} {info.pages_after===1?"page":"pages"} after</p>
    {selected>=0&&info.changes[selected]&&<Difference change={info.changes[selected]} files={files}/>}
    {info.changes.slice(0,100).map((c:Change,i:number)=>
      <div className="wf-fact" key={i}>
        {c.before&&c.after&&<Button size="sm" onClick={()=>inspect(selected===i?-1:i)}>{selected===i?"Hide":"View changes"}</Button>}
        <strong>{c.change==="modified"?"Page "+c.before+" → "+c.after:"Page "+(c.before??c.after)}</strong>
        <span>{c.change==="added"?"Added":c.change==="removed"?"Removed":
          [c.text_changed?"Text":"",c.size_changed?"Size":"",c.appearance_changed?"Appearance":""].filter(Boolean).join(", ")}</span>
      </div>)}
    <p>Checks rendered pages and text. Download the report for all pages and changed areas.</p>
  </>;
  const fields: Record<string,string> = {format:"Format",pages:"Pages",encrypted:"Encrypted",locked:"Locked",signed:"Signed",
    form_fields:"Form fields",attachments:"Attachments",opening_action:"Opening action",javascript_actions:"Script actions",
    script_name_tree:"Script directory",bookmarks:"Bookmarks",xfa:"XFA form",portfolio:"Portfolio",xmp_metadata:"XMP metadata",
    metadata_keys:"Metadata fields",fonts:"Page fonts"};
  return <>{Object.entries(fields).filter(([key])=>Object.hasOwn(info,key)).map(([key,title])=>{
    const v = info[key];
    return <div className="wf-fact" key={key}><strong>{title}</strong>
      <span>{Array.isArray(v)?v.join(", ")||"None":typeof v==="boolean"?(v?"Yes":"No"):String(v)}</span></div>;
  })}<p>Download the report for page dimensions, rotations and annotation counts. Inspection cannot rule out all active content.</p></>;
}

function Preview({row,files}:{row:Item;files:File[]}) {
  const [url, setUrl] = useState("");
  const report = row.plan.steps.length===0 && row.name?.endsWith(".json");
  const [text, setText] = useState("");
  const ext = row.name?.split(".").pop() ?? "";
  useEffect(() => {
    const data = row.result;
    if (!data) return;
    const abort = new AbortController();
    let obj = "";
    setText("");setUrl("");
    async function load(data: Blob) {
      if (report) {
        const result = await data.text();
        if (!abort.signal.aborted) setText(result);
      } else if (["png","jpg","webp","pdf"].includes(ext)) {
        const blob = ext==="pdf" ? await processFile("preview",data,{},abort.signal) : data;
        if (!abort.signal.aborted) {
          obj = URL.createObjectURL(blob);
          setUrl(obj);
        }
      } else if (["md","txt","json","csv","tsv","html","tex","rst"].includes(ext)) {
        const s = await data.slice(0,24000).text();
        if (!abort.signal.aborted) setText(s+(data.size>24000?"\n… Preview shortened":""));
      } else setText("Download this file to review it in its native application.");
    }
    void load(data).catch(()=>setText("Preview unavailable. You can still download this result."));
    return () => {abort.abort();if(obj) URL.revokeObjectURL(obj);};
  },[row.result,ext,report]);
  return <section className="wf-preview">
    <strong>{row.name} · {Math.ceil((row.result?.size??0)/1000)} KB{ext==="pdf"?" · First page":""}</strong>
    {report && text.startsWith("{") ? <Report text={text} files={files}/> : url ? <img src={url} alt="Output preview"/> : <pre>{text || "Loading…"}</pre>}
  </section>;
}

const modes = [{value:"convert",label:"Convert"},{value:"stamp",label:"Mark pages"},
  {value:"inspect",label:"Inspect"},{value:"compare",label:"Compare"}] as const;
const defaults: Catalog = {office:false,routes:{},saved:{}};

export function Convert({launch}:{launch:number}) {
  useEffect(()=>{if(launch){show(true);void settings();}},[launch]);
  const [open, show] = useState(false);
  const [mode, setMode] = useState<Mode>("convert");
  const [catalog, setCatalog] = useState(defaults);
  const [rows,setRows] = useState<Item[]>([]);
  const [selected,select] = useState(0);
  const [busy,setBusy] = useState(false);
  const [message,report] = useState("");
  const [name,rename] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const current = useRef<AbortController | null>(null);
  const item = rows[selected], plan = item?.plan;
  const routes = catalog.routes;
  const results = rows.filter(r=>r.result);
  const readOnly = mode==="inspect" || mode==="compare";
  const final = plan?.steps.at(-1) ?? plan?.source;
  const update = (index:number, patch:Partial<Item>) =>
    setRows(old=>old.map((row,i)=>i===index?{...row,...patch}:row));
  function edit(change:Partial<Plan>) {
    if (plan) update(selected,{plan:{...plan,...change},name:undefined,result:undefined,status:"Ready",error:""});
  }
  function reset(m:Mode) { if (busy) return; setMode(m);setRows([]);select(0);report("");rename(""); }
  async function settings(action="list", key=name) {
    try {
      const next = await post<Catalog>("/api/workflows",{action,name:key,plan:action==="save"?plan:undefined});
      setCatalog(next);rename("");
      report(action==="save"?"Workflow saved on this computer.":"");
    } catch (e) { report((e as Error).message); }
  }
  function add(input:FileList|null) {
    if (!input?.length || busy) return;
    const files = Array.from(input);
    if (!Object.keys(routes).length) { report("Loading supported formats. Try again shortly.");return; }
    if (rows.length+files.length>(mode==="compare"?2:200)) {
      report(mode==="compare"?"Select exactly two PDFs.":"Choose up to 200 files per batch.");return;
    }
    const added = files.map(file=>{
      const source=typeOf(file);
      const valid=Object.hasOwn(routes,source) && (mode==="convert" || source==="pdf");
      const error=!valid?"Unsupported file type":file.size>64*1024**2 || !file.size?"Choose a nonempty file up to 64 MB":"";
      return {file,plan:{source,steps:mode==="convert" && valid?[routes[source]![0]!]:[],
        layout:catalog.office,watermark:"",numbers:mode==="stamp",start:1,template:"classic"},status:error?"Skipped":"Ready",error};
    });
    setRows(old=>[...old,...added]);
    if(!rows.length) select(Math.max(0,added.findIndex(r=>!r.error)));
    report("");
  }
  async function run() {
    if (busy || !rows.length) return;
    const ctl = new AbortController();current.current=ctl;
    setBusy(true);report("");
    const used = new Set<string>();
    let total=0, count=0;
    const list=mode==="compare"?rows.slice(0,1):rows;
    setRows(old=>old.map(r=>({...r,result:undefined,name:undefined,status:r.status==="Skipped"?"Skipped":"Waiting"})));
    try {
      for (const [index,row] of list.entries()) {
        if (row.status==="Skipped" || ctl.signal.aborted) continue;
        update(index,{status:"Working",error:""});
        try {
          const pair=mode==="compare";
          const data=pair?new Blob([row.file,rows[1]!.file]):row.file;
          const result=await processFile(readOnly?mode:"run",data,pair?{split:row.file.size}:row.plan,ctl.signal);
          if (ctl.signal.aborted) break;
          if (total+result.size>160*1024**2) throw new Error("Batch exceeds 160 MB of results. Run smaller groups.");
          total+=result.size;
          const ext=readOnly?"json":row.plan.steps.at(-1)??row.plan.source;
          const output=allocate(row.file,ext,used);
          update(index,{status:"Done",name:output,result});
          if (pair) update(1,{status:"Compared"});
          if (count++===0) select(index);
        } catch(e) {
          if (ctl.signal.aborted) break;
          update(index,{status:"Failed",error:(e as Error).message});
        }
      }
      if (ctl.signal.aborted) setRows(old=>old.map(r=>["Working","Waiting"].includes(r.status)?{...r,status:"Stopped"}:r));
      report((ctl.signal.aborted?"Stopped. ":"")+count+" of "+list.length+" results ready.");
    } finally {current.current=null;setBusy(false);}
  }
  const valid = rows.some(r=>r.status!=="Skipped") && (mode!=="compare" || (rows.length===2 && !rows.some(r=>r.status==="Skipped")));
  return <>
    <Button variant="tinted" magnetic={false} onClick={()=>{show(true);void settings();}}>Convert</Button>
    <Dialog open={open} onOpenChange={v=>{if(!busy)show(v);}} width={980}
      title="Document tools" description="Files are processed locally. Choose up to 200 files, 64 MB each."
      footer={<>
        <span className="dp-muted dp-small" role="status">{message}</span>
        {busy?<Button onClick={()=>current.current?.abort()}>Stop</Button>:<>
          {results.length>1 && <Button onClick={()=>void downloadAll(results)}>Download ZIP</Button>}
          {item?.result && item.name && <Button variant="tinted" onClick={()=>download(item.result!,item.name!)}>Download selected</Button>}
          <Button variant="filled" disabled={!valid} onClick={()=>void run()}>{readOnly?(mode==="compare"?"Compare PDFs":"Inspect PDFs"):results.length?"Run again":"Run workflow"}</Button>
        </>}
      </>}>
      <div className="wf" onDragOver={e=>{e.preventDefault();e.stopPropagation();}}
        onDragEnter={e=>{e.preventDefault();e.stopPropagation();}} onDragLeave={e=>e.stopPropagation()}
        onDrop={e=>{e.preventDefault();e.stopPropagation();add(e.dataTransfer.files);}}>
        <SegmentedControl<Mode> aria-label="Document tool" value={mode} onValueChange={m=>reset(m)}
          options={modes.map(m=>({...m,disabled:busy}))}/>
        <div className="wf-actions">
          <input hidden type="file" ref={picker} multiple onChange={e=>{add(e.target.files);e.target.value="";}}/>
          <input hidden type="file" ref={folder} multiple {...{webkitdirectory:""}} onChange={e=>{add(e.target.files);e.target.value="";}}/>
          <Button disabled={busy || !Object.keys(routes).length} onClick={()=>picker.current?.click()}>Add files</Button>
          {mode!=="compare" && <Button variant="tinted" disabled={busy || !Object.keys(routes).length} onClick={()=>folder.current?.click()}>Add folder</Button>}
          {!!rows.length && <Button variant="plain" disabled={busy} onClick={()=>reset(mode)}>Clear list</Button>}
        </div>
        {!rows.length?<div className="wf-empty">
          <h3>{mode==="compare"?"Drop two PDFs in revision order":mode==="stamp"?"Add watermarks and page numbers":mode==="inspect"?"Check document details":"Drop documents, images or spreadsheets here"}</h3>
          <p>{mode==="convert"?Object.keys(routes).map(label).join(" · "):mode==="inspect"?"Review page dimensions, fonts, metadata keys and attachment counts. This report is not a security scan.":mode==="compare"?"Compares visible pages and selectable text. Metadata and attachments are excluded.":"Choose a PDF to mark. Watermarks do not conceal underlying text."}</p>
        </div>:<div className="wf-layout">
          <div className="wf-list">{rows.map((r,i)=><button key={i} type="button" aria-pressed={selected===i}
            onClick={()=>select(i)}><strong>{r.file.webkitRelativePath || r.file.name}</strong>
            <small>{readOnly?(mode==="compare"?(i?"After":"Before"):"PDF"): [r.plan.source,...r.plan.steps].map(label).join(" → ")} · {r.status}</small></button>)}</div>
          {item && plan && <div className="wf-detail" key={selected}>
            <div className="wf-actions"><strong>{item.file.name}</strong>
              <Button size="sm" variant="plain" disabled={busy} onClick={()=>{setRows(rows.filter((_,i)=>i!==selected).map(r=>mode==="compare"?{...r,result:undefined,status:r.status==="Skipped"?r.status:"Ready"}:r));select(0);report("");}}>Remove</Button>
            </div>
            {item.error && <p role="alert">{item.error}</p>}
            {item.status!=="Skipped" && !readOnly && <fieldset disabled={busy}>
              {mode==="convert" && plan.steps.map((step,i)=>{
                const input=i?plan.steps[i-1]!:plan.source;
                return <div className="wf-actions" key={i}>
                  <label>{label(input)} → <select aria-label={"Output "+(i+1)} value={step}
                    onChange={e=>edit({steps:[...plan.steps.slice(0,i),e.target.value],numbers:false,watermark:""})}>
                    {routes[input]?.map(t=><option key={t} value={t}>{label(t)}</option>)}
                  </select></label>
                  {i>0 && <button type="button" onClick={()=>edit({steps:plan.steps.slice(0,i),numbers:false,watermark:""})}>Remove step</button>}
                </div>;
              })}
              {mode==="convert" && plan.steps.length<4 && routes[final!]?.length &&
                <Button size="sm" variant="plain" onClick={()=>edit({steps:[...plan.steps,routes[final!]![0]!],numbers:false,watermark:""})}>+ Add conversion</Button>}
              {final==="pptx" && (plan.steps.at(-2)??plan.source)!=="pdf" && <label>Slide theme <select value={plan.template} onChange={e=>edit({template:e.target.value})}>
                <option value="classic">Classic</option><option value="navy">Navy</option><option value="paper">Paper</option>
              </select></label>}
              {plan.steps.some((t,i)=>t==="pdf" && ["docx","pptx","odt","xlsx"].includes(plan.steps[i-1]??plan.source)) &&
                (catalog.office ? <Switch checked={!!plan.layout} onCheckedChange={layout=>edit({layout})}>Preserve Office layout</Switch>
                  : <small>Basic conversion only. Use Complete for Office layout rendering.</small>)}
              {final==="pdf" && <>
                <label>Watermark<input className="dp-input" placeholder="Optional text" maxLength={80} value={plan.watermark} onChange={e=>edit({watermark:e.target.value})}/></label>
                <Switch checked={plan.numbers} onCheckedChange={numbers=>edit({numbers})}>Page numbers</Switch>
                {plan.numbers && <label>Start at <input type="number" min={0} max={999999} value={plan.start} onChange={e=>edit({start:Number(e.target.value)})}/></label>}
              </>}
              <small>{note(plan)}</small>
              {rows.length>1 && <Button variant="tinted" size="sm" onClick={()=>setRows(rows.map(r=>r.plan.source===plan.source && r.status!=="Skipped"?{...r,plan:{...plan},status:"Ready",result:undefined,error:""}:r))}>Apply to all {label(plan.source)} files</Button>}
              <details><summary>Saved workflows</summary>
                <p>Saved locally, including watermark text. Files and paths are excluded.</p>
                <div className="wf-actions"><input placeholder="Workflow name" maxLength={60} value={name} onChange={e=>rename(e.target.value)}/>
                  <Button size="sm" disabled={!name.trim()} onClick={()=>void settings("save")}>Save</Button></div>
                {Object.entries(catalog.saved).filter(([,p])=>p.source===plan.source && !!p.steps.length===(mode==="convert")).map(([key,p])=>
                  <div className="wf-actions" key={key}><Button size="sm" onClick={()=>edit(p)}>{key}</Button>
                    <Button variant="plain" size="sm" onClick={()=>void settings("remove",key)}>Delete</Button></div>)}
              </details>
            </fieldset>}
            {item.result?<Preview key={item.name} row={item} files={rows.map(r=>r.file)}/>:readOnly && <p>{mode==="compare"?"Compare page appearance and text in the order shown.":"View document properties without changing the file."}</p>}
          </div>}
        </div>}
      </div>
    </Dialog>
  </>;
}
