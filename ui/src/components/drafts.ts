import { processFile } from "./workflow";
import type { Draft, Mark, Point } from "./Editor";

export type Entry={kind:"session"|"recovery"|"signature"|"recent"|"template";id:string;title:string;time:number};
type Stored={name:string;page:number;header:string;footer:string;bookmarks:Draft["bookmarks"];dimensions:[number,Point][];marks:(Omit<Mark,"image">&{asset:number})[];sizes:number[]};
export const library=async(op:string,entry:Partial<Entry>={},data=new Blob(["."]))=>
  JSON.parse(await (await processFile("library",data,{op,...entry})).text()) as Entry[];
export const load=(id:string)=>processFile("library",new Blob(["."]),{op:"load",id});
export async function png(image:ImageBitmap){
  const c=document.createElement("canvas");c.width=image.width;c.height=image.height;
  c.getContext("2d")!.drawImage(image,0,0);
  return new Promise<Blob>((ok,fail)=>c.toBlob(b=>b?ok(b):fail(Error("Image could not be saved."))));
}
export async function pack(file:File,draft:Draft,page:number,header:string,footer:string,dimensions:Map<number,Point>,template=false){
  const images:ImageBitmap[]=[];
  const marks=draft.marks.map(({image,...m})=>{
    if(image&&!images.includes(image))images.push(image);
    return {...m,asset:image?images.indexOf(image):-1};
  });
  const parts=[template?new Blob():file] as Blob[];
  for(const img of images)parts.push(await png(img));
  const meta:Stored={name:file.name,marks,page,header,footer,bookmarks:draft.bookmarks,dimensions:[...dimensions],sizes:parts.map(p=>p.size)};
  const json=new Blob([JSON.stringify(meta)]);
  if(json.size>12000000)throw Error("Too many drawing points to save.");
  return new Blob([String(json.size).padStart(8,"0"),json,...parts]);
}
export async function unpack(data:Blob){
  const length=Number(await data.slice(0,8).text());
  if(!length||length>12000000)throw Error("Invalid draft.");
  const meta=JSON.parse(await data.slice(8,8+length).text()) as Stored;
  let pos=8+length;
  const parts=meta.sizes.map(size=>data.slice(pos,pos+=size));
  if(pos!==data.size)throw Error("Incomplete draft.");
  const images=await Promise.all(parts.slice(1).map(b=>createImageBitmap(b)));
  const marks=meta.marks.map(({asset,...m})=>({...m,image:images[asset]}));
  const file=new File([parts[0]!],meta.name,{type:"application/pdf"});
  return {...meta,file,draft:{marks,bookmarks:meta.bookmarks}};
}
