import {readFileSync,readdirSync,lstatSync,realpathSync} from "node:fs";
import {join,relative,isAbsolute} from "node:path";
import {sceneTypes,type Scene,type SkillModule} from "./skills.js";
const scenes:Scene[]=[...sceneTypes];
function safeRead(root:string,path:string){
 const real=realpathSync(path),rel=relative(root,real);
 if(rel.startsWith("..")||isAbsolute(rel)||!lstatSync(real).isFile())throw new Error("Skill path escapes selected directory");
 if(lstatSync(real).size>512000)throw new Error("Skill module too large");
 return readFileSync(real,"utf8");
}
export function importNovelSkill(directory:string,strict=false):SkillModule[]{
 const root=realpathSync(directory),refs=join(root,"references");
 const manifest=safeRead(root,join(root,"SKILL.md"));
 if(!/^name:\s*novel-writing\s*$/m.test(manifest))throw new Error("Expected novel-writing Skill");
 const files=readdirSync(refs);
 const read=(id:string)=>{
  const matches=files.filter(f=>f.startsWith(id+"-")&&f.endsWith(".md"));
  if(matches.length!==1)throw new Error("Missing or ambiguous Skill module "+id);
  return safeRead(root,join(refs,matches[0]));
 };
 const all:SkillModule[]=[
 {id:"00",text:read("00"),stages:["plan"],scenes,priority:100},
 {id:"A",text:read("A"),stages:strict?["write","audit"]:["audit"],scenes,priority:100},
 {id:"01",text:read("01"),stages:["plan"],scenes,priority:90},
 {id:"02",text:read("02"),stages:["plan"],scenes,priority:90},
 {id:"03",text:read("03"),stages:["plan","audit"],scenes:["volume","climax"],priority:80},
 {id:"04",text:read("04"),stages:["plan","audit"],scenes:["midbook"],priority:80},
 {id:"05",text:read("05"),stages:["plan","audit"],scenes:["climax","volume"],priority:80},
 {id:"06",text:read("06"),stages:["plan","audit"],scenes:["ending"],priority:80},
 {id:"07",text:read("07"),stages:["plan","audit"],scenes:["combat","climax"],priority:80},
 {id:"08",text:read("08"),stages:["plan","audit"],scenes:["strategy"],priority:80},
 {id:"09",text:read("09"),stages:["plan","audit"],scenes:["mystery"],priority:80},
 {id:"10",text:read("10"),stages:["plan","audit"],scenes:["relationship"],priority:80},
 {id:"11",text:read("11"),stages:["plan","audit"],scenes:["daily","transition","midbook"],priority:80},
 {id:"12",text:read("12"),stages:["plan","audit"],scenes:["timeSkip"],priority:80},
 {id:"13",text:read("13"),stages:["plan","audit"],scenes:["exploration"],priority:80},
 {id:"14",text:read("14"),stages:["plan","audit"],scenes:["ensemble"],priority:80},
 {id:"15",text:read("15"),stages:["plan","audit"],scenes,priority:40},
 {id:"16",text:read("16"),stages:["plan","audit"],scenes:["mystery"],priority:70},
 {id:"17",text:read("17"),stages:["plan","audit"],scenes:["climax","ending","volume"],priority:70},
 ];
 return all;
}
export function modulesForChapter(modules:SkillModule[],chapter:number){
 return modules.filter(m=>m.id!=="01"&&m.id!=="02"||(m.id==="01"&&chapter<=3)||(m.id==="02"&&chapter>=4&&chapter<=10));
}
// Deep reading is explicitly chosen, at most one reference per task.
export function importDeepReference(directory:string,file:string):SkillModule{
 const root=realpathSync(directory),library=realpathSync(join(root,"references","library"));
 const real=realpathSync(file),rel=relative(library,real);
 if(rel.startsWith("..")||isAbsolute(rel)||!real.endsWith(".md"))throw new Error("Choose a Markdown file inside references/library");
 return {id:"deep:"+rel.replaceAll("\\","/"),text:safeRead(root,real),stages:["plan","audit"],scenes,priority:35};
}
