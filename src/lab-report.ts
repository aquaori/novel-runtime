import {mkdirSync,writeFileSync,renameSync,rmSync,existsSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {deflateRawSync,inflateRawSync} from "node:zlib";
import type {LabReport} from "./lab.js";
import {labCases,selectedLabCases,labSuites,type PreviousLab,type PreviousCase,type LabSuite} from "./lab-catalog.js";
function atomic(file:string,content:string|Buffer){const tmp=file+".tmp-"+randomUUID();try{writeFileSync(tmp,content,{encoding:"utf8",flag:"wx",mode:0o600});renameSync(tmp,file);}finally{rmSync(tmp,{force:true});}}
export function writeLabReport(directory:string,r:LabReport){
 mkdirSync(directory,{recursive:true,mode:0o700});const blind=join(directory,"blind"),priv=join(directory,"private");mkdirSync(blind,{recursive:true,mode:0o700});mkdirSync(priv,{recursive:true,mode:0o700});
 for(const s of r.samples){if(!/^[a-f0-9-]{36}$/.test(s.id))throw Error("Invalid sample id");const path=join(blind,s.id+".md");if(!existsSync(path))atomic(path,s.body);}
 // Keep treatment labels and diagnostic outputs away from the blind manuscripts.
 atomic(join(priv,"report.json"),JSON.stringify({...r,samples:r.samples.map(s=>({id:s.id,chars:s.body.length}))},null,2));
 atomic(join(priv,"mapping.json"),JSON.stringify(r.mapping,null,2));
 const total=r.requests.reduce((a,x)=>a+(x.usage?.totalTokens??0),0),reported=r.requests.filter(x=>x.usage).length;
 const count=(status:string)=>r.cases.filter(c=>c.status===status).length;
 const md=["# Novel Runtime Lab Report","", "Run: "+r.id,"Version: "+r.version,...(r.config.sourceRunId?["Rerun of: "+r.config.sourceRunId]:[]),"Mode: "+r.mode,"Status: "+r.status,"Platform: "+r.platform,"Model: "+(r.model||"(none)"),"Started: "+r.started,"Finished: "+(r.finished??"(running)"),"", "Passed "+count("pass")+" / Failed "+count("fail")+" / Skipped "+count("skip")+" / Blocked "+count("blocked"),"Model requests: "+r.calls+" / "+r.config.maxCalls,"Reported tokens: "+total+" ("+reported+" requests with usage; missing usage is unknown)","","| Case | Result | Calls | ms | Details |","|---|---|---:|---:|---|",...r.cases.map(c=>"| "+c.id+" | "+c.status+" | "+c.calls+" | "+c.ms+" | "+c.detail.replaceAll("|","/").replaceAll("\n"," ")+" |"),"","## Findings","",...r.cases.flatMap(c=>(c.findings??[]).map(f=>"- "+c.id+" / "+f.severity+" / "+f.code+": "+f.message)),"","## Request diagnostics","",...r.requests.filter(x=>x.status==="error").map(x=>"- "+x.caseId+" / "+x.stage+": "+(x.error??"unknown")+(x.diagnostic?" | "+JSON.stringify(x.diagnostic):"")),"","Blind samples: "+r.samples.length+". Share only blind/ with reviewers; private/ contains treatment mapping and synthetic diagnostic outputs. No account tokens or active novel text is collected. Imported Skill, if explicitly enabled, may influence model outputs. Mock results do not validate actual inference."].join("\n");
 atomic(join(directory,"REPORT.md"),md);
 if(r.status!=="running"){
  const files=["REPORT.md","private/report.json","private/mapping.json",...r.samples.map(s=>"blind/"+s.id+".md")];
  atomic(join(directory,"lab-report.zip"),zipReport(files.map(name=>({name,bytes:readFileSync(join(directory,name))}))));
 }
}

// Small, bounded ZIP32 archive with UTF-8 names and deflate. Only caller-selected report files.
const crcTable=Array.from({length:256},(_,i)=>{let c=i;for(let bit=0;bit<8;bit++)c=(c&1)?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(data:Buffer){let c=0xffffffff;for(const b of data)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
export function zipReport(files:{name:string;bytes:Buffer}[]){
 if(files.length>1000)throw Error("Too many report files");
 const parts:Buffer[]=[],central:Buffer[]=[];let offset=0,total=0;
 for(const f of files){
  if(!/^(REPORT\.md|private\/(?:report|mapping)\.json|blind\/[a-f0-9-]{36}\.md)$/.test(f.name))throw Error("Invalid report archive path");
  total+=f.bytes.length;if(total>100000000)throw Error("Report bundle exceeds 100 MB");
  const name=Buffer.from(f.name),data=deflateRawSync(f.bytes),crc=crc32(f.bytes);
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(0x800,6);h.writeUInt16LE(8,8);h.writeUInt16LE(33,12);h.writeUInt32LE(crc,14);h.writeUInt32LE(data.length,18);h.writeUInt32LE(f.bytes.length,22);h.writeUInt16LE(name.length,26);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x800,8);c.writeUInt16LE(8,10);c.writeUInt16LE(33,14);c.writeUInt32LE(crc,16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(f.bytes.length,24);c.writeUInt16LE(name.length,28);c.writeUInt32LE(offset,42);
  parts.push(h,name,data);central.push(c,name);offset+=h.length+name.length+data.length;
 }
 const size=central.reduce((n,b)=>n+b.length,0),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10);end.writeUInt32LE(size,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...parts,...central,end]);
}

// Import only the existing report JSON. No archive extraction or execution.
export function reportJsonFromZip(zip:Buffer):Buffer{
 if(zip.length<22||zip.length>100000000)throw Error("Invalid or oversized report ZIP");
 let end=-1;
 for(let i=zip.length-22;i>=Math.max(0,zip.length-65557);i--)if(zip.readUInt32LE(i)===0x06054b50&&i+22+zip.readUInt16LE(i+20)===zip.length){end=i;break;}
 if(end<0||zip.readUInt16LE(end+4)!==0||zip.readUInt16LE(end+6)!==0)throw Error("Invalid report ZIP directory");
 const count=zip.readUInt16LE(end+10),size=zip.readUInt32LE(end+12),offset=zip.readUInt32LE(end+16);
 if(count!==zip.readUInt16LE(end+8)||count>1000||offset+size!==end)throw Error("Invalid report ZIP directory");
 let pos=offset,found:Buffer|undefined;
 for(let i=0;i<count;i++){
  if(pos+46>end||zip.readUInt32LE(pos)!==0x02014b50)throw Error("Invalid central directory entry");
  const flags=zip.readUInt16LE(pos+8),method=zip.readUInt16LE(pos+10),crc=zip.readUInt32LE(pos+16),compressed=zip.readUInt32LE(pos+20),plain=zip.readUInt32LE(pos+24),nameLen=zip.readUInt16LE(pos+28),extra=zip.readUInt16LE(pos+30),comment=zip.readUInt16LE(pos+32),local=zip.readUInt32LE(pos+42);
  const next=pos+46+nameLen+extra+comment;if(next>end)throw Error("Invalid central directory length");
  const name=zip.subarray(pos+46,pos+46+nameLen).toString("utf8");pos=next;
  if(name!=="private/report.json")continue;
  if(found||flags&1||![0,8].includes(method)||plain>100000000||compressed>100000000||local+30>offset||zip.readUInt32LE(local)!==0x04034b50)throw Error("Invalid report JSON entry");
  const ln=zip.readUInt16LE(local+26),le=zip.readUInt16LE(local+28),start=local+30+ln+le;
  if(zip.readUInt16LE(local+6)!==flags||zip.readUInt16LE(local+8)!==method||zip.subarray(local+30,local+30+ln).toString("utf8")!==name||start+compressed>offset)throw Error("Invalid local ZIP header");
  const data=zip.subarray(start,start+compressed);
  found=method===0?data:inflateRawSync(data,{maxOutputLength:100000000});
  if(found.length!==plain||crc32(found)!==crc)throw Error("Report ZIP checksum mismatch");
 }
 if(pos!==end||!found)throw Error("Report ZIP has no private/report.json");
 return found;
}
export function parsePreviousLab(raw:unknown):PreviousLab{
 if(!raw||typeof raw!=="object")throw Error("Invalid historical report");
 const r=raw as Record<string,unknown>;
 if(r.format!=="novel-runtime/lab-v1"||typeof r.id!=="string"||!/^[a-f0-9-]{36}$/i.test(r.id)||!Array.isArray(r.cases)||r.cases.length>1000)throw Error("Invalid or unsupported historical report");
 const cases:PreviousCase[]=[],seen=new Set<string>();let unknownCases=0;
 for(const x of r.cases){
  if(!x||typeof x.id!=="string"||seen.has(x.id)||!["pass","fail","skip","blocked"].includes(x.status))throw Error("Invalid historical case row");
  seen.add(x.id);
  if(!labCases.some(c=>c.id===x.id)){unknownCases++;continue;}
  cases.push({id:x.id,status:x.status,detail:typeof x.detail==="string"?x.detail.slice(0,500):"",calls:Number.isSafeInteger(x.calls)&&x.calls>=0&&x.calls<=1000?x.calls:0});
 }
 const cfg=r.config as {suites?:LabSuite[];caseIds?:string[]}|undefined;
 if(Array.isArray(cfg?.suites)&&cfg.suites.every(s=>labSuites.includes(s))&&(cfg.caseIds===undefined||Array.isArray(cfg.caseIds))){
  for(const c of selectedLabCases(cfg.suites,cfg.caseIds))if(!seen.has(c.id))cases.push({id:c.id,status:"unrun",detail:"未记录执行结果",calls:0});
 }
 return {id:r.id,version:typeof r.version==="string"?r.version.slice(0,100):"",model:typeof r.model==="string"?r.model.slice(0,200):"",mode:typeof r.mode==="string"?r.mode.slice(0,30):"",cases,unknownCases};
}
export function importPreviousLab(bytes:Buffer):PreviousLab{
 if(bytes.length>100000000)throw Error("Report exceeds 100 MB");
 const content=bytes.length>=4&&bytes.readUInt32LE(0)===0x04034b50?reportJsonFromZip(bytes):bytes;
 return parsePreviousLab(JSON.parse(content.toString("utf8").replace(/^\uFEFF/,"")));
}
