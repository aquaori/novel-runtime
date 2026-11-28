import {readFileSync,readdirSync,lstatSync,realpathSync} from "node:fs";
import {join,relative,isAbsolute} from "node:path";
import type {Scene,SkillModule} from "./skills.js";
const scenes:Scene[]=["daily","combat","mystery","relationship","transition"];
// Explicit routes follow the supplied novel-writing SKILL.md. The default profile
// defers full language audit until editing; strict profile also loads it while writing.
export function importNovelSkill(directory:string,strict=false):SkillModule[]{
 const root=realpathSync(directory),refs=join(root,"references");
 const safeRead=(path:string)=>{
   const real=realpathSync(path),rel=relative(root,real);
   if(rel.startsWith("..")||isAbsolute(rel)||!lstatSync(real).isFile())throw new Error("Skill path escapes selected directory");
   if(lstatSync(real).size>512000)throw new Error("Skill module too large");
   return readFileSync(real,"utf8");
 };
 const manifest=safeRead(join(root,"SKILL.md"));
 if(!/^name:\s*novel-writing\s*$/m.test(manifest))throw new Error("Expected novel-writing Skill");
 const files=readdirSync(refs);
 const read=(id:string)=>{
  const matches=files.filter(f=>f.startsWith(id+"-")&&f.endsWith(".md"));
  if(matches.length!==1)throw new Error("Missing or ambiguous Skill module "+id);
  return safeRead(join(refs,matches[0]));
 };
 const modules:SkillModule[]=[
 {id:"00",text:read("00"),stages:["plan"],scenes,priority:100},
 {id:"A",text:read("A"),stages:strict?["write","audit"]:["audit"],scenes,priority:100},
 {id:"15",text:read("15"),stages:["plan","audit"],scenes,priority:30},
 {id:"16",text:read("16"),stages:["plan","audit"],scenes:["mystery"],priority:60},
 {id:"07",text:read("07"),stages:["plan","audit"],scenes:["combat"],priority:80},
 {id:"09",text:read("09"),stages:["plan","audit"],scenes:["mystery"],priority:80},
 {id:"10",text:read("10"),stages:["plan","audit"],scenes:["relationship"],priority:80},
 {id:"11",text:read("11"),stages:["plan","audit"],scenes:["daily","transition"],priority:80},
 ];
 // Stage-specific modules are marked and selected by chapter number, not by scene.
 for(const id of ["01","02"])modules.push({id,text:read(id),stages:["plan"],scenes,priority:90});
 return modules;
}
export function modulesForChapter(modules:SkillModule[],chapter:number){
 return modules.filter(m=>m.id!=="01"&&m.id!=="02"||(m.id==="01"&&chapter<=3)||(m.id==="02"&&chapter>=4&&chapter<=10));
}
