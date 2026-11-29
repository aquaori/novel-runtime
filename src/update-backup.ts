import {DatabaseSync,backup} from "node:sqlite";
import {existsSync,lstatSync,mkdirSync,readdirSync,readFileSync,writeFileSync,renameSync,rmSync} from "node:fs";
import {join,dirname} from "node:path";
import {randomUUID} from "node:crypto";
import {validBranchName} from "./branch-name.js";
export interface Workspace {project:string;branch:string;}
export function parseWorkspace(raw:unknown):Workspace{
 const x=raw as Workspace;
 if(!x||typeof x.project!=="string"||x.project!=="legacy"&&!/^[a-f0-9-]{36}$/.test(x.project)||typeof x.branch!=="string"||!validBranchName(x.branch)||x.branch.toLowerCase()==="main"&&x.branch!=="main")throw Error("Invalid workspace");
 return {project:x.project,branch:x.branch};
}
function regular(path:string){return existsSync(path)&&lstatSync(path).isFile()&&!lstatSync(path).isSymbolicLink();}
function directory(path:string){return existsSync(path)&&lstatSync(path).isDirectory()&&!lstatSync(path).isSymbolicLink();}
export function atomicText(path:string,text:string){
 const tmp=path+".tmp-"+randomUUID();
 try{writeFileSync(tmp,text,{mode:0o600,flag:"wx"});renameSync(tmp,path);}finally{rmSync(tmp,{force:true});}
}
// SQLite online backup preserves the physical database, including committed WAL data and row order.
// Only recognized project DBs and titles are copied. No account vault or arbitrary paths.
export async function snapshotProjects(root:string,version:string,target:string,workspace:Workspace):Promise<string|undefined>{
 const files:string[]=[];
 function addProject(prefix:string){
  const folder=join(root,prefix);
  if(!directory(folder))return;
  const main=join(prefix,"novel.sqlite");if(regular(join(root,main)))files.push(main);
  const branches=join(folder,"branches");
  if(directory(branches))for(const entry of readdirSync(branches,{withFileTypes:true})){
   const name=entry.name;if(entry.isFile()&&name.endsWith(".sqlite")&&validBranchName(name.slice(0,-7)))files.push(join(prefix,"branches",name));
  }
 }
 addProject("");
 const projects=join(root,"projects");
 if(directory(projects))for(const entry of readdirSync(projects,{withFileTypes:true}))if(entry.isDirectory()&&/^[a-f0-9-]{36}$/.test(entry.name))addProject(join("projects",entry.name));
 if(!files.length)return undefined;
 const parent=join(root,"update-backups");mkdirSync(parent,{recursive:true,mode:0o700});
 const dest=join(parent,new Date().toISOString().replace(/[:.]/g,"-")+"-"+randomUUID()),tmp=dest+".partial";
 mkdirSync(tmp,{mode:0o700});
 try{
  for(const rel of files){
   const output=join(tmp,rel);mkdirSync(dirname(output),{recursive:true,mode:0o700});
   const db=new DatabaseSync(join(root,rel),{readOnly:true});try{await backup(db,output);}finally{db.close();}
   const copy=new DatabaseSync(output,{readOnly:true});try{const rows=copy.prepare("PRAGMA quick_check").all();if(rows.length!==1||Object.values(rows[0])[0]!=="ok")throw Error("Backup database verification failed");}finally{copy.close();}
  }
  for(const prefix of new Set(files.filter(f=>f.endsWith("novel.sqlite")).map(f=>dirname(f)))){
   const title=join(root,prefix,"title.txt");if(regular(title))writeFileSync(join(tmp,prefix,"title.txt"),readFileSync(title),{mode:0o600});
  }
  atomicText(join(tmp,"backup.json"),JSON.stringify({format:"novel-runtime/update-backup-v1",version,target,workspace:parseWorkspace(workspace),files},null,2));
  renameSync(tmp,dest);return dest;
 }catch(e){rmSync(tmp,{recursive:true,force:true});throw e;}
}
