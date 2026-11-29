// Source checkout only: full offline regression, no account or actual project.
import {spawn} from "node:child_process";
import {mkdir,writeFile} from "node:fs/promises";
import {createWriteStream} from "node:fs";
import {resolve,join} from "node:path";
import {randomUUID} from "node:crypto";
const target=resolve(process.argv[2]??"./lab-output"),out=join(target,"source-"+randomUUID());
await mkdir(out,{recursive:true});const report={format:"novel-runtime/source-lab-v1",started:new Date().toISOString(),platform:process.platform,steps:[]};
const save=()=>writeFile(join(out,"report.json"),JSON.stringify(report,null,2));
await save();
for(const name of ["typecheck","test","demo","build","test:e2e"]){
 const start=Date.now(),log=createWriteStream(join(out,name.replaceAll(":","-")+".log"));let code;
 try{
 code=await new Promise(resolve=>{
  const cmd=process.platform==="win32"?"cmd.exe":"npm",args=process.platform==="win32"?["/d","/s","/c","npm","run",name]:["run",name];
  const child=spawn(cmd,args,{stdio:["ignore","pipe","pipe"],env:{...process.env,NOVEL_RUNTIME_E2E_ARTIFACTS:out}});
  child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false});child.stdout.pipe(process.stdout,{end:false});child.stderr.pipe(process.stderr,{end:false});
  child.on("error",e=>{log.write(String(e));resolve(-1);});child.on("close",c=>resolve(c??-1));
 });
 }finally{await new Promise(resolve=>log.end(resolve));}
 report.steps.push({name,code,ms:Date.now()-start});await save();
 if(name==="build"&&code!==0)break;
}
report.finished=new Date().toISOString();await save();console.log("Report: "+out);process.exitCode=report.steps.some(s=>s.code!==0)?1:0;
