import type {ModelProvider} from "./provider.js";
import {routeSkills,type SkillModule,type Scene} from "./skills.js";
import {parseReview,applyEdits,structuredReviewPrompt} from "./review.js";
export interface BenchTask {id:string;title:string;scene:Scene;prompt:string;}
export const benchmarkTasks:BenchTask[]=[
  {
    "id": "T01",
    "title": "最后一班渡船",
    "scene": "daily",
    "prompt": "小镇最后一班渡船。明天新桥通车，父亲摆渡三十年；在外工作的女儿因职业选择与他疏远；最后一位乘客；黄昏至夜晚；渡船正常结束，父女关系发生可感知变化。"
  },
  {
    "id": "T02",
    "title": "第十七张照片",
    "scene": "mystery",
    "prompt": "即将关门的照相馆，店主发现同一所房子的十七张照片，前十六张每隔一年拍摄一次（每两年拍一次），第十七张没有日期。陌生人愿高价买最后一张。店主追查，核心谜题必须揭晓。"
  },
  {
    "id": "T03",
    "title": "钟楼之下",
    "scene": "combat",
    "prompt": "边境城，巨型怪物远强于年轻女剑士，钟楼为屏障提供能量；七分钟后钟响；少年不能战斗却熟悉钟楼；仍有居民未撤离。写清危机结果和代价。"
  }
];
export type BenchMode="native"|"full"|"adaptive";
export function maxBenchCalls(mode:BenchMode){return mode==="adaptive"?4:1;}
export async function runBenchmark(provider:ModelProvider,task:BenchTask,mode:BenchMode,modules:SkillModule[],checkpoint:(stage:string,text:string)=>void){
 if(!["native","full","adaptive"].includes(mode))throw Error("Invalid mode");
 if(mode!=="native"&&!modules.some(m=>m.id==="A"))throw Error("Import actual novel-writing Skill before comparing treatments");
 const base="写一篇独立中文短篇，标题《"+task.title+"》，正文1500–2000个汉字，不含标题、标点和数字。只输出标题和正文。\n"+task.prompt;
 const rules=(stage:"plan"|"audit"|"write")=>routeSkills(modules.filter(m=>m.id!=="01"&&m.id!=="02"),stage,task.scene,24000).chosen;
 const join=(m:SkillModule[])=>m.map(x=>x.text).join("\n");
 let draft:string;
 if(mode==="native"||mode==="full"){
  const chosen=new Map([...rules("plan"),...rules("write"),...rules("audit")].map(x=>[x.id,x]));
  draft=await provider.generate({instructions:mode==="native"?"":join([...chosen.values()]),context:base});
  checkpoint("draft",draft);return draft;
 }
 const plan=await provider.generate({instructions:"规划短篇，遵守命题。"+join(rules("plan")),context:base});checkpoint("plan",plan);
 draft=await provider.generate({instructions:"直接写正文，保留自然表达。",context:base+"\n细纲：\n"+plan});checkpoint("draft",draft);
 const review=await provider.generate({instructions:structuredReviewPrompt+join(rules("audit")),context:JSON.stringify({task:base,body:draft})});checkpoint("review",review);
 const major=parseReview(review,draft).issues.filter(x=>x.severity==="major");
 if(!major.length)return draft;
 const raw=await provider.generate({instructions:"只返回 JSON 数组 quote、replacement，逐字匹配已审查片段。",context:JSON.stringify({body:draft,issues:major})});checkpoint("repair",raw);
 try{return applyEdits(draft,raw,major.map(x=>x.quote));}catch{return draft;}
}
