import {mkdirSync,writeFileSync,renameSync,rmSync,existsSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {deflateRawSync} from "node:zlib";
import type {LabReport} from "./lab.js";
function atomic(file:string,content:string|Buffer){const tmp=file+".tmp-"+randomUUID();try{writeFileSync(tmp,content,{encoding:"utf8",flag:"wx",mode:0o600});renameSync(tmp,file);}finally{rmSync(tmp,{force:true});}}
export function writeLabReport(directory:string,r:LabReport){
 mkdirSync(directory,{recursive:true,mode:0o700});const blind=join(directory,"blind"),priv=join(directory,"private");mkdirSync(blind,{recursive:true,mode:0o700});mkdirSync(priv,{recursive:true,mode:0o700});
 for(const s of r.samples){if(!/^[a-f0-9-]{36}$/.test(s.id))throw Error("Invalid sample id");const path=join(blind,s.id+".md");if(!existsSync(path))atomic(path,s.body);}
 // Keep treatment labels and diagnostic outputs away from the blind manuscripts.
 atomic(join(priv,"report.json"),JSON.stringify({...r,samples:r.samples.map(s=>({id:s.id,chars:s.body.length}))},null,2));
 atomic(join(priv,"mapping.json"),JSON.stringify(r.mapping,null,2));
 const total=r.requests.reduce((a,x)=>a+(x.usage?.totalTokens??0),0),reported=r.requests.filter(x=>x.usage).length;
 const count=(status:string)=>r.cases.filter(c=>c.status===status).length;
 const md=["# Novel Runtime Lab Report","", "Run: "+r.id,"Version: "+r.version,"Mode: "+r.mode,"Status: "+r.status,"Platform: "+r.platform,"Model: "+(r.model||"(none)"),"Started: "+r.started,"Finished: "+(r.finished??"(running)"),"", "Passed "+count("pass")+" / Failed "+count("fail")+" / Skipped "+count("skip")+" / Blocked "+count("blocked"),"Model requests: "+r.calls+" / "+r.config.maxCalls,"Reported tokens: "+total+" ("+reported+" requests with usage; missing usage is unknown)","","| Case | Result | Calls | ms | Details |","|---|---|---:|---:|---|",...r.cases.map(c=>"| "+c.id+" | "+c.status+" | "+c.calls+" | "+c.ms+" | "+c.detail.replaceAll("|","/").replaceAll("\n"," ")+" |"),"","## Request diagnostics","",...r.requests.filter(x=>x.status==="error").map(x=>"- "+x.caseId+" / "+x.stage+": "+(x.error??"unknown")+(x.diagnostic?" | "+JSON.stringify(x.diagnostic):"")),"","Blind samples: "+r.samples.length+". Share only blind/ with reviewers; private/ contains treatment mapping and synthetic diagnostic outputs. No account tokens or active novel text is collected. Imported Skill, if explicitly enabled, may influence model outputs. Mock results do not validate actual inference."].join("\n");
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
