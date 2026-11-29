import {mkdirSync,writeFileSync,renameSync,rmSync,existsSync} from "node:fs";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import type {LabReport} from "./lab.js";
function atomic(file:string,content:string){const tmp=file+".tmp-"+randomUUID();try{writeFileSync(tmp,content,{encoding:"utf8",flag:"wx",mode:0o600});renameSync(tmp,file);}finally{rmSync(tmp,{force:true});}}
export function writeLabReport(directory:string,r:LabReport){
 mkdirSync(directory,{recursive:true,mode:0o700});const blind=join(directory,"blind"),priv=join(directory,"private");mkdirSync(blind,{recursive:true,mode:0o700});mkdirSync(priv,{recursive:true,mode:0o700});
 for(const s of r.samples){if(!/^[a-f0-9-]{36}$/.test(s.id))throw Error("Invalid sample id");const path=join(blind,s.id+".md");if(!existsSync(path))atomic(path,s.body);}
 // Keep treatment labels and diagnostic outputs away from the blind manuscripts.
 atomic(join(priv,"report.json"),JSON.stringify({...r,samples:r.samples.map(s=>({id:s.id,chars:s.body.length}))},null,2));
 atomic(join(priv,"mapping.json"),JSON.stringify(r.mapping,null,2));
 const total=r.requests.reduce((a,x)=>a+(x.usage?.totalTokens??0),0),reported=r.requests.filter(x=>x.usage).length;
 const count=(status:string)=>r.cases.filter(c=>c.status===status).length;
 const md=["# Novel Runtime Lab Report","", "Run: "+r.id,"Version: "+r.version,"Mode: "+r.mode,"Status: "+r.status,"Platform: "+r.platform,"Model: "+(r.model||"(none)"),"Started: "+r.started,"Finished: "+(r.finished??"(running)"),"", "Passed "+count("pass")+" / Failed "+count("fail")+" / Skipped "+count("skip")+" / Blocked "+count("blocked"),"Model requests: "+r.calls+" / "+r.config.maxCalls,"Reported tokens: "+total+" ("+reported+" requests with usage; missing usage is unknown)","","| Case | Result | Calls | ms | Details |","|---|---|---:|---:|---|",...r.cases.map(c=>"| "+c.id+" | "+c.status+" | "+c.calls+" | "+c.ms+" | "+c.detail.replaceAll("|","/").replaceAll("\n"," ")+" |"),"","Blind samples: "+r.samples.length+". Share only blind/ with reviewers; private/ contains treatment mapping and synthetic diagnostic outputs. No account tokens or active novel text is collected. Imported Skill, if explicitly enabled, may influence model outputs. Mock results do not validate actual inference."].join("\n");
 atomic(join(directory,"REPORT.md"),md);
}
