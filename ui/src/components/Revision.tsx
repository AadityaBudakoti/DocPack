import { useState } from "react";
import { Button } from "@lib/react";
import { processFile } from "./workflow";

type Field={key:string;kind:string;required:boolean;value:string|boolean;options:[string,string][]};
type Props={file:File;page:number;locked:boolean;apply:(file:File)=>void;busy:(value:boolean)=>void;report:(text:string)=>void;crop:(m:number[])=>void};
export function Revision({file,page,locked,apply,busy,report,crop}:Props){
  const [fields,list]=useState<Field[]>([]),[values,update]=useState<Record<string,string|boolean>>({});
  const [old,find]=useState(""),[replacement,replace]=useState(""),[all,scope]=useState(false);
  const [margins,set]=useState([0,0,0,0]);
  async function run(mode:string){
    const plan={mode,values,old,new:replacement,page:all?null:page,margins};
    busy(true);report("Checking PDF…");
    try{
      if(encodeURIComponent(JSON.stringify(plan)).length>58000)throw Error("Apply fewer fields at a time.");
      const blob=await processFile("revise",file,plan);
      if(mode==="fields"){
        const items=JSON.parse(await blob.text()) as Field[];
        list(items);update({});
        report(items.length?"Review required fields before applying.":"No supported writable fields found.");
      }else{
        if(blob.size>64000000)throw Error("The revised document exceeds 64 MB.");
        crop([]);apply(new File([blob],file.name,{type:"application/pdf"}));
      }
    }catch(e){report((e as Error).message);}finally{busy(false);}
  }
  return <details onToggle={e=>crop(e.currentTarget.open?margins:[])}>
    <summary>Forms, text and crop</summary>
    <p>Apply changes to the working copy before adding marks. Download to keep your changes.</p>
    <Button onClick={()=>void run("fields")}>Read form fields</Button>
    {fields.map(f=>{
      const value=Object.hasOwn(values,f.key)?values[f.key]!:f.value;
      const write=(v:string|boolean)=>update({...values,[f.key]:v});
      return <label key={f.key}>{f.key}{f.required?" *":""}
        {f.kind==="check"?<input type="checkbox" checked={!!value} onChange={e=>write(e.target.checked)}/>:
         f.options.length?<select value={String(value)} onChange={e=>write(e.target.value)}>
            <option disabled value="">Select</option>{f.options.map(([k,t])=><option key={k} value={k}>{t}</option>)}</select>:
         f.kind==="multi"?<textarea value={String(value)} onChange={e=>write(e.target.value)}/>:
         <input value={String(value)} onChange={e=>write(e.target.value)}/>}
      </label>;
    })}
    {!!fields.length&&<Button disabled={!Object.keys(values).length} onClick={()=>void run("fill")}>Apply fields</Button>}
    <label>Text and crop range<select value={all?"all":"page"} onChange={e=>scope(e.target.value==="all")}>
      <option value="page">Current page</option><option value="all">All pages</option>
    </select></label>
    <input placeholder="Find exact text" value={old} onChange={e=>find(e.target.value)}/>
    <input placeholder="Replacement" value={replacement} onChange={e=>replace(e.target.value)}/>
    <Button disabled={!old.trim()||old===replacement||!!Object.keys(values).length} onClick={()=>void run("replace")}>Replace matches</Button>
    <p>For standard PDF fonts and single text runs. Scans and custom fonts are skipped. Check spacing after replacement. Use Redact for confidential text.</p>
    {["Left","Top","Right","Bottom"].map((side,i)=><label key={i}>{side} · {margins[i]}%
      <input type="range" min="0" max="45" value={margins[i]} onChange={e=>{
        const next=margins.map((v,n)=>n===i?Number(e.target.value):v);set(next);crop(next);
      }}/></label>)}
    <Button disabled={locked||!margins.some(Boolean)||!!Object.keys(values).length} onClick={()=>void run("crop")}>Apply crop</Button>
    <p>{locked?"Remove marks before cropping. ":""}Cropping hides the margins. Their contents remain in the PDF.</p>
    <Button variant="plain" disabled={!!Object.keys(values).length} onClick={()=>void run("repair")}>Rebuild PDF structure</Button>
  </details>;
}
