import {mkdirSync,readdirSync,existsSync,statSync} from "node:fs";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
export interface Volume {title:string;startChapter:number;}
export function parseVolumes(raw:unknown):Volume[]{
 if(!Array.isArray(raw)||raw.length>10000)throw Error("Invalid volumes");
 let last=0;
 return raw.map((r,i)=>{
  if(!r||typeof r.title!=="string"||!r.title.trim()||r.title.length>200||!Number.isSafeInteger(r.startChapter)||r.startChapter<=last||(i===0&&r.startChapter!==1))throw Error("Volumes must start at chapter 1 and be in ascending order");
  last=r.startChapter;return {title:r.title,startChapter:r.startChapter};
 });
}
export function parseImportedChapter(title:string,text:string){
 const body=text.replace(/^\uFEFF/,"").trim();
 if(!body||body.length>1000000||!title.trim()||title.length>500)throw Error("Invalid imported chapter");
 const header=body.match(/^#\s+([^\n]+)\r?\n/);
 return {title:header?header[1].trim():title,body:header?body.slice(header[0].length).trim():body};
}
export class ProjectLibrary {
 constructor(readonly root:string){mkdirSync(join(root,"projects"),{recursive:true});}
 path(id:string){
  if(id==="legacy")return this.root;
  if(!/^[a-f0-9-]{36}$/.test(id))throw Error("Invalid project ID");
  const path=join(this.root,"projects",id);
  if(!existsSync(path)||!statSync(path).isDirectory())throw Error("Unknown project");
  return path;
 }
 ids(){return ["legacy",...readdirSync(join(this.root,"projects"),{withFileTypes:true}).filter(d=>d.isDirectory()&&/^[a-f0-9-]{36}$/.test(d.name)).map(d=>d.name)];}
 create(){const id=randomUUID();mkdirSync(join(this.root,"projects",id),{mode:0o700});return id;}
}
